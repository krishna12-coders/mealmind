"""Weather forecasting helper with Open-Meteo live lookup and structured error handling."""

from __future__ import annotations

import json
import time
import urllib.error
import urllib.request
from datetime import date
from typing import Any

_WEATHER_CACHE: dict[tuple[str, float, float], tuple[float, dict[str, Any]]] = {}
_WEATHER_CACHE_TTL_SEC = 900.0


def _safe_idx_float(arr: list[Any] | None, idx: int, default: float) -> float:
    if not arr or idx >= len(arr) or arr[idx] is None:
        return default
    try:
        return float(arr[idx])
    except (TypeError, ValueError):
        return default


def get_weather_forecast(
    target_date: str,
    latitude: float = 19.0760,
    longitude: float = 72.8777,
    manual_override: dict[str, Any] | None = None,
    location_label: str | None = None,
    use_live_api: bool = True,
) -> dict[str, Any]:
    """Return weather forecast for target_date with explicit error handling and fallback."""
    try:
        parsed_date = date.fromisoformat(target_date)
    except ValueError as exc:
        raise ValueError(f"Invalid target_date '{target_date}'. Expected YYYY-MM-DD.") from exc

    loc_name = location_label or "Mumbai"

    if manual_override and any(
        manual_override.get(k) is not None for k in ("temperature", "precipitation", "cloud_cover")
    ):
        temp = float(manual_override["temperature"]) if manual_override.get("temperature") is not None else 28.0
        precip = float(manual_override["precipitation"]) if manual_override.get("precipitation") is not None else 0.0
        cloud = float(manual_override["cloud_cover"]) if manual_override.get("cloud_cover") is not None else 25.0
        hum = float(manual_override["humidity"]) if manual_override.get("humidity") is not None else (82.0 if precip > 2 else 62.0)
        return {
            "date": target_date,
            "temperature": round(temp, 1),
            "temp_min": round(temp - 3.0, 1),
            "temp_max": round(temp + 3.0, 1),
            "precipitation": round(max(0.0, precip), 1),
            "cloud_cover": round(min(100.0, max(0.0, cloud)), 1),
            "humidity": round(min(100.0, max(10.0, hum)), 0),
            "wind_speed": None,
            "condition": _classify_condition(precip, cloud),
            "location": loc_name,
            "source": "manual",
            "status": "ok",
            "warning": None,
        }

    url = (
        f"https://api.open-meteo.com/v1/forecast?"
        f"latitude={latitude}&longitude={longitude}"
        f"&current=temperature_2m,relative_humidity_2m,precipitation,cloud_cover,wind_speed_10m"
        f"&daily=temperature_2m_mean,temperature_2m_min,temperature_2m_max,"
        f"precipitation_sum,cloud_cover_mean,wind_speed_10m_max,relative_humidity_2m_mean"
        f"&timezone=auto&forecast_days=14"
    )

    fallback_reason = (
        "Live Weather API disabled in Settings; using seasonal estimate."
        if not use_live_api
        else "Weather API unavailable; using seasonal estimate."
    )
    if use_live_api:
        cache_key = (target_date, round(float(latitude), 2), round(float(longitude), 2))
        cached = _WEATHER_CACHE.get(cache_key)
        if cached and (time.monotonic() - cached[0]) < _WEATHER_CACHE_TTL_SEC:
            return dict(cached[1])
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "MealMindAI/1.0"})
            with urllib.request.urlopen(req, timeout=5) as resp:
                if resp.status != 200:
                    fallback_reason = f"Weather API returned HTTP {resp.status}; using seasonal estimate."
                else:
                    payload = json.loads(resp.read().decode("utf-8"))
                    daily = payload.get("daily", {})
                    current = payload.get("current", {})
                    dates = daily.get("time", [])
                    if target_date in dates:
                        idx = dates.index(target_date)
                        is_today_live = idx == 0 and current.get("temperature_2m") is not None
                        temp = (
                            float(current["temperature_2m"])
                            if is_today_live
                            else _safe_idx_float(daily.get("temperature_2m_mean"), idx, 28.0)
                        )
                        t_min = _safe_idx_float(daily.get("temperature_2m_min"), idx, temp - 3.0)
                        t_max = _safe_idx_float(daily.get("temperature_2m_max"), idx, temp + 3.0)
                        precip = (
                            float(current.get("precipitation", 0.0))
                            if is_today_live
                            else _safe_idx_float(daily.get("precipitation_sum"), idx, 0.0)
                        )
                        cloud = (
                            float(current.get("cloud_cover", 25.0))
                            if is_today_live
                            else _safe_idx_float(daily.get("cloud_cover_mean"), idx, 25.0)
                        )
                        wind = (
                            float(current.get("wind_speed_10m", 10.0))
                            if is_today_live
                            else _safe_idx_float(daily.get("wind_speed_10m_max"), idx, 10.0)
                        )
                        humidity = 53.0
                        res_obj = {
                            "date": target_date,
                            "temperature": round(temp, 1),
                            "temp_min": round(t_min, 1),
                            "temp_max": round(t_max, 1),
                            "precipitation": round(max(0.0, precip), 1),
                            "cloud_cover": round(min(100.0, max(0.0, cloud)), 1),
                            "humidity": round(min(100.0, max(10.0, humidity)), 0),
                            "wind_speed": round(wind, 1),
                            "condition": _classify_condition(precip, cloud),
                            "location": loc_name,
                            "source": "open-meteo-live" if is_today_live else "open-meteo",
                            "status": "ok",
                            "warning": None,
                        }
                        _WEATHER_CACHE[cache_key] = (time.monotonic(), res_obj)
                        return dict(res_obj)
                    fallback_reason = (
                        f"Date {target_date} is outside the 14-day live forecast window; using seasonal estimate."
                    )
        except urllib.error.HTTPError as exc:
            fallback_reason = f"Weather API HTTP error ({exc.code}); using seasonal estimate."
        except urllib.error.URLError:
            fallback_reason = "Network unreachable for Weather API; using seasonal estimate."
        except TimeoutError:
            fallback_reason = "Weather API request timed out; using seasonal estimate."
        except (json.JSONDecodeError, KeyError, TypeError, ValueError):
            fallback_reason = "Unexpected Weather API response format; using seasonal estimate."

    # Deterministic seasonal fallback so offline/out-of-range demos never break
    month = parsed_date.month
    if month in (6, 7, 8, 9):
        temp, precip, cloud, humidity = 27.5, 8.0, 70.0, 53.0
    elif month in (3, 4, 5):
        temp, precip, cloud, humidity = 33.0, 0.5, 20.0, 53.0
    else:
        temp, precip, cloud, humidity = 26.0, 0.0, 18.0, 53.0

    return {
        "date": target_date,
        "temperature": temp,
        "temp_min": round(temp - 3.0, 1),
        "temp_max": round(temp + 3.0, 1),
        "precipitation": precip,
        "cloud_cover": cloud,
        "humidity": humidity,
        "wind_speed": None,
        "condition": _classify_condition(precip, cloud),
        "location": loc_name,
        "source": "fallback",
        "status": "fallback",
        "warning": fallback_reason,
    }


def _classify_condition(precipitation: float, cloud_cover: float) -> str:
    if precipitation >= 5.0:
        return "Rainy"
    if precipitation > 0.5:
        return "Light Rain"
    if cloud_cover >= 60.0:
        return "Cloudy"
    if cloud_cover >= 30.0:
        return "Partly Cloudy"
    return "Clear"


def _safe_pearson(x: Any, y: Any) -> float | None:
    """Compute Pearson correlation safely, returning None if variance is zero or too few points."""
    import numpy as np

    xa = np.asarray(x, dtype=float)
    ya = np.asarray(y, dtype=float)
    mask = np.isfinite(xa) & np.isfinite(ya)
    xa, ya = xa[mask], ya[mask]
    if len(xa) < 5 or np.std(xa) < 1e-6 or np.std(ya) < 1e-6:
        return None
    corr = float(np.corrcoef(xa, ya)[0, 1])
    return round(corr, 3) if np.isfinite(corr) else None


def analyze_weather_sales_correlation(
    records: list[dict[str, Any]],
    branch_id: str | int | None = None,
) -> dict[str, Any]:
    """Compute historical weather-sales correlations and regime lifts from actual sales data."""
    from ml.forecaster import prepare_sales_dataframe

    if not records:
        return {
            "days_analyzed": 0,
            "overall_correlations": {"temperature": None, "precipitation": None, "cloud_cover": None},
            "rain_impact_items": [],
            "temperature_impact_items": [],
            "item_correlations": [],
        }

    df = prepare_sales_dataframe(records, branch_id=branch_id)
    if df.empty:
        return {
            "days_analyzed": 0,
            "overall_correlations": {"temperature": None, "precipitation": None, "cloud_cover": None},
            "rain_impact_items": [],
            "temperature_impact_items": [],
            "item_correlations": [],
        }

    daily = (
        df.groupby("date")
        .agg(
            total_sales=("actual_quantity", "sum"),
            temperature=("temperature", "mean"),
            precipitation=("precipitation", "mean"),
            cloud_cover=("cloud_cover", "mean"),
        )
        .reset_index()
    )

    overall_corr = {
        "temperature": _safe_pearson(daily["temperature"], daily["total_sales"]),
        "precipitation": _safe_pearson(daily["precipitation"], daily["total_sales"]),
        "cloud_cover": _safe_pearson(daily["cloud_cover"], daily["total_sales"]),
    }

    item_correlations: list[dict[str, Any]] = []
    rain_impact_items: list[dict[str, Any]] = []
    temp_impact_items: list[dict[str, Any]] = []

    for (item_name, timeline), grp in df.groupby(["item_name", "timeline"]):
        t_corr = _safe_pearson(grp["temperature"], grp["actual_quantity"])
        p_corr = _safe_pearson(grp["precipitation"], grp["actual_quantity"])
        c_corr = _safe_pearson(grp["cloud_cover"], grp["actual_quantity"])

        rainy = grp[grp["precipitation"] >= 2.0]["actual_quantity"]
        dry = grp[grp["precipitation"] < 2.0]["actual_quantity"]
        rain_lift_pct: float | None = None
        if len(rainy) >= 2 and len(dry) >= 2 and float(dry.mean()) > 0:
            rain_lift_pct = round(((float(rainy.mean()) - float(dry.mean())) / float(dry.mean())) * 100.0, 1)

        hot = grp[grp["temperature"] >= 30.0]["actual_quantity"]
        non_hot = grp[grp["temperature"] < 30.0]["actual_quantity"]
        hot_lift_pct: float | None = None
        if len(hot) >= 2 and len(non_hot) >= 2 and float(non_hot.mean()) > 0:
            hot_lift_pct = round(((float(hot.mean()) - float(non_hot.mean())) / float(non_hot.mean())) * 100.0, 1)

        row = {
            "item_name": item_name,
            "timeline": timeline,
            "days_observed": int(len(grp)),
            "temp_corr": t_corr,
            "precip_corr": p_corr,
            "cloud_corr": c_corr,
            "rain_lift_pct": rain_lift_pct,
            "hot_lift_pct": hot_lift_pct,
            "rainy_days_count": int(len(rainy)),
            "hot_days_count": int(len(hot)),
        }
        item_correlations.append(row)

        if rain_lift_pct is not None and abs(rain_lift_pct) >= 4.0:
            rain_impact_items.append(
                {
                    "item_name": item_name,
                    "timeline": timeline,
                    "rain_lift_pct": rain_lift_pct,
                    "rainy_avg": round(float(rainy.mean()), 1),
                    "dry_avg": round(float(dry.mean()), 1),
                    "rainy_days": int(len(rainy)),
                    "precip_corr": p_corr,
                }
            )
        if hot_lift_pct is not None and abs(hot_lift_pct) >= 4.0:
            temp_impact_items.append(
                {
                    "item_name": item_name,
                    "timeline": timeline,
                    "hot_lift_pct": hot_lift_pct,
                    "hot_avg": round(float(hot.mean()), 1),
                    "normal_avg": round(float(non_hot.mean()), 1),
                    "hot_days": int(len(hot)),
                    "temp_corr": t_corr,
                }
            )

    rain_impact_items.sort(key=lambda x: abs(x["rain_lift_pct"]), reverse=True)
    temp_impact_items.sort(key=lambda x: abs(x["hot_lift_pct"]), reverse=True)
    item_correlations.sort(
        key=lambda x: max(abs(x["precip_corr"] or 0.0), abs(x["temp_corr"] or 0.0)),
        reverse=True,
    )

    return {
        "days_analyzed": int(len(daily)),
        "overall_correlations": overall_corr,
        "rain_impact_items": rain_impact_items[:12],
        "temperature_impact_items": temp_impact_items[:12],
        "item_correlations": item_correlations,
    }


def attribute_weather_signals(
    records: list[dict[str, Any]],
    target_weather: dict[str, Any],
    branch_id: str | int | None = None,
) -> dict[str, Any]:
    """Attribute target-date weather conditions to item-level demand signals using historical correlations."""
    corr_data = analyze_weather_sales_correlation(records, branch_id=branch_id)
    temp = float(target_weather.get("temperature", 28.0) or 28.0)
    precip = float(target_weather.get("precipitation", 0.0) or 0.0)
    cloud = float(target_weather.get("cloud_cover", 25.0) or 25.0)
    condition = target_weather.get("condition") or _classify_condition(precip, cloud)

    active_signals: list[str] = []
    if precip >= 2.0:
        active_signals.append(f"Rainy ({precip:.1f} mm)")
    if temp >= 30.0:
        active_signals.append(f"Hot ({temp:.1f}°C)")
    elif temp <= 21.0:
        active_signals.append(f"Cool ({temp:.1f}°C)")
    if cloud >= 60.0 and precip < 2.0:
        active_signals.append(f"Overcast ({cloud:.0f}% cloud)")
    if not active_signals:
        active_signals.append(f"Mild ({temp:.1f}°C, {condition})")

    attributions: list[dict[str, Any]] = []
    for row in corr_data["item_correlations"]:
        drivers: list[str] = []
        expected_shift_pct = 0.0

        if precip >= 2.0 and row["rain_lift_pct"] is not None and abs(row["rain_lift_pct"]) >= 4.0:
            drivers.append(f"Rain lift {row['rain_lift_pct']:+.1f}% ({row['rainy_days_count']}d history)")
            expected_shift_pct += row["rain_lift_pct"]
        if temp >= 30.0 and row["hot_lift_pct"] is not None and abs(row["hot_lift_pct"]) >= 4.0:
            drivers.append(f"Hot-day lift {row['hot_lift_pct']:+.1f}% ({row['hot_days_count']}d history)")
            expected_shift_pct += row["hot_lift_pct"]
        elif temp <= 21.0 and row["temp_corr"] is not None and abs(row["temp_corr"]) >= 0.25:
            direction = "boost" if row["temp_corr"] < 0 else "dip"
            drivers.append(f"Cool-day {direction} (r={row['temp_corr']:.2f})")

        if drivers:
            attributions.append(
                {
                    "item_name": row["item_name"],
                    "timeline": row["timeline"],
                    "expected_shift_pct": round(expected_shift_pct, 1),
                    "signal_direction": "Positive" if expected_shift_pct > 0 else ("Negative" if expected_shift_pct < 0 else "Watch"),
                    "drivers": drivers,
                    "precip_corr": row["precip_corr"],
                    "temp_corr": row["temp_corr"],
                }
            )

    attributions.sort(key=lambda x: abs(x["expected_shift_pct"]), reverse=True)

    return {
        "target_weather": {
            "temperature": temp,
            "precipitation": precip,
            "cloud_cover": cloud,
            "condition": condition,
        },
        "active_signals": active_signals,
        "overall_correlations": corr_data["overall_correlations"],
        "days_analyzed": corr_data["days_analyzed"],
        "item_attributions": attributions[:15],
    }
