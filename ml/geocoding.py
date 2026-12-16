"""City geocoding via Open-Meteo Geocoding API (no API key required)."""

from __future__ import annotations

import json
import urllib.parse
import urllib.request
from typing import Any

_GEO_CACHE: dict[str, dict[str, Any]] = {}

DEFAULT_LOCATION = {
    "city": "Mumbai",
    "country": "India",
    "country_code": "IN",
    "latitude": 19.0760,
    "longitude": 72.8777,
    "source": "default",
}


def geocode_city(city_name: str | None) -> dict[str, Any]:
    """Resolve a city name to latitude/longitude using Open-Meteo Geocoding API."""
    if not city_name or not city_name.strip():
        return dict(DEFAULT_LOCATION)

    key = city_name.strip().lower()
    if key in _GEO_CACHE:
        return dict(_GEO_CACHE[key])

    encoded = urllib.parse.quote(city_name.strip())
    url = f"https://geocoding-api.open-meteo.com/v1/search?name={encoded}&count=1&language=en&format=json"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "MealMindAI/1.0"})
        with urllib.request.urlopen(req, timeout=4) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        results = payload.get("results") or []
        if results:
            top = results[0]
            resolved = {
                "city": top.get("name", city_name.strip()),
                "country": top.get("country", ""),
                "country_code": top.get("country_code", ""),
                "latitude": float(top["latitude"]),
                "longitude": float(top["longitude"]),
                "source": "open-meteo-geocoding",
            }
            _GEO_CACHE[key] = resolved
            return dict(resolved)
    except Exception:
        pass

    fallback = dict(DEFAULT_LOCATION)
    fallback["city"] = city_name.strip()
    fallback["source"] = "fallback"
    _GEO_CACHE[key] = fallback
    return dict(fallback)
