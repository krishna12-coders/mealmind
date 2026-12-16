"""Generate a realistic 90-day sample canteen CSV with 4 daily timelines and weather."""

from __future__ import annotations

import csv
import math
import random
from datetime import date, timedelta
from pathlib import Path

ITEMS_BY_TIMELINE = {
    "Breakfast": [
        ("Poha", 48),
        ("Idli Sambar", 42),
        ("Masala Dosa", 36),
        ("Tea & Bun", 65),
    ],
    "Lunch": [
        ("Dal Rice Bowl", 70),
        ("Paneer Thali", 45),
        ("Chicken Curry Rice", 52),
        ("Roti Sabzi", 58),
    ],
    "Snack": [
        ("Samosa", 80),
        ("Vada Pav", 64),
        ("Veg Sandwich", 38),
        ("Cold Coffee", 44),
    ],
    "Dinner": [
        ("Dal Tadka & Roti", 54),
        ("Veg Biryani", 40),
        ("Chicken Biryani", 48),
        ("Khichdi", 30),
    ],
}


def generate_csv(output_path: Path, days: int = 365) -> int:
    rng = random.Random(42)
    end_date = date(2026, 12, 4)  # yesterday relative to hackathon day
    start_date = end_date - timedelta(days=days - 1)

    rows: list[dict] = []
    for d_idx in range(days):
        cur = start_date + timedelta(days=d_idx)
        dow = cur.weekday()
        is_weekend = 1 if dow >= 5 else 0
        is_holiday = 1 if (cur.month == 10 and cur.day == 2) or (cur.month == 11 and cur.day in (1, 14)) or (cur.month == 1 and cur.day == 26) or (cur.month == 8 and cur.day == 15) else 0

        # Realistic Indian climate by season (Winter, Summer, Monsoon, Post-monsoon)
        m = cur.month
        if m in (3, 4, 5):  # Summer
            base_temp = 33.5
            rain_prob = 0.05
            rain_range = (2.0, 8.0)
        elif m in (6, 7, 8, 9):  # Monsoon
            base_temp = 27.0
            rain_prob = 0.52
            rain_range = (6.0, 28.0)
        elif m in (10, 11):  # Post-monsoon
            base_temp = 27.5
            rain_prob = 0.14
            rain_range = (3.0, 14.0)
        else:  # Winter (Dec, Jan, Feb)
            base_temp = 22.0
            rain_prob = 0.04
            rain_range = (1.5, 6.0)

        temp = round(base_temp + 1.8 * math.sin(d_idx / 11.0) + rng.uniform(-1.5, 1.5), 1)
        is_rainy = rng.random() < rain_prob
        precip = round(rng.uniform(*rain_range), 1) if is_rainy else 0.0
        cloud = round(rng.uniform(65.0, 95.0), 0) if is_rainy else round(rng.uniform(10.0, 42.0), 0)

        for timeline, items in ITEMS_BY_TIMELINE.items():
            for item_name, base_qty in items:
                mult = 1.0
                if is_weekend:
                    mult *= 0.72
                if is_holiday:
                    mult *= 0.55

                # Seasonal demand patterns across India
                if m in (3, 4, 5):  # Summer
                    if item_name in ("Cold Coffee", "Idli Sambar", "Veg Sandwich"):
                        mult *= 1.32
                    elif item_name in ("Tea & Bun", "Khichdi"):
                        mult *= 0.82
                elif m in (6, 7, 8, 9):  # Monsoon
                    if item_name in ("Tea & Bun", "Samosa", "Vada Pav", "Khichdi"):
                        mult *= 1.28
                    elif item_name == "Cold Coffee":
                        mult *= 0.62
                elif m in (10, 11):  # Post-monsoon
                    if item_name in ("Paneer Thali", "Veg Biryani", "Chicken Biryani", "Masala Dosa"):
                        mult *= 1.18
                else:  # Winter
                    if item_name in ("Tea & Bun", "Paneer Thali", "Chicken Biryani", "Dal Tadka & Roti"):
                        mult *= 1.22
                    elif item_name == "Cold Coffee":
                        mult *= 0.74

                if is_rainy and item_name in ("Tea & Bun", "Samosa", "Vada Pav"):
                    mult *= 1.18
                elif is_rainy and item_name == "Cold Coffee":
                    mult *= 0.75

                actual = max(2, int(round(base_qty * mult + rng.gauss(0, base_qty * 0.09))))
                # Realistic kitchen prep: you cannot sell more than you prepared (prep >= actual)
                prep = actual + rng.randint(0, max(2, int(round(actual * 0.12))))

                rows.append(
                    {
                        "date": cur.isoformat(),
                        "timeline": timeline,
                        "item_name": item_name,
                        "actual_quantity": actual,
                        "prepared_quantity": prep,
                        "is_holiday": is_holiday,
                        "temperature": temp,
                        "precipitation": precip,
                        "cloud_cover": cloud,
                    }
                )

    output_path.parent.mkdir(parents=True, exist_ok=True)
    fieldnames = list(rows[0].keys())
    with output_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)
    return len(rows)


if __name__ == "__main__":
    out = Path(__file__).resolve().parent / "sample_canteen_sales.csv"
    count = generate_csv(out)
    print(f"Generated {count} rows -> {out}")
