"""Operational AI modules: stockout predictor, food wastage predictor, ingredient & inventory alerts,
menu substitution intelligence, dynamic preparation decision engine, combo demand, and multi-branch intelligence."""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd

from ml.forecaster import TIMELINE_ORDER, prepare_sales_dataframe


def predict_stockouts(
    records: list[dict[str, Any]],
    forecasts: list[dict[str, Any]] | None = None,
    menu_items: list[dict[str, Any]] | None = None,
    branch_id: str | int | None = None,
) -> dict[str, Any]:
    """Predict item-level stockout risk from historical stockout frequency, recent demand velocity, and prep capacity."""
    df = prepare_sales_dataframe(records, branch_id=branch_id)
    if df.empty and not forecasts:
        return {"items": [], "high_risk_count": 0, "overall_historical_stockout_rate_pct": 0.0}

    cap_map: dict[str, float] = {}
    if menu_items:
        for m in menu_items:
            if m.get("prep_capacity") is not None:
                cap_map[str(m["item_name"]).strip()] = float(m["prep_capacity"])

    forecast_map: dict[tuple[str, str], dict[str, Any]] = {}
    if forecasts:
        for f in forecasts:
            forecast_map[(str(f["item_name"]).strip(), str(f["timeline"]).strip())] = f

    items_out: list[dict[str, Any]] = []
    if not df.empty:
        for (item_name, timeline), grp in df.groupby(["item_name", "timeline"]):
            g = grp.sort_values("date")
            so_rate = float(g["stockout_flag"].mean())
            recent_so_rate = float(g["stockout_flag"].tail(14).mean())
            avg_prepared = float(g["prepared_quantity"].tail(14).mean())
            fc = forecast_map.get((item_name, timeline), {})
            upper_demand = float(fc.get("upper_quantity", g["effective_demand"].tail(7).mean() * 1.15))
            central_demand = float(fc.get("predicted_quantity", g["effective_demand"].tail(7).mean()))
            prep_cap = cap_map.get(item_name, avg_prepared if avg_prepared > 0 else upper_demand)

            # Risk score combines recent stockout rate, overall rate, and upper-bound vs capacity pressure
            capacity_pressure = max(0.0, min(1.0, (upper_demand - prep_cap) / max(1.0, upper_demand)))
            risk_score = min(1.0, 0.50 * recent_so_rate + 0.25 * so_rate + 0.25 * capacity_pressure)

            if risk_score >= 0.45 or recent_so_rate >= 0.40:
                risk_level = "High"
            elif risk_score >= 0.22 or recent_so_rate >= 0.15:
                risk_level = "Medium"
            else:
                risk_level = "Low"

            expected_shortfall = max(0, int(round(upper_demand - prep_cap))) if upper_demand > prep_cap else 0
            action = (
                f"Increase prep buffer or raise capacity by +{expected_shortfall} units"
                if expected_shortfall > 0
                else ("Monitor mid-shift stock levels closely" if risk_level != "Low" else "Stock capacity adequate")
            )

            items_out.append(
                {
                    "item_name": item_name,
                    "timeline": timeline,
                    "risk_score": round(risk_score, 3),
                    "risk_level": risk_level,
                    "historical_stockout_rate_pct": round(so_rate * 100.0, 1),
                    "recent_14d_stockout_rate_pct": round(recent_so_rate * 100.0, 1),
                    "predicted_central": int(round(central_demand)),
                    "predicted_upper": int(round(upper_demand)),
                    "prep_capacity_or_avg": int(round(prep_cap)),
                    "expected_shortfall_units": expected_shortfall,
                    "recommended_action": action,
                }
            )

    items_out.sort(key=lambda x: x["risk_score"], reverse=True)
    overall_rate = round(float(df["stockout_flag"].mean() * 100.0), 2) if not df.empty else 0.0
    return {
        "items": items_out,
        "high_risk_count": sum(1 for i in items_out if i["risk_level"] == "High"),
        "medium_risk_count": sum(1 for i in items_out if i["risk_level"] == "Medium"),
        "overall_historical_stockout_rate_pct": overall_rate,
    }


def predict_food_wastage(
    records: list[dict[str, Any]],
    forecasts: list[dict[str, Any]] | None = None,
    menu_items: list[dict[str, Any]] | None = None,
    branch_id: str | int | None = None,
) -> dict[str, Any]:
    """Analyze historical food wastage (leftover_quantity) and flag over-preparation risks."""
    df = prepare_sales_dataframe(records, branch_id=branch_id)
    if df.empty:
        return {
            "total_waste_units": 0,
            "avg_daily_waste_units": 0.0,
            "overall_waste_rate_pct": 0.0,
            "estimated_total_waste_cost": 0.0,
            "items": [],
        }

    cost_map: dict[str, float] = {}
    if menu_items:
        for m in menu_items:
            c = m.get("cost_price") if m.get("cost_price") is not None else (float(m["price"]) * 0.45 if m.get("price") else 0.0)
            cost_map[str(m["item_name"]).strip()] = float(c or 0.0)

    forecast_map: dict[tuple[str, str], dict[str, Any]] = {}
    if forecasts:
        for f in forecasts:
            forecast_map[(str(f["item_name"]).strip(), str(f["timeline"]).strip())] = f

    total_prepared = float(df["prepared_quantity"].sum())
    total_waste = float(df["leftover_quantity"].sum())
    unique_days = max(1, int(df["date"].nunique()))

    item_rows: list[dict[str, Any]] = []
    total_waste_cost = 0.0
    for (item_name, timeline), grp in df.groupby(["item_name", "timeline"]):
        prep_sum = float(grp["prepared_quantity"].sum())
        waste_sum = float(grp["leftover_quantity"].sum())
        waste_rate = (waste_sum / prep_sum * 100.0) if prep_sum > 0 else 0.0
        avg_waste = float(grp["leftover_quantity"].mean())
        recent_waste = float(grp.sort_values("date")["leftover_quantity"].tail(14).mean())
        unit_cost = cost_map.get(item_name, 0.0)
        est_cost = round(waste_sum * unit_cost, 2)
        total_waste_cost += est_cost

        fc = forecast_map.get((item_name, timeline), {})
        rec_qty = float(fc.get("recommended_quantity", 0))
        upper_qty = float(fc.get("upper_quantity", 0))
        overprep_risk = "High" if (waste_rate >= 15.0 or (upper_qty > 0 and rec_qty > upper_qty)) else (
            "Medium" if waste_rate >= 8.0 else "Low"
        )

        item_rows.append(
            {
                "item_name": item_name,
                "timeline": timeline,
                "total_waste_units": int(round(waste_sum)),
                "avg_daily_waste_units": round(avg_waste, 1),
                "recent_14d_avg_waste": round(recent_waste, 1),
                "waste_rate_pct": round(waste_rate, 1),
                "estimated_waste_cost": est_cost,
                "overprep_risk": overprep_risk,
            }
        )

    item_rows.sort(key=lambda x: x["total_waste_units"], reverse=True)
    return {
        "total_waste_units": int(round(total_waste)),
        "avg_daily_waste_units": round(total_waste / unique_days, 1),
        "overall_waste_rate_pct": round((total_waste / total_prepared * 100.0) if total_prepared > 0 else 0.0, 2),
        "estimated_total_waste_cost": round(total_waste_cost, 2),
        "high_waste_items": [r for r in item_rows if r["overprep_risk"] == "High"][:5],
        "items": item_rows,
    }


def compute_ingredient_requirements_and_alerts(
    forecasts: list[dict[str, Any]],
    recipes: list[dict[str, Any]] | None = None,
    ingredient_stock: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Calculate ingredient requirements from forecasted prep quantities and emit smart inventory alerts."""
    if not forecasts or not recipes:
        return {
            "requirements": [],
            "alerts": [],
            "critical_shortage_count": 0,
            "reorder_soon_count": 0,
            "has_recipe_data": bool(recipes),
            "has_stock_data": bool(ingredient_stock),
        }

    # Aggregate forecast quantities by item_name
    item_qty_map: dict[str, float] = {}
    for f in forecasts:
        name = str(f["item_name"]).strip()
        qty = float(f.get("recommended_quantity", f.get("predicted_quantity", 0)) or 0)
        item_qty_map[name] = item_qty_map.get(name, 0.0) + qty

    stock_map: dict[str, dict[str, Any]] = {}
    if ingredient_stock:
        for s in ingredient_stock:
            stock_map[str(s["ingredient_name"]).strip().lower()] = s

    req_map: dict[str, dict[str, Any]] = {}
    for r in recipes:
        item_name = str(r["item_name"]).strip()
        if item_name not in item_qty_map:
            continue
        ing_name = str(r["ingredient_name"]).strip()
        qty_per = float(r.get("quantity_per_serving", r.get("qty_per_unit", 0)) or 0)
        unit = str(r.get("unit", "unit")).strip()
        needed = item_qty_map[item_name] * qty_per
        key = ing_name.lower()
        if key not in req_map:
            req_map[key] = {
                "ingredient_name": ing_name,
                "unit": unit,
                "required_qty": 0.0,
                "used_by_items": [],
            }
        req_map[key]["required_qty"] += needed
        req_map[key]["used_by_items"].append({"item_name": item_name, "portions": int(round(item_qty_map[item_name])), "qty": round(needed, 2)})

    requirements: list[dict[str, Any]] = []
    alerts: list[dict[str, Any]] = []
    for key, req in req_map.items():
        needed = round(req["required_qty"], 2)
        st = stock_map.get(key)
        current_stock = float(st["current_stock"]) if st and st.get("current_stock") is not None else None
        reorder_level = float(st.get("reorder_level", 0) or 0) if st else 0.0
        shelf_life = int(st.get("shelf_life_days", 99) or 99) if st else 99
        remaining = round(current_stock - needed, 2) if current_stock is not None else None

        status = "UNKNOWN_STOCK"
        severity = "info"
        message = f"Need {needed} {req['unit']} (no stock record)"
        if current_stock is not None:
            if current_stock < needed:
                status = "CRITICAL_SHORTAGE"
                severity = "critical"
                deficit = round(needed - current_stock, 2)
                message = f"Short by {deficit} {req['unit']} (have {current_stock}, need {needed})"
            elif (current_stock - needed) <= reorder_level:
                status = "REORDER_SOON"
                severity = "warning"
                message = f"Post-prep balance {remaining} {req['unit']} hits reorder threshold ({reorder_level})"
            elif shelf_life <= 2 and current_stock > needed * 2.0:
                status = "OVERSTOCK_EXPIRY_RISK"
                severity = "warning"
                message = f"Perishable stock ({current_stock} {req['unit']}, {shelf_life}d shelf life) exceeds 2x daily need"
            else:
                status = "OK"
                severity = "ok"
                message = f"Sufficient stock ({remaining} {req['unit']} remaining after prep)"

        entry = {
            "ingredient_name": req["ingredient_name"],
            "unit": req["unit"],
            "required_qty": needed,
            "current_stock": current_stock,
            "remaining_after_prep": remaining,
            "reorder_level": reorder_level if st else None,
            "status": status,
            "severity": severity,
            "message": message,
            "used_by_items": req["used_by_items"],
        }
        requirements.append(entry)
        if status in ("CRITICAL_SHORTAGE", "REORDER_SOON", "OVERSTOCK_EXPIRY_RISK"):
            alerts.append(entry)

    severity_rank = {"CRITICAL_SHORTAGE": 0, "REORDER_SOON": 1, "OVERSTOCK_EXPIRY_RISK": 2, "UNKNOWN_STOCK": 3, "OK": 4}
    requirements.sort(key=lambda x: (severity_rank.get(x["status"], 9), -x["required_qty"]))
    alerts.sort(key=lambda x: severity_rank.get(x["status"], 9))

    return {
        "requirements": requirements,
        "alerts": alerts,
        "critical_shortage_count": sum(1 for a in alerts if a["status"] == "CRITICAL_SHORTAGE"),
        "reorder_soon_count": sum(1 for a in alerts if a["status"] == "REORDER_SOON"),
        "has_recipe_data": True,
        "has_stock_data": bool(ingredient_stock),
    }


def compute_menu_substitutions(
    records: list[dict[str, Any]],
    forecasts: list[dict[str, Any]] | None = None,
    menu_items: list[dict[str, Any]] | None = None,
    ingredient_stock: list[dict[str, Any]] | None = None,
    recipes: list[dict[str, Any]] | None = None,
    branch_id: str | int | None = None,
) -> list[dict[str, Any]]:
    """Suggest data-driven menu substitutes for high-stockout or ingredient-constrained items."""
    df = prepare_sales_dataframe(records, branch_id=branch_id)
    if df.empty:
        return []

    stockout_info = predict_stockouts(records, forecasts=forecasts, menu_items=menu_items, branch_id=branch_id)
    inv_info = compute_ingredient_requirements_and_alerts(forecasts or [], recipes=recipes, ingredient_stock=ingredient_stock)
    shortage_items: set[str] = set()
    for alert in inv_info.get("alerts", []):
        if alert["status"] == "CRITICAL_SHORTAGE":
            for used in alert.get("used_by_items", []):
                shortage_items.add(used["item_name"])

    cat_map: dict[str, str] = {}
    if menu_items:
        for m in menu_items:
            cat_map[str(m["item_name"]).strip()] = str(m.get("category", "") or "")

    at_risk = [
        i for i in stockout_info["items"]
        if i["risk_level"] in ("High", "Medium") or i["item_name"] in shortage_items
    ]
    if not at_risk:
        at_risk = stockout_info["items"][:3]

    low_risk_pool = {
        (i["item_name"], i["timeline"]): i
        for i in stockout_info["items"]
        if i["item_name"] not in shortage_items and i["risk_level"] != "High"
    }

    suggestions: list[dict[str, Any]] = []
    for target in at_risk[:8]:
        tl = target["timeline"]
        t_name = target["item_name"]
        t_cat = cat_map.get(t_name, "")

        # Find candidates in the same meal period
        candidates = [
            c for (_, c_tl), c in low_risk_pool.items()
            if c_tl == tl and c["item_name"] != t_name
        ]
        if not candidates:
            continue

        # Score candidates by same category + empirical sales lift on days target stocked out
        t_so_dates = set(
            df[(df["item_name"] == t_name) & (df["timeline"] == tl) & (df["stockout_flag"] == 1)]["date"]
        )
        scored: list[tuple[float, dict[str, Any], float]] = []
        for cand in candidates:
            c_name = cand["item_name"]
            c_df = df[(df["item_name"] == c_name) & (df["timeline"] == tl)]
            normal_avg = float(c_df["actual_quantity"].mean()) if not c_df.empty else 0.0
            so_day_avg = float(c_df[c_df["date"].isin(t_so_dates)]["actual_quantity"].mean()) if t_so_dates and not c_df[c_df["date"].isin(t_so_dates)].empty else normal_avg
            lift_pct = ((so_day_avg - normal_avg) / normal_avg * 100.0) if normal_avg > 0 else 0.0
            same_cat_bonus = 15.0 if (t_cat and cat_map.get(c_name, "") == t_cat) else 0.0
            score = same_cat_bonus + lift_pct + (1.0 - cand["risk_score"]) * 10.0
            scored.append((score, cand, round(lift_pct, 1)))

        scored.sort(key=lambda x: x[0], reverse=True)
        best_score, best_cand, obs_lift = scored[0]
        trigger_reason = (
            "Ingredient shortage" if t_name in shortage_items else f"{target['risk_level']} stockout risk ({target['historical_stockout_rate_pct']}%)"
        )
        suggestions.append(
            {
                "primary_item": t_name,
                "timeline": tl,
                "trigger_reason": trigger_reason,
                "substitute_item": best_cand["item_name"],
                "substitute_risk_level": best_cand["risk_level"],
                "observed_substitution_lift_pct": obs_lift,
                "recommendation": f"Promote {best_cand['item_name']} during {tl} if {t_name} runs low",
            }
        )

    return suggestions


def dynamic_prep_decision_engine(
    forecasts: list[dict[str, Any]],
    records: list[dict[str, Any]] | None = None,
    menu_items: list[dict[str, Any]] | None = None,
    ingredient_stock: list[dict[str, Any]] | None = None,
    recipes: list[dict[str, Any]] | None = None,
    timelines: list[dict[str, Any]] | None = None,
    branch_id: str | int | None = None,
) -> dict[str, Any]:
    """Separate Predicted Demand from Kitchen Prep Decisions using capacity, ingredient ceilings, waste, and stockout risk."""
    if not forecasts:
        return {"decisions": [], "total_predicted_demand": 0, "total_recommended_prep": 0, "status": "pending_approval"}

    cap_map: dict[str, int] = {}
    if menu_items:
        for m in menu_items:
            if m.get("prep_capacity") is not None:
                cap_map[str(m["item_name"]).strip()] = int(m["prep_capacity"])

    tl_cap_map: dict[str, int] = {}
    if timelines:
        for tl in timelines:
            if tl.get("prep_capacity") is not None:
                tl_cap_map[str(tl["name"]).strip()] = int(tl["prep_capacity"])

    # Compute max servings possible from ingredient_stock + recipes
    ing_stock_map: dict[str, float] = {}
    if ingredient_stock:
        for s in ingredient_stock:
            ing_stock_map[str(s["ingredient_name"]).strip().lower()] = float(s.get("current_stock", 0) or 0)

    item_ing_ceiling: dict[str, int] = {}
    if recipes and ing_stock_map:
        by_item: dict[str, list[dict[str, Any]]] = {}
        for r in recipes:
            by_item.setdefault(str(r["item_name"]).strip(), []).append(r)
        for item_name, r_list in by_item.items():
            max_servings = []
            for r in r_list:
                qty_per = float(r.get("quantity_per_serving", r.get("qty_per_unit", 0)) or 0)
                if qty_per > 0:
                    avail = ing_stock_map.get(str(r["ingredient_name"]).strip().lower(), 0.0)
                    max_servings.append(int(avail // qty_per))
            if max_servings:
                item_ing_ceiling[item_name] = min(max_servings)

    # Historical waste & stockout rates per item
    waste_rate_map: dict[tuple[str, str], float] = {}
    so_rate_map: dict[tuple[str, str], float] = {}
    if records:
        df = prepare_sales_dataframe(records, branch_id=branch_id)
        if not df.empty:
            for (i_name, tl), grp in df.groupby(["item_name", "timeline"]):
                p_sum = float(grp["prepared_quantity"].sum())
                w_sum = float(grp["leftover_quantity"].sum())
                waste_rate_map[(i_name, tl)] = (w_sum / p_sum * 100.0) if p_sum > 0 else 0.0
                so_rate_map[(i_name, tl)] = float(grp["stockout_flag"].mean() * 100.0)

    decisions: list[dict[str, Any]] = []
    for f in forecasts:
        item_name = str(f["item_name"]).strip()
        tl = str(f["timeline"]).strip()
        central_demand = int(f.get("predicted_quantity", 0))
        lower_demand = int(f.get("lower_quantity", central_demand))
        upper_demand = int(f.get("upper_quantity", central_demand))
        base_rec = int(f.get("recommended_quantity", central_demand))

        waste_rate = waste_rate_map.get((item_name, tl), 0.0)
        so_rate = so_rate_map.get((item_name, tl), float(f.get("historical_stockout_rate_pct", 0.0)))

        reason_codes: list[str] = []
        prep_qty = base_rec
        strategy = "Standard Buffer"

        if so_rate >= 25.0 and waste_rate < 10.0:
            prep_qty = max(base_rec, int(round(0.5 * central_demand + 0.5 * upper_demand)))
            strategy = "Stockout Shield"
            reason_codes.append(f"High stockout history ({so_rate:.0f}%) -> shifted toward upper bound")
        elif waste_rate >= 15.0:
            prep_qty = max(lower_demand, int(round(central_demand * 0.95)))
            strategy = "Waste Control"
            reason_codes.append(f"High waste history ({waste_rate:.0f}%) -> trimmed safety buffer")
        else:
            reason_codes.append("Balanced demand + safety buffer")

        capacity_capped = False
        if item_name in cap_map and prep_qty > cap_map[item_name]:
            prep_qty = cap_map[item_name]
            capacity_capped = True
            reason_codes.append(f"Capped by item prep capacity ({cap_map[item_name]})")

        ingredient_capped = False
        if item_name in item_ing_ceiling and prep_qty > item_ing_ceiling[item_name]:
            prep_qty = max(0, item_ing_ceiling[item_name])
            ingredient_capped = True
            reason_codes.append(f"Capped by available ingredient stock ({item_ing_ceiling[item_name]})")

        decisions.append(
            {
                "item_name": item_name,
                "timeline": tl,
                "predicted_demand_lower": lower_demand,
                "predicted_demand_central": central_demand,
                "predicted_demand_upper": upper_demand,
                "recommended_prep_qty": prep_qty,
                "demand_vs_prep_gap": prep_qty - central_demand,
                "prep_strategy": strategy,
                "capacity_capped": capacity_capped,
                "ingredient_capped": ingredient_capped,
                "reason_codes": reason_codes,
                "status": "pending_approval",
            }
        )

    return {
        "decisions": decisions,
        "total_predicted_demand": sum(d["predicted_demand_central"] for d in decisions),
        "total_recommended_prep": sum(d["recommended_prep_qty"] for d in decisions),
        "capacity_constrained_count": sum(1 for d in decisions if d["capacity_capped"]),
        "ingredient_constrained_count": sum(1 for d in decisions if d["ingredient_capped"]),
        "status": "pending_approval",
    }


def analyze_combo_demand(
    records: list[dict[str, Any]],
    branch_id: str | int | None = None,
    min_corr: float = 0.25,
) -> list[dict[str, Any]]:
    """Discover high-correlation item pairs within the same meal period for combo bundling."""
    df = prepare_sales_dataframe(records, branch_id=branch_id)
    if df.empty:
        return []

    combos: list[dict[str, Any]] = []
    for tl, grp in df.groupby("timeline"):
        pivot = grp.pivot_table(index="date", columns="item_name", values="actual_quantity", aggfunc="sum").fillna(0.0)
        items = list(pivot.columns)
        if len(items) < 2 or len(pivot) < 7:
            continue

        corr_mat = pivot.corr()
        for i in range(len(items)):
            for j in range(i + 1, len(items)):
                a, b = items[i], items[j]
                c_val = float(corr_mat.loc[a, b])
                if not np.isfinite(c_val):
                    continue
                both_active = ((pivot[a] > 0) & (pivot[b] > 0)).mean() * 100.0
                if c_val >= min_corr or both_active >= 85.0:
                    avg_a = float(pivot[a].mean())
                    avg_b = float(pivot[b].mean())
                    combos.append(
                        {
                            "timeline": tl,
                            "item_a": a,
                            "item_b": b,
                            "demand_correlation": round(c_val, 3),
                            "co_occurrence_pct": round(float(both_active), 1),
                            "avg_combined_units": round(avg_a + avg_b, 1),
                            "combo_suggestion": f"Bundle {a} + {b} during {tl}",
                        }
                    )

    combos.sort(key=lambda x: (x["demand_correlation"], x["avg_combined_units"]), reverse=True)
    return combos[:12]


def analyze_multi_branch_intelligence(
    records: list[dict[str, Any]],
    branches: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Compare performance, stockout rates, wastage, and top items across branches."""
    df = prepare_sales_dataframe(records)
    if df.empty:
        return {"branch_count": 0, "branches": [], "insights": []}

    branch_name_map: dict[str, str] = {}
    if branches:
        for b in branches:
            branch_name_map[str(b["id"])] = str(b.get("name", f"Branch {b['id']}"))

    branch_rows: list[dict[str, Any]] = []
    for b_id, grp in df.groupby("branch_id"):
        b_key = str(b_id)
        b_name = branch_name_map.get(b_key, str(grp["branch_name"].iloc[0]) if "branch_name" in grp.columns else f"Branch {b_key}")
        days = max(1, int(grp["date"].nunique()))
        total_sold = float(grp["actual_quantity"].sum())
        total_prep = float(grp["prepared_quantity"].sum())
        total_waste = float(grp["leftover_quantity"].sum())
        so_rate = float(grp["stockout_flag"].mean() * 100.0)
        waste_rate = (total_waste / total_prep * 100.0) if total_prep > 0 else 0.0
        top_item_series = grp.groupby("item_name")["actual_quantity"].sum()
        top_item = str(top_item_series.idxmax()) if not top_item_series.empty else None

        branch_rows.append(
            {
                "branch_id": b_id,
                "branch_name": b_name,
                "days_observed": days,
                "total_units_sold": int(round(total_sold)),
                "avg_daily_units": round(total_sold / days, 1),
                "stockout_rate_pct": round(so_rate, 1),
                "waste_rate_pct": round(waste_rate, 1),
                "top_selling_item": top_item,
            }
        )

    branch_rows.sort(key=lambda x: x["avg_daily_units"], reverse=True)
    insights: list[str] = []
    if len(branch_rows) == 1:
        b = branch_rows[0]
        insights.append(
            f"Single active branch ({b['branch_name']}): {b['avg_daily_units']} avg daily units, "
            f"{b['stockout_rate_pct']}% stockout rate, {b['waste_rate_pct']}% waste rate."
        )
    elif len(branch_rows) > 1:
        best_so = min(branch_rows, key=lambda x: x["stockout_rate_pct"])
        worst_so = max(branch_rows, key=lambda x: x["stockout_rate_pct"])
        if worst_so["stockout_rate_pct"] - best_so["stockout_rate_pct"] >= 5.0:
            insights.append(
                f"{worst_so['branch_name']} has {worst_so['stockout_rate_pct']}% stockout rate vs "
                f"{best_so['stockout_rate_pct']}% at {best_so['branch_name']} — replicate buffer strategy."
            )

    return {
        "branch_count": len(branch_rows),
        "branches": branch_rows,
        "insights": insights,
    }
