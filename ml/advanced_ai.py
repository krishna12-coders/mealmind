"""Advanced AI modules: robust anomaly detection and data-driven menu & pricing optimization."""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd

from ml.forecaster import prepare_sales_dataframe


def detect_anomalies(
    records: list[dict[str, Any]],
    branch_id: str | int | None = None,
    z_threshold: float = 2.2,
    limit: int = 30,
) -> dict[str, Any]:
    """Detect demand spikes, demand drops, waste spikes, and consecutive stockout clusters."""
    df = prepare_sales_dataframe(records, branch_id=branch_id)
    if df.empty:
        return {"anomaly_count": 0, "anomalies": [], "stockout_clusters": []}

    anomalies: list[dict[str, Any]] = []
    stockout_clusters: list[dict[str, Any]] = []

    for (item_name, timeline), grp in df.groupby(["item_name", "timeline"]):
        g = grp.sort_values("date").reset_index(drop=True)
        if len(g) < 7:
            continue

        qty = g["actual_quantity"].to_numpy(dtype=float)
        med = float(np.median(qty))
        mad = float(np.median(np.abs(qty - med)))
        scale = 1.4826 * mad if mad > 1e-6 else float(np.std(qty))
        if scale < 1.0:
            scale = max(1.0, med * 0.15)

        waste = g["leftover_quantity"].to_numpy(dtype=float)
        w_med = float(np.median(waste))
        w_std = max(1.0, float(np.std(waste)))

        for idx, row in g.iterrows():
            q_val = float(row["actual_quantity"])
            z_q = (q_val - med) / scale
            w_val = float(row["leftover_quantity"])
            z_w = (w_val - w_med) / w_std

            drivers: list[str] = []
            if int(row["is_holiday"]) == 1:
                drivers.append("Public Holiday")
            if float(row["precipitation"]) >= 3.0:
                drivers.append(f"Rain ({row['precipitation']:.1f}mm)")
            if float(row["temperature"]) >= 32.0:
                drivers.append(f"High Temp ({row['temperature']:.1f}°C)")
            if int(row["is_weekend"]) == 1:
                drivers.append("Weekend")
            context = ", ".join(drivers) if drivers else "Unexplained / Operational"

            if abs(z_q) >= z_threshold:
                a_type = "demand_spike" if z_q > 0 else "demand_drop"
                pct_vs_med = round(((q_val - med) / med) * 100.0, 1) if med > 0 else 0.0
                anomalies.append(
                    {
                        "date": row["date"].strftime("%Y-%m-%d"),
                        "item_name": item_name,
                        "timeline": timeline,
                        "anomaly_type": a_type,
                        "severity": "High" if abs(z_q) >= 3.0 else "Medium",
                        "observed_qty": int(round(q_val)),
                        "expected_median_qty": round(med, 1),
                        "deviation_pct": pct_vs_med,
                        "z_score": round(z_q, 2),
                        "likely_context": context,
                    }
                )
            elif z_w >= z_threshold + 0.3 and w_val >= 5.0:
                anomalies.append(
                    {
                        "date": row["date"].strftime("%Y-%m-%d"),
                        "item_name": item_name,
                        "timeline": timeline,
                        "anomaly_type": "waste_spike",
                        "severity": "Medium",
                        "observed_qty": int(round(w_val)),
                        "expected_median_qty": round(w_med, 1),
                        "deviation_pct": round(((w_val - w_med) / max(1.0, w_med)) * 100.0, 1),
                        "z_score": round(z_w, 2),
                        "likely_context": f"Over-prep surplus ({context})",
                    }
                )

        # Check recent 7 days for consecutive stockout clusters (>= 3 days)
        recent_so = g.tail(7)["stockout_flag"].to_numpy(dtype=int)
        if int(recent_so.sum()) >= 3:
            stockout_clusters.append(
                {
                    "item_name": item_name,
                    "timeline": timeline,
                    "recent_7d_stockouts": int(recent_so.sum()),
                    "recommendation": f"Chronic under-prep on {item_name} ({timeline}): {int(recent_so.sum())}/7 recent days stocked out.",
                }
            )

    anomalies.sort(key=lambda x: (x["date"], abs(x["z_score"])), reverse=True)
    return {
        "anomaly_count": len(anomalies),
        "anomalies": anomalies[:limit],
        "stockout_clusters": stockout_clusters,
    }


def optimize_menu_and_pricing(
    records: list[dict[str, Any]],
    menu_items: list[dict[str, Any]] | None = None,
    branch_id: str | int | None = None,
) -> dict[str, Any]:
    """Classify menu items (Star/Plowhorse/Puzzle/Dog) and suggest data-driven pricing & menu actions."""
    df = prepare_sales_dataframe(records, branch_id=branch_id)
    if df.empty:
        return {"items": [], "summary": {"Star": 0, "Plowhorse": 0, "Puzzle": 0, "Dog": 0}}

    menu_map: dict[str, dict[str, Any]] = {}
    if menu_items:
        for m in menu_items:
            menu_map[str(m["item_name"]).strip()] = m

    rows: list[dict[str, Any]] = []
    for (item_name, timeline), grp in df.groupby(["item_name", "timeline"]):
        g = grp.sort_values("date")
        avg_qty = float(g["actual_quantity"].mean())
        total_qty = float(g["actual_quantity"].sum())
        prep_sum = float(g["prepared_quantity"].sum())
        waste_sum = float(g["leftover_quantity"].sum())
        waste_rate = (waste_sum / prep_sum * 100.0) if prep_sum > 0 else 0.0
        so_rate = float(g["stockout_flag"].mean() * 100.0)

        # Recent 14d vs prior 14d trend
        recent_14 = float(g["actual_quantity"].tail(14).mean())
        prior_14 = float(g["actual_quantity"].iloc[-28:-14].mean()) if len(g) >= 28 else avg_qty
        trend_pct = ((recent_14 - prior_14) / prior_14 * 100.0) if prior_14 > 0 else 0.0

        m_info = menu_map.get(item_name, {})
        price = float(m_info.get("price", 0) or 0)
        cost_price = float(m_info.get("cost_price", 0) or 0)
        has_pricing = price > 0
        unit_margin = (price - cost_price) if (price > 0 and cost_price >= 0) else 0.0
        margin_pct = ((unit_margin / price) * 100.0) if price > 0 else None
        total_revenue = round(total_qty * price, 2) if price > 0 else None

        rows.append(
            {
                "item_name": item_name,
                "timeline": timeline,
                "category": m_info.get("category", "General"),
                "price": round(price, 2) if has_pricing else None,
                "cost_price": round(cost_price, 2) if has_pricing else None,
                "margin_pct": round(margin_pct, 1) if margin_pct is not None else None,
                "avg_daily_qty": round(avg_qty, 1),
                "total_qty": int(round(total_qty)),
                "total_revenue": total_revenue,
                "demand_trend_pct": round(trend_pct, 1),
                "waste_rate_pct": round(waste_rate, 1),
                "stockout_rate_pct": round(so_rate, 1),
                "_efficiency_score": unit_margin if has_pricing else (100.0 - waste_rate),
            }
        )

    if not rows:
        return {"items": [], "summary": {"Star": 0, "Plowhorse": 0, "Puzzle": 0, "Dog": 0}}

    pop_med = float(np.median([r["avg_daily_qty"] for r in rows]))
    eff_scores = [r["_efficiency_score"] for r in rows]
    # If pricing/efficiency scores are uniform (e.g. no prices set), fall back to (100 - waste_rate)
    if float(np.std(eff_scores)) < 1e-6:
        for r in rows:
            r["_efficiency_score"] = 100.0 - r["waste_rate_pct"]
        eff_scores = [r["_efficiency_score"] for r in rows]
    eff_med = float(np.median(eff_scores))

    summary_counts = {"Star": 0, "Plowhorse": 0, "Puzzle": 0, "Dog": 0}
    for r in rows:
        high_pop = r["avg_daily_qty"] >= pop_med
        high_eff = r["_efficiency_score"] >= eff_med

        if high_pop and high_eff:
            quadrant = "Star"
            if r["stockout_rate_pct"] >= 20.0:
                action = "Increase prep capacity; test +5% price uplift (high demand & stockouts)"
                suggested_price_change_pct = 5.0
            else:
                action = "Maintain flagship quality & feature in combos"
                suggested_price_change_pct = 0.0
        elif high_pop and not high_eff:
            quadrant = "Plowhorse"
            if r["waste_rate_pct"] >= 12.0:
                action = "Trim prep buffer to cut waste; test +4% price or portion optimization"
                suggested_price_change_pct = 4.0
            else:
                action = "Bundle with high-margin beverages/sides to lift ticket margin"
                suggested_price_change_pct = 2.0
        elif not high_pop and high_eff:
            quadrant = "Puzzle"
            action = "Boost visibility or pair in meal-period combos to grow volume"
            suggested_price_change_pct = 0.0
        else:
            quadrant = "Dog"
            if r["waste_rate_pct"] >= 15.0 or r["demand_trend_pct"] <= -10.0:
                action = "Consider rotating off menu or reducing batch size; optional -5% promo test"
                suggested_price_change_pct = -5.0
            else:
                action = "Monitor volume; prep strictly to baseline demand"
                suggested_price_change_pct = 0.0

        r["quadrant"] = quadrant
        r["recommended_action"] = action
        r["suggested_price_change_pct"] = suggested_price_change_pct
        if r["price"] is not None and suggested_price_change_pct != 0.0:
            r["suggested_price"] = round(r["price"] * (1.0 + suggested_price_change_pct / 100.0), 2)
        else:
            r["suggested_price"] = r["price"]
        del r["_efficiency_score"]
        summary_counts[quadrant] += 1

    rows.sort(key=lambda x: x["avg_daily_qty"], reverse=True)
    return {
        "items": rows,
        "summary": summary_counts,
        "popularity_median_qty": round(pop_med, 1),
    }
