"""Historical seasonal food intelligence (Summer, Monsoon, Post-monsoon, Winter).
Works offline from historical sales dates without requiring live weather."""

from __future__ import annotations

from datetime import date
from typing import Any

import pandas as pd

from ml.forecaster import TIMELINE_ORDER, prepare_sales_dataframe

SEASON_ORDER = ["Summer", "Monsoon", "Post-monsoon", "Winter"]

SEASON_META: dict[str, dict[str, str]] = {
    "Summer": {"months": "Mar–May", "climate_profile": "Warm / Hot"},
    "Monsoon": {"months": "Jun–Sep", "climate_profile": "Rainy / Humid"},
    "Post-monsoon": {"months": "Oct–Nov", "climate_profile": "Mild / Pleasant"},
    "Winter": {"months": "Dec–Feb", "climate_profile": "Cool / Crisp"},
}


def get_season_for_month(month: int) -> str:
    if month in (3, 4, 5):
        return "Summer"
    if month in (6, 7, 8, 9):
        return "Monsoon"
    if month in (10, 11):
        return "Post-monsoon"
    return "Winter"


def get_season_for_date(target_date: str | date | None = None) -> str:
    if target_date is None:
        dt = date.today()
    elif isinstance(target_date, date):
        dt = target_date
    else:
        dt = date.fromisoformat(str(target_date)[:10])
    return get_season_for_month(dt.month)


def analyze_seasonal_intelligence(
    records: list[dict[str, Any]],
    target_date: str | None = None,
    branch_id: str | int | None = None,
) -> dict[str, Any]:
    """Compute historical seasonal popularity, growth vs annual avg, and meal-period top items."""
    active_season = get_season_for_date(target_date)
    if not records:
        return {
            "active_season": active_season,
            "seasons_observed": [],
            "seasons_missing": SEASON_ORDER,
            "seasonal_summary": [],
            "item_seasonality": [],
            "meal_period_top_items": {},
            "active_season_highlights": {"rising": [], "declining": [], "top_by_meal_period": {}},
        }

    df = prepare_sales_dataframe(records, branch_id=branch_id)
    if df.empty:
        return {
            "active_season": active_season,
            "seasons_observed": [],
            "seasons_missing": SEASON_ORDER,
            "seasonal_summary": [],
            "item_seasonality": [],
            "meal_period_top_items": {},
            "active_season_highlights": {"rising": [], "declining": [], "top_by_meal_period": {}},
        }

    df["season"] = df["month"].apply(get_season_for_month)
    observed_seasons = [s for s in SEASON_ORDER if s in set(df["season"].unique())]
    missing_seasons = [s for s in SEASON_ORDER if s not in observed_seasons]

    # Overall annual average per (item_name, timeline)
    annual_stats = (
        df.groupby(["item_name", "timeline"])["actual_quantity"]
        .agg(annual_avg="mean", annual_total="sum", total_days="count")
        .reset_index()
    )

    # Seasonal stats per (season, item_name, timeline)
    seasonal_stats = (
        df.groupby(["season", "item_name", "timeline"])["actual_quantity"]
        .agg(seasonal_avg="mean", seasonal_total="sum", days_observed="count")
        .reset_index()
    )

    merged = seasonal_stats.merge(annual_stats, on=["item_name", "timeline"], how="left")
    merged["growth_vs_annual_pct"] = merged.apply(
        lambda r: round(((r["seasonal_avg"] - r["annual_avg"]) / r["annual_avg"]) * 100.0, 1)
        if r["annual_avg"] > 0
        else 0.0,
        axis=1,
    )

    def _classify_trend(pct: float) -> str:
        if pct >= 5.0:
            return "Rising"
        if pct <= -5.0:
            return "Declining"
        return "Steady"

    merged["trend"] = merged["growth_vs_annual_pct"].apply(_classify_trend)

    # Seasonal summary across all items
    daily_totals = df.groupby(["date", "season"])["actual_quantity"].sum().reset_index()
    overall_daily_avg = float(daily_totals["actual_quantity"].mean()) if not daily_totals.empty else 0.0

    seasonal_summary: list[dict[str, Any]] = []
    for s in SEASON_ORDER:
        s_daily = daily_totals[daily_totals["season"] == s]["actual_quantity"]
        if s_daily.empty:
            seasonal_summary.append(
                {
                    "season": s,
                    "months": SEASON_META[s]["months"],
                    "climate_profile": SEASON_META[s]["climate_profile"],
                    "days_observed": 0,
                    "avg_daily_total_qty": None,
                    "growth_vs_annual_pct": None,
                    "has_data": False,
                }
            )
        else:
            s_avg = float(s_daily.mean())
            g_pct = round(((s_avg - overall_daily_avg) / overall_daily_avg) * 100.0, 1) if overall_daily_avg > 0 else 0.0
            seasonal_summary.append(
                {
                    "season": s,
                    "months": SEASON_META[s]["months"],
                    "climate_profile": SEASON_META[s]["climate_profile"],
                    "days_observed": int(len(s_daily)),
                    "avg_daily_total_qty": round(s_avg, 1),
                    "growth_vs_annual_pct": g_pct,
                    "has_data": True,
                }
            )

    item_seasonality: list[dict[str, Any]] = []
    for _, r in merged.iterrows():
        item_seasonality.append(
            {
                "season": r["season"],
                "item_name": r["item_name"],
                "timeline": r["timeline"],
                "seasonal_avg_qty": round(float(r["seasonal_avg"]), 1),
                "annual_avg_qty": round(float(r["annual_avg"]), 1),
                "growth_vs_annual_pct": float(r["growth_vs_annual_pct"]),
                "trend": r["trend"],
                "seasonal_total_qty": int(round(float(r["seasonal_total"]))),
                "days_observed": int(r["days_observed"]),
            }
        )

    timeline_rank = {name: i for i, name in enumerate(TIMELINE_ORDER)}
    item_seasonality.sort(
        key=lambda x: (
            SEASON_ORDER.index(x["season"]) if x["season"] in SEASON_ORDER else 99,
            timeline_rank.get(x["timeline"], 99),
            -x["seasonal_avg_qty"],
        )
    )

    # Meal-period top items per season
    meal_period_top_items: dict[str, dict[str, list[dict[str, Any]]]] = {}
    for s in observed_seasons:
        s_rows = [r for r in item_seasonality if r["season"] == s]
        by_tl: dict[str, list[dict[str, Any]]] = {}
        for r in s_rows:
            by_tl.setdefault(r["timeline"], []).append(r)
        meal_period_top_items[s] = {
            tl: sorted(items, key=lambda x: x["seasonal_avg_qty"], reverse=True)[:5]
            for tl, items in sorted(by_tl.items(), key=lambda kv: timeline_rank.get(kv[0], 99))
        }

    # Active season highlights
    active_rows = [r for r in item_seasonality if r["season"] == active_season]
    rising = sorted(
        [r for r in active_rows if r["growth_vs_annual_pct"] >= 3.0],
        key=lambda x: x["growth_vs_annual_pct"],
        reverse=True,
    )[:5]
    declining = sorted(
        [r for r in active_rows if r["growth_vs_annual_pct"] <= -3.0],
        key=lambda x: x["growth_vs_annual_pct"],
    )[:5]

    return {
        "active_season": active_season,
        "seasons_observed": observed_seasons,
        "seasons_missing": missing_seasons,
        "seasonal_summary": seasonal_summary,
        "item_seasonality": item_seasonality,
        "meal_period_top_items": meal_period_top_items,
        "active_season_highlights": {
            "rising": rising,
            "declining": declining,
            "top_by_meal_period": meal_period_top_items.get(active_season, {}),
        },
    }
