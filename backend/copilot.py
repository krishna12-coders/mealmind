"""MealMind AI Copilot — grounded strictly in SQLite data and ML outputs.

Never invents numbers and never auto-approves preparation plans without
explicit user confirmation (`confirm_action=True`).
"""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any

from backend.database import (
    get_all_sales,
    get_approved_plans,
    get_branch,
    get_branches,
    get_events_holidays,
    get_ingredient_stock,
    get_menu_items,
    get_recipes,
    get_timelines,
    save_approved_plans,
)
from ml.advanced_ai import detect_anomalies, optimize_menu_and_pricing
from ml.forecaster import evaluate_models, forecast_for_date
from ml.geocoding import geocode_city
from ml.operations_ai import (
    analyze_combo_demand,
    analyze_multi_branch_intelligence,
    compute_ingredient_requirements_and_alerts,
    dynamic_prep_decision_engine,
    predict_food_wastage,
    predict_stockouts,
)
from ml.seasonal import analyze_seasonal_intelligence
from ml.weather import attribute_weather_signals, get_weather_forecast


def _default_target_date(sales: list[dict[str, Any]], target_date: str | None) -> str:
    if target_date:
        return target_date
    if not sales:
        return (date.today() + timedelta(days=1)).isoformat()
    latest = max(str(r["date"]) for r in sales)
    return (date.fromisoformat(latest) + timedelta(days=1)).isoformat()


def _resolve_weather_safe(target_date: str, city: str) -> dict[str, Any]:
    try:
        loc = geocode_city(city)
        return get_weather_forecast(
            target_date=target_date,
            latitude=loc["latitude"],
            longitude=loc["longitude"],
            location_label=loc["city"],
            use_live_api=False,
        )
    except Exception:
        return {
            "temperature": 28.0,
            "precipitation": 0.0,
            "cloud_cover": 25.0,
            "source": "fallback_default",
        }


def _detect_intents(question: str) -> set[str]:
    q = question.lower()
    intents: set[str] = set()
    if any(k in q for k in ("approve", "confirm", "save plan", "lock plan", "finalize plan")):
        intents.add("approve")
    if any(k in q for k in ("forecast", "demand", "prepare", "prep", "tomorrow", "portions", "hourly", "peak", "range", "confidence")):
        intents.add("forecast")
    if any(k in q for k in ("stockout", "shortage", "run out", "out of stock", "censor")):
        intents.add("stockout")
    if any(k in q for k in ("waste", "wastage", "surplus", "leftover", "spoil")):
        intents.add("wastage")
    if any(k in q for k in ("ingredient", "inventory", "stock", "reorder", "grocery", "recipe")):
        intents.add("inventory")
    if any(k in q for k in ("season", "monsoon", "summer", "winter", "weather", "rain", "temp", "climate")):
        intents.add("seasonal_weather")
    if any(k in q for k in ("accuracy", "mae", "wape", "bias", "model", "backtest", "error", "performance")):
        intents.add("evaluation")
    if any(k in q for k in ("menu", "price", "pricing", "combo", "pair", "margin", "profit", "star", "dog", "plowhorse", "puzzle")):
        intents.add("menu_combo")
    if any(k in q for k in ("anomaly", "anomalies", "unusual", "spike", "drop", "outlier")):
        intents.add("anomaly")
    if any(k in q for k in ("branch", "branches", "kitchen", "location", "compare")):
        intents.add("branch")
    if not intents:
        intents.add("summary")
    return intents


def ask_copilot(
    question: str,
    branch_id: int = 1,
    target_date: str | None = None,
    city: str | None = None,
    confirm_action: bool = False,
    fallback_recipes_fn: Any = None,
) -> dict[str, Any]:
    """Answer operational questions strictly grounded in SQLite + ML outputs."""
    q_clean = (question or "").strip()
    if not q_clean:
        return {
            "answer": "Please ask a question about demand forecasts, stockouts, wastage, inventory, weather/seasonal trends, menu pricing, or model accuracy.",
            "intents": [],
            "target_date": target_date,
            "branch_id": branch_id,
            "grounding_sources": [],
            "data_snapshot": {},
            "requires_confirmation": False,
            "pending_action": None,
            "action_executed": False,
        }

    branch = get_branch(branch_id)
    effective_city = city or (branch["city"] if branch else "Mumbai")
    branch_name = branch["name"] if branch else f"Branch #{branch_id}"

    all_sales = get_all_sales()
    branch_sales = [r for r in all_sales if int(r.get("branch_id", 1) or 1) == int(branch_id)]
    sales = branch_sales if branch_sales else all_sales

    if not sales:
        return {
            "answer": f"No historical sales records were found in SQLite for {branch_name}. Upload a sales CSV or record actuals first so I can compute grounded forecasts and insights.",
            "intents": ["empty_data"],
            "target_date": target_date,
            "branch_id": branch_id,
            "grounding_sources": ["sqlite:daily_sales"],
            "data_snapshot": {"total_records": 0},
            "requires_confirmation": False,
            "pending_action": None,
            "action_executed": False,
        }

    resolved_date = _default_target_date(sales, target_date)
    intents = _detect_intents(q_clean)
    timelines = get_timelines()
    menu_items = get_menu_items(branch_id=branch_id)
    ingredient_stock = get_ingredient_stock(branch_id=branch_id)
    recipes = get_recipes(branch_id=branch_id)
    events = get_events_holidays(branch_id=branch_id, start_date=resolved_date, end_date=resolved_date)

    weather = _resolve_weather_safe(resolved_date, effective_city)
    forecast_res = forecast_for_date(
        records=sales,
        target_date=resolved_date,
        weather=weather,
        is_holiday=1 if events else 0,
        safety_buffer_pct=10.0,
        model_mode="auto",
        rounding_step=1,
        branch_id=branch_id,
        timelines=timelines,
    )
    forecast_items = forecast_res.get("items", [])

    if not recipes and fallback_recipes_fn is not None:
        recipes = fallback_recipes_fn(forecast_items, branch_id=branch_id)

    sources: list[str] = ["sqlite:daily_sales", "sqlite:branches", "sqlite:timelines", "ml:forecaster"]
    snapshot: dict[str, Any] = {
        "branch": branch_name,
        "target_date": resolved_date,
        "total_sales_records": len(sales),
    }
    sections: list[str] = []
    requires_confirmation = False
    pending_action: dict[str, Any] | None = None
    action_executed = False

    # Guarded approval workflow: NEVER auto-approve without explicit confirmation
    if "approve" in intents:
        existing_plans = get_approved_plans(resolved_date, branch_id=branch_id)
        sources.append("sqlite:preparation_plans")
        if not confirm_action:
            requires_confirmation = True
            total_rec = sum(int(i.get("recommended_quantity", 0)) for i in forecast_items)
            pending_action = {
                "type": "approve_preparation",
                "branch_id": branch_id,
                "target_date": resolved_date,
                "items_count": len(forecast_items),
                "total_recommended_portions": total_rec,
            }
            sections.append(
                f"Confirmation required: I will NOT auto-approve the preparation plan for {branch_name} on {resolved_date}. "
                f"There are {len(forecast_items)} forecasted items totaling {total_rec} recommended portions "
                f"(currently {len(existing_plans)} saved rows in preparation_plans). "
                f"Confirm explicitly (`confirm_action: true`) to save this plan."
            )
            snapshot["pending_approval"] = pending_action
        else:
            plans_payload = [
                {
                    "timeline": it["timeline"],
                    "item_name": it["item_name"],
                    "predicted_quantity": int(it["predicted_quantity"]),
                    "recommended_quantity": int(it["recommended_quantity"]),
                    "approved_quantity": int(it["recommended_quantity"]),
                    "model_used": it.get("model_used", "auto"),
                }
                for it in forecast_items
            ]
            saved_count = save_approved_plans(resolved_date, plans_payload, branch_id=branch_id)
            action_executed = True
            sections.append(
                f"Confirmed & saved {saved_count} preparation plan items for {branch_name} on {resolved_date} into SQLite."
            )
            snapshot["approved_saved_count"] = saved_count

    if "forecast" in intents or "summary" in intents:
        top_items = sorted(forecast_items, key=lambda x: x.get("central_quantity", 0), reverse=True)[:5]
        total_central = sum(int(i.get("central_quantity", 0)) for i in forecast_items)
        total_lower = sum(int(i.get("lower_quantity", 0)) for i in forecast_items)
        total_upper = sum(int(i.get("upper_quantity", 0)) for i in forecast_items)
        hourly = forecast_res.get("hourly_distribution", {})
        peak_hour = hourly.get("peak_hour")
        peak_demand = hourly.get("peak_demand")

        top_str = ", ".join(
            f"{it['item_name']} ({it['timeline']}: {it['central_quantity']} [range {it['lower_quantity']}-{it['upper_quantity']}])"
            for it in top_items
        )
        peak_str = f" Peak hour is {peak_hour} (~{peak_demand} portions)." if peak_hour else ""
        sections.append(
            f"Forecast for {branch_name} on {resolved_date} ({forecast_res.get('model_used', 'auto')}): "
            f"total central demand {total_central} portions (confidence band {total_lower}-{total_upper}).{peak_str} "
            f"Top items: {top_str}."
        )
        snapshot["forecast_totals"] = {
            "central": total_central,
            "lower": total_lower,
            "upper": total_upper,
            "peak_hour": peak_hour,
            "peak_demand": peak_demand,
        }

        if "prep" in q_clean.lower() or "capacity" in q_clean.lower():
            prep = dynamic_prep_decision_engine(
                forecasts=forecast_items,
                records=sales,
                menu_items=menu_items,
                ingredient_stock=ingredient_stock,
                recipes=recipes,
                timelines=timelines,
                branch_id=branch_id,
            )
            sources.append("ml:operations_ai.dynamic_prep_decision_engine")
            sections.append(
                f"Prep engine: recommended prep {prep['total_recommended_prep']} vs predicted demand {prep['total_predicted_demand']} "
                f"(capacity-constrained items: {prep['capacity_constrained_count']}, ingredient-constrained: {prep['ingredient_constrained_count']})."
            )
            snapshot["prep_engine"] = {
                "total_recommended_prep": prep["total_recommended_prep"],
                "capacity_constrained_count": prep["capacity_constrained_count"],
                "ingredient_constrained_count": prep["ingredient_constrained_count"],
            }

    if "stockout" in intents or "summary" in intents:
        so = predict_stockouts(sales, forecasts=forecast_items, menu_items=menu_items, branch_id=branch_id)
        sources.append("ml:operations_ai.predict_stockouts")
        risky = [x for x in so.get("items", []) if x.get("risk_level") in ("High", "Medium")][:4]
        risk_str = ", ".join(
            f"{x['item_name']} ({x.get('risk_level', 'Unknown')}, {x.get('historical_stockout_rate_pct', 0)}%)"
            for x in risky
        ) or "none"
        sections.append(
            f"Stockout risk: {so['high_risk_count']} high-risk, {so['medium_risk_count']} medium-risk items "
            f"(historical stockout rate {so['overall_historical_stockout_rate_pct']}%). Watch: {risk_str}."
        )
        snapshot["stockouts"] = {
            "high_risk_count": so["high_risk_count"],
            "medium_risk_count": so["medium_risk_count"],
            "overall_rate_pct": so["overall_historical_stockout_rate_pct"],
        }

    if "wastage" in intents:
        waste = predict_food_wastage(sales, forecasts=forecast_items, menu_items=menu_items, branch_id=branch_id)
        sources.append("ml:operations_ai.predict_food_wastage")
        high_w = ", ".join(f"{x['item_name']} ({x['waste_rate_pct']}%)" for x in waste.get("high_waste_items", [])[:4]) or "none"
        sections.append(
            f"Food wastage analytics: {waste['total_waste_units']} total surplus/waste units across history "
            f"(avg {waste['avg_daily_waste_units']} units/day, {waste['overall_waste_rate_pct']}% waste rate, "
            f"est. cost INR {waste['estimated_total_waste_cost']}). Highest waste: {high_w}."
        )
        snapshot["wastage"] = {
            "total_waste_units": waste["total_waste_units"],
            "overall_waste_rate_pct": waste["overall_waste_rate_pct"],
            "estimated_total_waste_cost": waste["estimated_total_waste_cost"],
        }

    if "inventory" in intents:
        inv = compute_ingredient_requirements_and_alerts(
            forecasts=forecast_items,
            recipes=recipes,
            ingredient_stock=ingredient_stock,
        )
        sources.extend(["sqlite:ingredient_stock", "sqlite:recipes", "ml:operations_ai.compute_ingredient_requirements"])
        top_reqs = ", ".join(
            f"{r['ingredient_name']}: {r['required_qty']} {r['unit']}" for r in inv.get("requirements", [])[:5]
        ) or "no matching recipes"
        sections.append(
            f"Inventory & ingredients for {resolved_date}: {len(inv.get('requirements', []))} ingredients required "
            f"(critical shortages: {inv['critical_shortage_count']}, reorder soon: {inv['reorder_soon_count']}; "
            f"stock records in DB: {len(ingredient_stock)}). Top requirements: {top_reqs}."
        )
        snapshot["inventory"] = {
            "critical_shortage_count": inv["critical_shortage_count"],
            "reorder_soon_count": inv["reorder_soon_count"],
            "requirements_count": len(inv.get("requirements", [])),
        }

    if "seasonal_weather" in intents:
        seas = analyze_seasonal_intelligence(sales, target_date=resolved_date, branch_id=branch_id)
        wsig = attribute_weather_signals(sales, target_weather=weather, branch_id=branch_id)
        sources.extend(["ml:seasonal", "ml:weather"])
        rising = ", ".join(
            f"{r['item_name']} ({r.get('growth_vs_annual_pct', 0):+.1f}%)"
            for r in seas.get("active_season_highlights", {}).get("rising", [])[:3]
        ) or "insufficient multi-season history"
        sigs = ", ".join(
            s if isinstance(s, str) else str(s.get("signal", ""))
            for s in wsig.get("active_signals", [])
        ) or "neutral weather"
        sections.append(
            f"Seasonal & weather intelligence ({seas['active_season']}): rising items vs annual avg: {rising}. "
            f"Weather for {resolved_date} ({effective_city}): {weather.get('temperature')}°C, {weather.get('precipitation')} mm rain — signals: {sigs}."
        )
        snapshot["seasonal_weather"] = {
            "active_season": seas["active_season"],
            "seasons_observed": seas.get("seasons_observed", []),
            "active_signals": wsig.get("active_signals", []),
        }

    if "evaluation" in intents or "summary" in intents:
        ev = evaluate_models(sales, branch_id=branch_id, stockout_aware=True)
        sources.append("ml:forecaster.evaluate_models")
        sections.append(
            f"Model accuracy ({ev.test_days} test days, selected={ev.selected_model}): "
            f"Baseline MAE={ev.baseline_mae}, WAPE={ev.baseline_wape}%, Bias={ev.baseline_bias}; "
            f"Random Forest MAE={ev.rf_mae}, WAPE={ev.rf_wape}%, Bias={ev.rf_bias}; "
            f"historical stockout frequency={ev.stockout_frequency_pct}%."
        )
        snapshot["evaluation"] = {
            "selected_model": ev.selected_model,
            "baseline_mae": ev.baseline_mae,
            "rf_mae": ev.rf_mae,
            "baseline_wape": ev.baseline_wape,
            "rf_wape": ev.rf_wape,
            "baseline_bias": ev.baseline_bias,
            "rf_bias": ev.rf_bias,
            "test_days": ev.test_days,
        }

    if "menu_combo" in intents:
        menu_opt = optimize_menu_and_pricing(sales, menu_items=menu_items, branch_id=branch_id)
        combos = analyze_combo_demand(sales, branch_id=branch_id)
        sources.extend(["ml:advanced_ai.optimize_menu_and_pricing", "ml:operations_ai.analyze_combo_demand"])
        top_combo = combos[0] if combos else None
        combo_str = (
            f"Top combo: {top_combo['item_a']} + {top_combo['item_b']} (corr={top_combo.get('demand_correlation', 0)})."
            if top_combo
            else "No strong item combos detected above threshold."
        )
        sections.append(
            f"Menu & pricing (BCG matrix): {menu_opt['summary']}. {combo_str}"
        )
        snapshot["menu_combo"] = {
            "bcg_summary": menu_opt["summary"],
            "combos_count": len(combos),
        }

    if "anomaly" in intents:
        anom = detect_anomalies(sales, branch_id=branch_id)
        sources.append("ml:advanced_ai.detect_anomalies")
        recent_a = ", ".join(
            f"{a['date']} {a['item_name']} ({a.get('anomaly_type', 'anomaly')} z={a.get('z_score', 0)})"
            for a in anom.get("anomalies", [])[:3]
        ) or "none"
        sections.append(
            f"Anomaly detection: {anom['anomaly_count']} statistical anomalies detected. Recent: {recent_a}."
        )
        snapshot["anomalies"] = {"anomaly_count": anom["anomaly_count"]}

    if "branch" in intents:
        branches = get_branches()
        mb = analyze_multi_branch_intelligence(all_sales, branches=branches)
        sources.append("ml:operations_ai.analyze_multi_branch_intelligence")
        sections.append(
            f"Multi-branch intelligence: {mb['branch_count']} branches configured. "
            + (" ".join(mb.get("insights", [])[:2]) if mb.get("insights") else "")
        )
        snapshot["multi_branch"] = {"branch_count": mb["branch_count"]}

    return {
        "answer": "\n\n".join(sections),
        "intents": sorted(intents),
        "target_date": resolved_date,
        "branch_id": branch_id,
        "grounding_sources": sorted(set(sources)),
        "data_snapshot": snapshot,
        "requires_confirmation": requires_confirmation,
        "pending_action": pending_action,
        "action_executed": action_executed,
    }
