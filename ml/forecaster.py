"""Baseline & Random Forest demand forecasting with confidence ranges, hourly distribution,
stockout-aware demand handling, and chronological backtesting."""

from __future__ import annotations

import copy
from dataclasses import dataclass, field
from datetime import datetime
import math
import time
from typing import Any

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor

TIMELINE_ORDER = ["Breakfast", "Lunch", "Snack", "Dinner"]

DEFAULT_TIMELINE_WINDOWS: dict[str, tuple[str, str]] = {
    "Breakfast": ("06:30", "09:30"),
    "Lunch": ("12:00", "14:30"),
    "Snack": ("16:00", "19:00"),
    "Snacks": ("16:00", "19:00"),
    "Dinner": ("20:00", "23:00"),
}

FEATURE_COLS = [
    "day_of_week",
    "month",
    "is_weekend",
    "is_holiday",
    "temperature",
    "precipitation",
    "cloud_cover",
    "lag_1",
    "lag_7",
    "rolling_mean_7",
]


@dataclass
class EvaluationSummary:
    baseline_mae: float
    rf_mae: float | None
    selected_model: str
    per_item: list[dict[str, Any]]
    baseline_wape: float = 0.0
    rf_wape: float | None = None
    baseline_bias: float = 0.0
    rf_bias: float | None = None
    stockout_frequency_pct: float = 0.0
    test_days: int = 0
    extra: dict[str, Any] = field(default_factory=dict)


def _parse_hhmm_to_hours(hhmm: str | None, fallback: float) -> float:
    if not hhmm or ":" not in str(hhmm):
        return fallback
    try:
        parts = str(hhmm).strip().split(":")
        return int(parts[0]) + int(parts[1]) / 60.0
    except (ValueError, IndexError):
        return fallback


def prepare_sales_dataframe(
    records: list[dict[str, Any]],
    branch_id: str | int | None = None,
) -> pd.DataFrame:
    """Convert raw sales records into a clean, chronologically sorted DataFrame with stockout awareness."""
    if not records:
        return pd.DataFrame()

    df = pd.DataFrame(records).copy()

    if "timeline" not in df.columns and "meal_period" in df.columns:
        df["timeline"] = df["meal_period"]

    if branch_id is not None and "branch_id" in df.columns:
        df = df[df["branch_id"].astype(str) == str(branch_id)].copy()
        if df.empty:
            return pd.DataFrame()

    df["date"] = pd.to_datetime(df["date"])
    df["actual_quantity"] = pd.to_numeric(df["actual_quantity"], errors="coerce").fillna(0.0).clip(lower=0.0)
    if "prepared_quantity" in df.columns:
        df["prepared_quantity"] = pd.to_numeric(df["prepared_quantity"], errors="coerce").fillna(df["actual_quantity"])
    else:
        df["prepared_quantity"] = df["actual_quantity"]
    df["prepared_quantity"] = df["prepared_quantity"].clip(lower=0.0)

    if "leftover_quantity" in df.columns:
        leftover_raw = pd.to_numeric(df["leftover_quantity"], errors="coerce")
        inferred_leftover = np.maximum(df["prepared_quantity"] - df["actual_quantity"], 0.0)
        df["leftover_quantity"] = leftover_raw.fillna(inferred_leftover).clip(lower=0.0)
    else:
        df["leftover_quantity"] = np.maximum(df["prepared_quantity"] - df["actual_quantity"], 0.0)

    inferred_so = (
        (df["prepared_quantity"] > 0)
        & (df["actual_quantity"] >= df["prepared_quantity"])
        & (df["leftover_quantity"] <= 0.0)
    )
    if "stockout" in df.columns or "stockout_status" in df.columns or "is_stockout" in df.columns:
        col = "stockout" if "stockout" in df.columns else ("stockout_status" if "stockout_status" in df.columns else "is_stockout")
        raw_so = df[col]
        if raw_so.dtype == object:
            explicit_so = raw_so.astype(str).str.strip().str.lower().isin(
                ["1", "true", "yes", "stocked_out", "stockout", "partial", "full"]
            )
        else:
            explicit_so = pd.to_numeric(raw_so, errors="coerce").fillna(0) > 0
        df["stockout_flag"] = (explicit_so | inferred_so).astype(int)
    else:
        df["stockout_flag"] = inferred_so.astype(int)

    df["temperature"] = pd.to_numeric(df.get("temperature", 28.0), errors="coerce").fillna(28.0)
    df["precipitation"] = pd.to_numeric(df.get("precipitation", 0.0), errors="coerce").fillna(0.0)
    df["cloud_cover"] = pd.to_numeric(df.get("cloud_cover", 25.0), errors="coerce").fillna(25.0)
    df["is_holiday"] = pd.to_numeric(df.get("is_holiday", 0), errors="coerce").fillna(0).astype(int)
    df["timeline"] = df["timeline"].astype(str).str.strip()
    df["item_name"] = df["item_name"].astype(str).str.strip()

    if "branch_id" not in df.columns:
        df["branch_id"] = "main"
    if "branch_name" not in df.columns:
        df["branch_name"] = "Main Branch"

    df = df.sort_values(["date", "timeline", "item_name"]).reset_index(drop=True)
    df["day_of_week"] = df["date"].dt.dayofweek
    df["month"] = df["date"].dt.month
    df["is_weekend"] = (df["day_of_week"] >= 5).astype(int)

    # Stockout-aware uncensored demand estimate
    df["effective_demand"] = df["actual_quantity"].copy()
    if (df["stockout_flag"] == 1).any():
        # Compute item-level 75th percentile on uncensored days where available
        uncensored = df[df["stockout_flag"] == 0]
        item_q75 = uncensored.groupby(["item_name", "timeline"])["actual_quantity"].quantile(0.75).to_dict()

        def _uncensor(row: pd.Series) -> float:
            if row["stockout_flag"] == 0:
                return float(row["actual_quantity"])
            obs = float(row["actual_quantity"])
            if obs <= 0:
                return 0.0
            # Check if stockout_time is available
            so_time = row.get("stockout_time") if "stockout_time" in row.index else None
            if so_time and isinstance(so_time, str) and ":" in so_time:
                tl = str(row["timeline"])
                win_start, win_end = DEFAULT_TIMELINE_WINDOWS.get(tl, ("12:00", "14:30"))
                s_hr = _parse_hhmm_to_hours(win_start, 12.0)
                e_hr = _parse_hhmm_to_hours(win_end, 14.5)
                so_hr = _parse_hhmm_to_hours(so_time, e_hr)
                total_dur = max(0.5, e_hr - s_hr)
                elapsed = max(0.5, min(total_dur, so_hr - s_hr))
                scale = min(1.35, total_dur / elapsed)
                return round(obs * scale, 2)
            q75 = float(item_q75.get((row["item_name"], row["timeline"]), obs * 1.15))
            return round(min(obs * 1.30, max(obs * 1.12, q75)), 2)

        df["effective_demand"] = df.apply(_uncensor, axis=1)

    return df


def _add_past_lag_features(group: pd.DataFrame, demand_col: str = "effective_demand") -> pd.DataFrame:
    """Compute strictly past-only lag and rolling features for one (item, timeline)."""
    g = group.sort_values("date").copy()
    series = g[demand_col] if demand_col in g.columns else g["actual_quantity"]
    shifted = series.shift(1)
    g["lag_1"] = shifted
    g["lag_7"] = series.shift(7)
    g["rolling_mean_7"] = shifted.rolling(window=7, min_periods=1).mean()
    return g


def _compute_wape(actual: np.ndarray, pred: np.ndarray) -> float:
    total_actual = float(np.sum(np.abs(actual)))
    if total_actual <= 0:
        return 0.0
    return round(float(np.sum(np.abs(actual - pred)) / total_actual) * 100.0, 2)


_EVAL_CACHE: dict[tuple[Any, ...], EvaluationSummary] = {}
_FORECAST_CACHE: dict[tuple[Any, ...], dict[str, Any]] = {}


def run_backtest(
    records: list[dict[str, Any]],
    branch_id: str | int | None = None,
    test_ratio: float = 0.2,
    stockout_aware: bool = True,
) -> EvaluationSummary:
    """Evaluate baseline vs Random Forest on a chronological split with MAE, WAPE, bias, and stockout frequency."""
    if not records:
        return EvaluationSummary(
            baseline_mae=0.0,
            rf_mae=None,
            selected_model="baseline",
            per_item=[],
        )

    df = prepare_sales_dataframe(records, branch_id=branch_id)
    if df.empty or df["date"].nunique() < 10:
        so_freq = round(float(df["stockout_flag"].mean() * 100.0), 2) if not df.empty else 0.0
        return EvaluationSummary(
            baseline_mae=0.0,
            rf_mae=None,
            selected_model="baseline",
            per_item=[],
            stockout_frequency_pct=so_freq,
        )

    demand_col = "effective_demand" if stockout_aware else "actual_quantity"
    featured_parts = [
        _add_past_lag_features(grp, demand_col=demand_col)
        for _, grp in df.groupby(["item_name", "timeline"], sort=False)
    ]
    fdf = pd.concat(featured_parts, ignore_index=True)

    unique_dates = sorted(fdf["date"].unique())
    split_idx = max(1, min(len(unique_dates) - 1, int(len(unique_dates) * (1.0 - test_ratio))))
    cutoff_date = unique_dates[split_idx]

    train_df = fdf[fdf["date"] < cutoff_date].dropna(subset=["lag_1", "rolling_mean_7"]).copy()
    test_df = fdf[fdf["date"] >= cutoff_date].copy()

    if test_df.empty or train_df.empty:
        return EvaluationSummary(
            baseline_mae=0.0,
            rf_mae=None,
            selected_model="baseline",
            per_item=[],
        )

    test_df["baseline_pred"] = test_df["rolling_mean_7"].fillna(train_df[demand_col].mean())
    b_actual = test_df["actual_quantity"].to_numpy(dtype=float)
    b_pred = test_df["baseline_pred"].to_numpy(dtype=float)
    baseline_mae = float(np.mean(np.abs(b_actual - b_pred)))
    baseline_wape = _compute_wape(b_actual, b_pred)
    baseline_bias = float(np.mean(b_pred - b_actual))
    stockout_freq = float(df["stockout_flag"].mean() * 100.0)

    rf_preds: list[float] = []
    rf_actuals: list[float] = []
    per_item_rows: list[dict[str, Any]] = []

    for (item_name, timeline), test_grp in test_df.groupby(["item_name", "timeline"]):
        train_grp = train_df[
            (train_df["item_name"] == item_name) & (train_df["timeline"] == timeline)
        ].copy()

        t_act = test_grp["actual_quantity"].to_numpy(dtype=float)
        t_bpred = test_grp["baseline_pred"].to_numpy(dtype=float)
        b_mae = float(np.mean(np.abs(t_act - t_bpred)))
        b_wape = _compute_wape(t_act, t_bpred)
        b_bias = float(np.mean(t_bpred - t_act))

        rf_item_mae: float | None = None
        rf_item_wape: float | None = None
        rf_item_bias: float | None = None

        if len(train_grp) >= 12:
            tr = train_grp.fillna(train_grp[demand_col].mean())
            te = test_grp.fillna(train_grp[demand_col].mean())
            model = RandomForestRegressor(n_estimators=40, max_depth=6, random_state=42)
            model.fit(tr[FEATURE_COLS], tr[demand_col])
            pred = np.clip(model.predict(te[FEATURE_COLS]), 0, None)
            rf_preds.extend(pred.tolist())
            rf_actuals.extend(t_act.tolist())
            rf_item_mae = round(float(np.mean(np.abs(t_act - pred))), 2)
            rf_item_wape = _compute_wape(t_act, pred)
            rf_item_bias = round(float(np.mean(pred - t_act)), 2)

        surplus = float(np.mean(np.maximum(test_grp["prepared_quantity"] - test_grp["actual_quantity"], 0)))
        shortage = float(np.mean(np.maximum(test_grp["actual_quantity"] - test_grp["prepared_quantity"], 0)))
        item_so_rate = float(test_grp["stockout_flag"].mean() * 100.0)

        per_item_rows.append(
            {
                "item_name": item_name,
                "timeline": timeline,
                "baseline_mae": round(b_mae, 2),
                "baseline_wape": b_wape,
                "baseline_bias": round(b_bias, 2),
                "rf_mae": rf_item_mae,
                "rf_wape": rf_item_wape,
                "rf_bias": rf_item_bias,
                "avg_surplus": round(surplus, 2),
                "avg_shortage": round(shortage, 2),
                "stockout_frequency_pct": round(item_so_rate, 1),
            }
        )

    rf_mae: float | None = None
    rf_wape: float | None = None
    rf_bias: float | None = None
    selected_model = "baseline"
    if rf_preds and len(rf_preds) == len(test_df):
        rf_act_arr = np.array(rf_actuals, dtype=float)
        rf_pred_arr = np.array(rf_preds, dtype=float)
        rf_mae = float(np.mean(np.abs(rf_act_arr - rf_pred_arr)))
        rf_wape = _compute_wape(rf_act_arr, rf_pred_arr)
        rf_bias = float(np.mean(rf_pred_arr - rf_act_arr))
        if rf_mae <= baseline_mae:
            selected_model = "random_forest"

    return EvaluationSummary(
        baseline_mae=round(baseline_mae, 2),
        rf_mae=round(rf_mae, 2) if rf_mae is not None else None,
        selected_model=selected_model,
        per_item=per_item_rows,
        baseline_wape=baseline_wape,
        rf_wape=rf_wape,
        baseline_bias=round(baseline_bias, 2),
        rf_bias=round(rf_bias, 2) if rf_bias is not None else None,
        stockout_frequency_pct=round(stockout_freq, 2),
        test_days=int(test_df["date"].nunique()),
    )


def evaluate_models(
    records: list[dict[str, Any]],
    branch_id: str | int | None = None,
    stockout_aware: bool = True,
) -> EvaluationSummary:
    """Evaluate baseline vs Random Forest on a chronological 80/20 split (cached)."""
    if not records:
        return EvaluationSummary(
            baseline_mae=0.0,
            rf_mae=None,
            selected_model="baseline",
            per_item=[],
        )

    cache_key = (
        len(records),
        str(records[0].get("date", "")),
        str(records[-1].get("date", "")),
        round(sum(float(r.get("actual_quantity", 0) or 0) for r in records), 2),
        str(branch_id),
        bool(stockout_aware),
    )
    if cache_key in _EVAL_CACHE:
        return _EVAL_CACHE[cache_key]

    summary = run_backtest(records, branch_id=branch_id, test_ratio=0.2, stockout_aware=stockout_aware)
    _EVAL_CACHE.clear()
    _EVAL_CACHE[cache_key] = summary
    return summary


def estimate_hourly_demand(
    forecasts: list[dict[str, Any]],
    timelines: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Distribute meal-period item forecasts into hourly demand buckets using service-window bell weights."""
    if not forecasts:
        return {"hourly": [], "peak_hour": None, "peak_demand": 0, "meal_period_peaks": {}}

    window_map: dict[str, tuple[float, float]] = {
        k: (_parse_hhmm_to_hours(v[0], 12.0), _parse_hhmm_to_hours(v[1], 14.0))
        for k, v in DEFAULT_TIMELINE_WINDOWS.items()
    }
    if timelines:
        for tl in timelines:
            name = str(tl.get("name", "")).strip()
            if name:
                s = _parse_hhmm_to_hours(tl.get("start_time"), 12.0)
                e = _parse_hhmm_to_hours(tl.get("end_time"), s + 2.5)
                if e <= s:
                    e = s + 2.0
                window_map[name] = (s, e)

    hourly_buckets: dict[tuple[int, str], dict[str, Any]] = {}

    for item in forecasts:
        tl = str(item.get("timeline", "Lunch"))
        s_hr, e_hr = window_map.get(tl, (12.0, 14.5))
        start_h = int(math.floor(s_hr))
        end_h = int(math.ceil(e_hr)) - 1
        if end_h < start_h:
            end_h = start_h
        hours = list(range(start_h, end_h + 1))
        mid = (s_hr + e_hr) / 2.0
        sigma = max(0.6, (e_hr - s_hr) / 2.5)

        raw_weights = []
        for h in hours:
            h_mid = h + 0.5
            w = math.exp(-0.5 * ((h_mid - mid) / sigma) ** 2)
            raw_weights.append(w)
        total_w = sum(raw_weights) or 1.0
        weights = [w / total_w for w in raw_weights]

        central = float(item.get("predicted_quantity", 0))
        lower = float(item.get("lower_quantity", central))
        upper = float(item.get("upper_quantity", central))

        for h, w in zip(hours, weights):
            key = (h, tl)
            if key not in hourly_buckets:
                hourly_buckets[key] = {
                    "hour": f"{h:02d}:00",
                    "hour_num": h,
                    "meal_period": tl,
                    "predicted_demand": 0.0,
                    "lower_demand": 0.0,
                    "upper_demand": 0.0,
                    "share_pct": round(w * 100.0, 1),
                    "top_items": [],
                }
            bucket = hourly_buckets[key]
            bucket["predicted_demand"] += central * w
            bucket["lower_demand"] += lower * w
            bucket["upper_demand"] += upper * w
            bucket["top_items"].append((item["item_name"], round(central * w, 1)))

    hourly_list = []
    meal_period_peaks: dict[str, dict[str, Any]] = {}
    for (_, tl), b in sorted(hourly_buckets.items(), key=lambda x: (x[0][0], x[0][1])):
        pred_r = int(round(b["predicted_demand"]))
        low_r = int(round(b["lower_demand"]))
        up_r = int(round(b["upper_demand"]))
        top_sorted = sorted(b["top_items"], key=lambda x: x[1], reverse=True)[:3]
        row = {
            "hour": b["hour"],
            "meal_period": tl,
            "predicted_demand": pred_r,
            "lower_demand": low_r,
            "upper_demand": up_r,
            "share_pct": b["share_pct"],
            "top_items": [{"item_name": n, "demand": q} for n, q in top_sorted],
        }
        hourly_list.append(row)
        if tl not in meal_period_peaks or pred_r > meal_period_peaks[tl]["predicted_demand"]:
            meal_period_peaks[tl] = {"hour": b["hour"], "predicted_demand": pred_r}

    peak_row = max(hourly_list, key=lambda r: r["predicted_demand"]) if hourly_list else None
    return {
        "hourly": hourly_list,
        "peak_hour": peak_row["hour"] if peak_row else None,
        "peak_demand": peak_row["predicted_demand"] if peak_row else 0,
        "meal_period_peaks": meal_period_peaks,
    }


def forecast_for_date(
    records: list[dict[str, Any]],
    target_date: str,
    weather: dict[str, Any],
    is_holiday: int = 0,
    safety_buffer_pct: float = 10.0,
    model_mode: str = "auto",
    rounding_step: int = 1,
    branch_id: str | int | None = None,
    meal_period: str | None = None,
    stockout_aware: bool = True,
    timelines: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Generate item-wise, meal-period, branch-aware demand forecasts with confidence ranges & hourly distribution."""
    df = prepare_sales_dataframe(records, branch_id=branch_id)
    if df.empty:
        return {
            "target_date": target_date,
            "model_used": "none",
            "branch_id": branch_id,
            "items": [],
            "meal_period_summary": [],
            "hourly_distribution": {"hourly": [], "peak_hour": None, "peak_demand": 0, "meal_period_peaks": {}},
        }

    if meal_period:
        df = df[df["timeline"].str.lower() == str(meal_period).strip().lower()].copy()
        if df.empty:
            return {
                "target_date": target_date,
                "model_used": "none",
                "branch_id": branch_id,
                "items": [],
                "meal_period_summary": [],
                "hourly_distribution": {"hourly": [], "peak_hour": None, "peak_demand": 0, "meal_period_peaks": {}},
            }

    target_dt = pd.to_datetime(target_date)
    f_cache_key = (
        len(df),
        str(df["date"].min().date()),
        str(df["date"].max().date()),
        round(float(df["actual_quantity"].sum()), 2),
        target_date,
        str(branch_id or "all"),
        str(meal_period or "all"),
        int(is_holiday),
        round(float(safety_buffer_pct), 2),
        model_mode,
        int(rounding_step),
        bool(stockout_aware),
        round(float(weather.get("temperature", 28.0)), 1),
        round(float(weather.get("precipitation", 0.0)), 1),
        round(float(weather.get("cloud_cover", 25.0)), 1),
        len(timelines or []),
    )
    if f_cache_key in _FORECAST_CACHE:
        return copy.deepcopy(_FORECAST_CACHE[f_cache_key])

    eval_summary = evaluate_models(records, branch_id=branch_id, stockout_aware=stockout_aware)
    use_rf = (
        (model_mode == "random_forest")
        or (model_mode == "auto" and eval_summary.selected_model == "random_forest")
    )
    demand_col = "effective_demand" if stockout_aware else "actual_quantity"

    forecasts: list[dict[str, Any]] = []
    importance_accum = np.zeros(len(FEATURE_COLS), dtype=float)
    rf_count = 0

    for (item_name, timeline), grp in df.groupby(["item_name", "timeline"]):
        g = _add_past_lag_features(grp, demand_col=demand_col)
        g_hist = g[g["date"] < target_dt]
        if g_hist.empty:
            g_hist = g

        recent_series = g_hist[demand_col].tail(7)
        recent_mean = float(recent_series.mean())
        hist_std = float(g_hist[demand_col].tail(21).std(ddof=0)) if len(g_hist) >= 3 else max(1.0, recent_mean * 0.12)
        lag_1 = float(g_hist[demand_col].iloc[-1])
        lag_7 = float(g_hist[demand_col].iloc[-7]) if len(g_hist) >= 7 else recent_mean

        censored_days = int(g_hist["stockout_flag"].sum())
        stockout_rate_pct = round(float(g_hist["stockout_flag"].mean() * 100.0), 1)

        weekday_match = g_hist[g_hist["day_of_week"] == target_dt.dayofweek][demand_col]
        if len(weekday_match) >= 2:
            baseline_pred = 0.5 * recent_mean + 0.5 * float(weekday_match.tail(4).mean())
        else:
            baseline_pred = recent_mean

        pred_qty = baseline_pred
        lower_qty = max(0.0, baseline_pred - 1.28 * hist_std)
        upper_qty = baseline_pred + 1.28 * hist_std
        item_model = "baseline"
        item_importances: dict[str, float] = {}

        tr_candidates = g_hist.dropna(subset=["lag_1", "rolling_mean_7"])
        if use_rf and len(tr_candidates) >= 15:
            tr = tr_candidates.fillna(recent_mean)
            model = RandomForestRegressor(n_estimators=40, max_depth=6, random_state=42)
            model.fit(tr[FEATURE_COLS], tr[demand_col])
            x_target = pd.DataFrame(
                [
                    {
                        "day_of_week": target_dt.dayofweek,
                        "month": target_dt.month,
                        "is_weekend": int(target_dt.dayofweek >= 5),
                        "is_holiday": int(is_holiday),
                        "temperature": float(weather.get("temperature", 28.0)),
                        "precipitation": float(weather.get("precipitation", 0.0)),
                        "cloud_cover": float(weather.get("cloud_cover", 25.0)),
                        "lag_1": lag_1,
                        "lag_7": lag_7,
                        "rolling_mean_7": recent_mean,
                    }
                ]
            )
            pred_qty = float(np.clip(model.predict(x_target)[0], 0, None))
            # Tree-ensemble spread + residual std for calibrated 80% confidence interval
            tree_preds = np.array([float(est.predict(x_target.to_numpy())[0]) for est in model.estimators_])
            tr_residuals = tr[demand_col].to_numpy(dtype=float) - model.predict(tr[FEATURE_COLS])
            resid_std = float(np.std(tr_residuals)) if len(tr_residuals) > 2 else hist_std
            spread = max(float(np.std(tree_preds)), resid_std)
            lower_qty = max(0.0, min(float(np.percentile(tree_preds, 15)), pred_qty - 1.0 * spread))
            upper_qty = max(float(np.percentile(tree_preds, 85)), pred_qty + 1.0 * spread)

            item_model = "random_forest"
            importance_accum += model.feature_importances_
            rf_count += 1
            item_importances = dict(zip(FEATURE_COLS, model.feature_importances_))

        predicted_rounded = max(0, int(round(pred_qty)))
        lower_rounded = max(0, min(predicted_rounded, int(round(lower_qty))))
        upper_rounded = max(predicted_rounded, int(round(upper_qty)))
        baseline_rounded = max(0, int(round(baseline_pred)))
        delta_vs_base = predicted_rounded - baseline_rounded
        precip_val = float(weather.get("precipitation", 0.0))

        if item_model == "random_forest":
            if int(is_holiday) == 1 and delta_vs_base < -1:
                ai_reason = f"Holiday adjustment ({delta_vs_base} vs avg)"
            elif target_dt.dayofweek >= 5 and delta_vs_base <= -2:
                ai_reason = f"Weekend dip ({delta_vs_base} vs avg)"
            elif precip_val >= 3.0 and delta_vs_base >= 2:
                ai_reason = f"Rainy-day boost (+{delta_vs_base} vs avg)"
            else:
                top_feat = max(item_importances, key=item_importances.get) if item_importances else "rolling_mean_7"
                feat_label = {
                    "lag_1": "Yesterday sales",
                    "lag_7": "Last-week match",
                    "rolling_mean_7": "7-day trend",
                    "day_of_week": "Weekday pattern",
                    "is_weekend": "Weekend pattern",
                    "is_holiday": "Holiday signal",
                    "month": "Seasonal trend",
                    "temperature": "Temp signal",
                    "precipitation": "Rain signal",
                    "cloud_cover": "Weather signal",
                }.get(top_feat, "Pattern match")
                delta_str = f" ({delta_vs_base:+d} vs avg)" if delta_vs_base != 0 else ""
                ai_reason = f"{feat_label}{delta_str}"
        else:
            ai_reason = "7-day & weekday baseline"

        if stockout_aware and censored_days > 0:
            ai_reason = f"{ai_reason} · stockout-adjusted ({censored_days}d)"

        buffer_portions = int(round(predicted_rounded * (safety_buffer_pct / 100.0)))
        raw_recommended = max(0, predicted_rounded + buffer_portions)
        step = max(1, int(rounding_step))
        recommended_qty = int(round(raw_recommended / step) * step) if step > 1 else raw_recommended

        uncertainty_score = round((upper_rounded - lower_rounded) / max(1, predicted_rounded), 2)

        forecasts.append(
            {
                "item_name": item_name,
                "timeline": timeline,
                "baseline_quantity": baseline_rounded,
                "predicted_quantity": predicted_rounded,
                "central_quantity": predicted_rounded,
                "lower_quantity": lower_rounded,
                "upper_quantity": upper_rounded,
                "confidence_level": "80%",
                "uncertainty_score": uncertainty_score,
                "safety_buffer_portions": buffer_portions,
                "recommended_quantity": recommended_qty,
                "model_used": item_model,
                "recent_avg": round(recent_mean, 1),
                "ai_reason": ai_reason,
                "delta_vs_baseline": delta_vs_base,
                "stockout_adjusted": bool(stockout_aware and censored_days > 0),
                "censored_days_count": censored_days,
                "historical_stockout_rate_pct": stockout_rate_pct,
                "branch_id": branch_id,
            }
        )

    timeline_rank = {name: i for i, name in enumerate(TIMELINE_ORDER)}
    forecasts.sort(key=lambda x: (timeline_rank.get(x["timeline"], 99), x["item_name"]))

    # Meal-period summary
    mp_agg: dict[str, dict[str, Any]] = {}
    for f in forecasts:
        tl = f["timeline"]
        if tl not in mp_agg:
            mp_agg[tl] = {
                "timeline": tl,
                "lower_quantity": 0,
                "predicted_quantity": 0,
                "upper_quantity": 0,
                "recommended_quantity": 0,
                "item_count": 0,
            }
        mp_agg[tl]["lower_quantity"] += f["lower_quantity"]
        mp_agg[tl]["predicted_quantity"] += f["predicted_quantity"]
        mp_agg[tl]["upper_quantity"] += f["upper_quantity"]
        mp_agg[tl]["recommended_quantity"] += f["recommended_quantity"]
        mp_agg[tl]["item_count"] += 1
    meal_period_summary = sorted(mp_agg.values(), key=lambda x: timeline_rank.get(x["timeline"], 99))

    hourly_distribution = estimate_hourly_demand(forecasts, timelines=timelines)

    feature_drivers: list[dict[str, Any]] = []
    if rf_count > 0 and importance_accum.sum() > 0:
        avg_imp = dict(zip(FEATURE_COLS, importance_accum / rf_count))
        grouped_weights = {
            "Past Sales Lags": avg_imp["lag_1"] + avg_imp["lag_7"] + avg_imp["rolling_mean_7"],
            "Day & Weekend": avg_imp["day_of_week"] + avg_imp["is_weekend"],
            "Weather Context": avg_imp["temperature"] + avg_imp["precipitation"] + avg_imp["cloud_cover"],
            "Holiday & Season": avg_imp["is_holiday"] + avg_imp["month"],
        }
        total_w = sum(grouped_weights.values()) or 1.0
        feature_drivers = sorted(
            [
                {"name": k, "weight_pct": round((v / total_w) * 100)}
                for k, v in grouped_weights.items()
            ],
            key=lambda x: x["weight_pct"],
            reverse=True,
        )

    improvement_pct = 0
    if eval_summary.rf_mae is not None and eval_summary.baseline_mae > 0:
        improvement_pct = max(
            0, round(((eval_summary.baseline_mae - eval_summary.rf_mae) / eval_summary.baseline_mae) * 100)
        )

    res_payload = {
        "target_date": target_date,
        "branch_id": branch_id,
        "model_used": "random_forest" if use_rf else "baseline",
        "stockout_aware": stockout_aware,
        "evaluation": {
            "baseline_mae": eval_summary.baseline_mae,
            "rf_mae": eval_summary.rf_mae,
            "baseline_wape": eval_summary.baseline_wape,
            "rf_wape": eval_summary.rf_wape,
            "baseline_bias": eval_summary.baseline_bias,
            "rf_bias": eval_summary.rf_bias,
            "stockout_frequency_pct": eval_summary.stockout_frequency_pct,
            "test_days": eval_summary.test_days,
            "selected_model": eval_summary.selected_model,
        },
        "ai_summary": {
            "active_engine": f"Random Forest (40 trees × {rf_count} items)" if use_rf and rf_count > 0 else "7-Day Historical Baseline",
            "improvement_pct": improvement_pct,
            "feature_drivers": feature_drivers,
        },
        "meal_period_summary": meal_period_summary,
        "hourly_distribution": hourly_distribution,
        "items": forecasts,
    }
    if len(_FORECAST_CACHE) > 64:
        _FORECAST_CACHE.clear()
    _FORECAST_CACHE[f_cache_key] = copy.deepcopy(res_payload)
    return res_payload


def retrain_models(
    records: list[dict[str, Any]],
    branch_id: str | int | None = None,
    stockout_aware: bool = True,
) -> dict[str, Any]:
    """Clear cached evaluation and force fresh Random Forest & Baseline training."""
    t0 = time.perf_counter()
    _EVAL_CACHE.clear()
    _FORECAST_CACHE.clear()
    summary = evaluate_models(records, branch_id=branch_id, stockout_aware=stockout_aware)
    duration_ms = round((time.perf_counter() - t0) * 1000, 1)
    df = prepare_sales_dataframe(records, branch_id=branch_id)
    unique_dates = int(df["date"].nunique()) if not df.empty else 0
    unique_items = int(df.groupby(["item_name", "timeline"]).ngroups) if not df.empty else 0
    improvement_pct = 0
    if summary.rf_mae is not None and summary.baseline_mae > 0:
        improvement_pct = max(0, round(((summary.baseline_mae - summary.rf_mae) / summary.baseline_mae) * 100))

    return {
        "trained_rows": int(len(df)),
        "unique_dates": unique_dates,
        "unique_items": unique_items,
        "baseline_mae": summary.baseline_mae,
        "rf_mae": summary.rf_mae,
        "baseline_wape": summary.baseline_wape,
        "rf_wape": summary.rf_wape,
        "baseline_bias": summary.baseline_bias,
        "rf_bias": summary.rf_bias,
        "stockout_frequency_pct": summary.stockout_frequency_pct,
        "selected_model": summary.selected_model,
        "improvement_pct": improvement_pct,
        "duration_ms": duration_ms,
        "trained_at": datetime.now().isoformat(timespec="seconds"),
    }
