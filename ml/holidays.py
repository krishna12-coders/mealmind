"""Public holiday detection using Nager.Date API with India calendar fallback."""

from __future__ import annotations

import json
import urllib.request
from datetime import date
from typing import Any

_HOLIDAY_CACHE: dict[tuple[int, str], dict[str, str]] = {}

# Built-in India major public holidays fallback (Nager.Date returns 204 for IN)
INDIA_HOLIDAYS: dict[str, str] = {
    "2026-01-26": "Republic Day",
    "2026-03-04": "Holi",
    "2026-03-21": "Id-ul-Fitr",
    "2026-04-03": "Good Friday",
    "2026-05-01": "Maharashtra / Labour Day",
    "2026-08-15": "Independence Day",
    "2026-10-02": "Gandhi Jayanti",
    "2026-10-20": "Dussehra",
    "2026-11-08": "Diwali",
    "2026-11-24": "Guru Nanak Jayanti",
    "2026-12-25": "Christmas Day",
}


def check_public_holiday(target_date: str, country_code: str = "IN") -> dict[str, Any]:
    """Check if target_date is a public holiday via Nager.Date or local fallback."""
    code = (country_code or "IN").strip().upper()
    year = date.fromisoformat(target_date).year
    cache_key = (year, code)

    if cache_key not in _HOLIDAY_CACHE:
        fetched = _fetch_nager_holidays(year, code)
        if fetched is not None:
            _HOLIDAY_CACHE[cache_key] = fetched

    if cache_key in _HOLIDAY_CACHE:
        holidays_map = _HOLIDAY_CACHE[cache_key]
        name = holidays_map.get(target_date)
        return {
            "date": target_date,
            "country_code": code,
            "is_holiday": name is not None,
            "holiday_name": name,
            "source": "nager.date",
        }

    # Fallback for countries not populated in Nager.Date (e.g., IN) or offline mode
    if code == "IN":
        name = INDIA_HOLIDAYS.get(target_date)
        return {
            "date": target_date,
            "country_code": code,
            "is_holiday": name is not None,
            "holiday_name": name,
            "source": "india-calendar-fallback",
        }

    return {
        "date": target_date,
        "country_code": code,
        "is_holiday": False,
        "holiday_name": None,
        "source": "fallback",
    }


def _fetch_nager_holidays(year: int, country_code: str) -> dict[str, str] | None:
    url = f"https://date.nager.at/api/v3/PublicHolidays/{year}/{country_code}"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "MealMindAI/1.0"})
        with urllib.request.urlopen(req, timeout=4) as resp:
            if resp.status == 204:
                return None
            raw = resp.read().decode("utf-8").strip()
            if not raw:
                return None
            items = json.loads(raw)
        return {item["date"]: item.get("localName") or item.get("name") for item in items}
    except Exception:
        return None
