"""Location search and coordinate resolution via Nominatim / Open-Meteo."""

import hashlib
import logging
from typing import Any

import requests
from django.conf import settings
from django.core.cache import cache

logger = logging.getLogger(__name__)

NOMINATIM_SEARCH_URL = "https://nominatim.openstreetmap.org/search"
OPEN_METEO_GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search"

# Built-in US freight hub fallback catalog used only when demo_mode=True
FALLBACK_FREIGHT_HUBS = [
    {"name": "Chicago, Illinois, USA", "lat": 41.8781, "lon": -87.6298},
    {"name": "Dallas, Texas, USA", "lat": 32.7767, "lon": -96.7970},
    {"name": "Denver, Colorado, USA", "lat": 39.7392, "lon": -104.9903},
    {"name": "Atlanta, Georgia, USA", "lat": 33.7490, "lon": -84.3880},
    {"name": "Los Angeles, California, USA", "lat": 34.0522, "lon": -118.2437},
    {"name": "Seattle, Washington, USA", "lat": 47.6062, "lon": -122.3321},
    {"name": "Phoenix, Arizona, USA", "lat": 33.4484, "lon": -112.0740},
    {"name": "Kansas City, Missouri, USA", "lat": 39.0997, "lon": -94.5786},
    {"name": "Indianapolis, Indiana, USA", "lat": 39.7684, "lon": -86.1581},
    {"name": "Columbus, Ohio, USA", "lat": 39.9612, "lon": -82.9988},
    {"name": "Salt Lake City, Utah, USA", "lat": 40.7608, "lon": -111.8910},
    {"name": "Minneapolis, Minnesota, USA", "lat": 44.9778, "lon": -93.2650},
    {"name": "Omaha, Nebraska, USA", "lat": 41.2565, "lon": -95.9345},
    {"name": "Memphis, Tennessee, USA", "lat": 35.1495, "lon": -90.0490},
    {"name": "Nashville, Tennessee, USA", "lat": 36.1627, "lon": -86.7816},
    {"name": "Charlotte, North Carolina, USA", "lat": 35.2271, "lon": -80.8431},
    {"name": "Pittsburgh, Pennsylvania, USA", "lat": 40.4406, "lon": -79.9959},
    {"name": "Detroit, Michigan, USA", "lat": 42.3314, "lon": -83.0458},
    {"name": "St. Louis, Missouri, USA", "lat": 38.6270, "lon": -90.1994},
    {"name": "Cheyenne, Wyoming, USA", "lat": 41.1400, "lon": -104.8202},
    {"name": "Des Moines, Iowa, USA", "lat": 41.5868, "lon": -93.6250},
    {"name": "Albuquerque, New Mexico, USA", "lat": 35.0844, "lon": -106.6504},
    {"name": "Houston, Texas, USA", "lat": 29.7604, "lon": -95.3698},
    {"name": "New York, New York, USA", "lat": 40.7128, "lon": -74.0060},
    {"name": "Miami, Florida, USA", "lat": 25.7617, "lon": -80.1918},
    {"name": "Portland, Oregon, USA", "lat": 45.5152, "lon": -122.6784},
    {"name": "Boise, Idaho, USA", "lat": 43.6150, "lon": -116.2023},
    {"name": "Fargo, North Dakota, USA", "lat": 46.8772, "lon": -96.7898},
    {"name": "Oklahoma City, Oklahoma, USA", "lat": 35.4676, "lon": -97.5164},
    {"name": "Louisville, Kentucky, USA", "lat": 38.2527, "lon": -85.7585},
]


def _search_demo_hubs(query: str) -> list[dict[str, Any]]:
    q = query.strip().lower()
    if not q:
        return FALLBACK_FREIGHT_HUBS[:8]
    return [h for h in FALLBACK_FREIGHT_HUBS if q in h["name"].lower()][:6]


def search_locations(query: str, demo_mode: bool = False) -> dict[str, Any]:
    """Search geographic locations by text query."""
    cleaned = query.strip()
    if len(cleaned) < 2:
        return {"results": [], "data_source": "none", "is_mock_data": False}

    if demo_mode or getattr(settings, "FORCE_DEMO_MODE", False):
        return {
            "results": _search_demo_hubs(cleaned),
            "data_source": "demo-catalog",
            "is_mock_data": True,
        }

    digest = hashlib.md5(cleaned.lower().encode("utf-8")).hexdigest()
    cache_key = f"geo_{digest}"
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    timeout = min(10, getattr(settings, "EXTERNAL_API_TIMEOUT", 15))
    results: list[dict[str, Any]] = []

    # Try Open-Meteo Geocoding first (fast, reliable, no strict rate limits)
    try:
        resp = requests.get(
            OPEN_METEO_GEOCODE_URL,
            params={"name": cleaned, "count": 6, "language": "en", "format": "json"},
            timeout=timeout,
        )
        resp.raise_for_status()
        payload = resp.json()
        for item in payload.get("results") or []:
            parts = [
                p
                for p in (
                    item.get("name"),
                    item.get("admin1"),
                    item.get("country"),
                )
                if p
            ]
            results.append(
                {
                    "name": ", ".join(parts),
                    "lat": float(item["latitude"]),
                    "lon": float(item["longitude"]),
                }
            )
    except requests.RequestException as exc:
        logger.warning("Open-Meteo geocoding failed for '%s': %s", cleaned, exc)

    # Fallback to Nominatim if Open-Meteo returned no results (e.g. street addresses or 'City, ST')
    if not results:
        try:
            resp = requests.get(
                NOMINATIM_SEARCH_URL,
                params={"q": cleaned, "format": "jsonv2", "limit": 6},
                headers={"User-Agent": "SpotterWeatherTruckRouter/1.0"},
                timeout=timeout,
            )
            resp.raise_for_status()
            for item in resp.json():
                results.append(
                    {
                        "name": item.get("display_name", cleaned),
                        "lat": float(item["lat"]),
                        "lon": float(item["lon"]),
                    }
                )
        except requests.RequestException as exc:
            logger.warning("Nominatim geocoding failed for '%s': %s", cleaned, exc)

    response = {
        "results": results,
        "data_source": "geocoding-live",
        "is_mock_data": False,
    }
    if results:
        cache.set(cache_key, response, timeout=3600)
    return response


def resolve_location(
    name: str,
    lat: float | None = None,
    lon: float | None = None,
    demo_mode: bool = False,
) -> dict[str, Any]:
    """Validate explicit coordinates or geocode a location string."""
    if lat is not None and lon is not None:
        return {"name": name.strip() or f"{lat:.4f}, {lon:.4f}", "lat": float(lat), "lon": float(lon)}

    lookup = search_locations(name, demo_mode=demo_mode)
    matches = lookup.get("results") or []
    if not matches:
        raise ValueError(
            f"Could not find geographic coordinates for '{name}'. "
            "Please select a location from the search suggestions."
        )
    top = matches[0]
    return {"name": top["name"], "lat": float(top["lat"]), "lon": float(top["lon"])}
