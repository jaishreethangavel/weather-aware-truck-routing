"""Open-Meteo weather forecast client, caching, and explicit demo weather generator."""

import hashlib
import logging
import math
from datetime import datetime, timedelta, timezone as dt_timezone
from typing import Any

import requests
from django.conf import settings
from django.core.cache import cache

from .models import WeatherObservation

logger = logging.getLogger(__name__)

OPEN_METEO_FORECAST_URL = "https://api.open-meteo.com/v1/forecast"

WMO_WEATHER_CODES = {
    0: "Clear sky",
    1: "Mainly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Depositing rime fog",
    51: "Light drizzle",
    53: "Moderate drizzle",
    55: "Dense drizzle",
    56: "Freezing drizzle",
    57: "Dense freezing drizzle",
    61: "Slight rain",
    63: "Moderate rain",
    65: "Heavy rain",
    66: "Light freezing rain",
    67: "Heavy freezing rain",
    71: "Slight snowfall",
    73: "Moderate snowfall",
    75: "Heavy snowfall",
    77: "Snow grains",
    80: "Slight rain showers",
    81: "Moderate rain showers",
    82: "Violent rain showers",
    85: "Slight snow showers",
    86: "Heavy snow showers",
    95: "Thunderstorm",
    96: "Thunderstorm with slight hail",
    99: "Thunderstorm with heavy hail",
}


def decode_wmo_code(code: int | None) -> str:
    """Convert numeric WMO weather code to a human-readable condition."""
    if code is None:
        return "Unavailable"
    return WMO_WEATHER_CODES.get(int(code), f"Weather code {code}")


def coord_key(lat: float, lon: float) -> str:
    """Round coordinates to 2 decimals (~0.7 miles) for request deduplication."""
    return f"{round(float(lat), 2):.2f},{round(float(lon), 2):.2f}"


def _truncate_to_hour_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=dt_timezone.utc)
    else:
        dt = dt.astimezone(dt_timezone.utc)
    return dt.replace(minute=0, second=0, microsecond=0)


def _format_iso_hour(dt: datetime) -> str:
    return _truncate_to_hour_utc(dt).strftime("%Y-%m-%dT%H:00Z")


def _parse_open_meteo_hourly(payload: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """Transform Open-Meteo hourly arrays into a dict keyed by UTC hour ISO."""
    hourly = payload.get("hourly") or {}
    times = hourly.get("time") or []
    winds = hourly.get("wind_speed_10m") or []
    rains = hourly.get("rain") or []
    showers = hourly.get("showers") or []
    snows = hourly.get("snowfall") or []
    temps = hourly.get("temperature_2m") or []
    codes = hourly.get("weather_code") or []

    parsed: dict[str, dict[str, Any]] = {}
    for idx, t_str in enumerate(times):
        # Open-Meteo with timezone=UTC returns 'YYYY-MM-DDTHH:MM'
        hour_key = f"{t_str[:13]}:00Z"
        rain_val = rains[idx] if idx < len(rains) else None
        shower_val = showers[idx] if idx < len(showers) else None
        if rain_val is not None or shower_val is not None:
            total_rain = round(float(rain_val or 0.0) + float(shower_val or 0.0), 3)
        else:
            total_rain = None

        wind_val = winds[idx] if idx < len(winds) else None
        snow_val = snows[idx] if idx < len(snows) else None
        temp_val = temps[idx] if idx < len(temps) else None
        code_val = codes[idx] if idx < len(codes) else None

        parsed[hour_key] = {
            "time_iso": hour_key,
            "wind_speed_mph": round(float(wind_val), 1) if wind_val is not None else None,
            "rainfall_in_hr": total_rain,
            "snowfall_in_hr": round(float(snow_val), 2) if snow_val is not None else None,
            "temperature_f": round(float(temp_val), 1) if temp_val is not None else None,
            "weather_code": int(code_val) if code_val is not None else None,
            "weather_condition": decode_wmo_code(code_val),
        }
    return parsed


def _persist_observations(
    lat_r: float,
    lon_r: float,
    hourly_map: dict[str, dict[str, Any]],
    data_source: str,
) -> None:
    """Persist observations into SQLite without duplicating existing hour entries."""
    for hour_iso, vals in hourly_map.items():
        if vals.get("wind_speed_mph") is None:
            continue
        try:
            dt = datetime.strptime(hour_iso, "%Y-%m-%dT%H:%MZ").replace(
                tzinfo=dt_timezone.utc
            )
            WeatherObservation.objects.update_or_create(
                lat_rounded=lat_r,
                lon_rounded=lon_r,
                forecast_hour=dt,
                data_source=data_source,
                defaults={
                    "wind_speed_mph": vals.get("wind_speed_mph"),
                    "rainfall_in_hr": vals.get("rainfall_in_hr"),
                    "snowfall_in_hr": vals.get("snowfall_in_hr"),
                    "temperature_f": vals.get("temperature_f"),
                    "weather_code": vals.get("weather_code"),
                    "weather_condition": vals.get("weather_condition") or "Unknown",
                },
            )
        except Exception as exc:
            logger.debug("Skipping DB persistence for weather observation: %s", exc)


def _forecast_cache_key(coord: str, start_date_str: str, end_date_str: str) -> str:
    digest = hashlib.md5(f"{coord}:{start_date_str}:{end_date_str}".encode("utf-8")).hexdigest()
    return f"om_fc_{digest}"


def fetch_open_meteo_forecasts(
    coords: list[tuple[float, float]],
    start_dt: datetime,
    end_dt: datetime,
    persist_to_db: bool = True,
) -> dict[str, Any]:
    """Fetch hourly forecast maps for unique rounded coordinates from Open-Meteo.

    Uses Django cache to prevent duplicate requests for identical coordinates
    and date ranges. Handles API errors and out-of-range dates transparently.
    """
    start_utc = _truncate_to_hour_utc(start_dt)
    end_utc = _truncate_to_hour_utc(end_dt) + timedelta(hours=1)
    start_date_str = start_utc.strftime("%Y-%m-%d")
    end_date_str = end_utc.strftime("%Y-%m-%d")

    # Open-Meteo forecast supports up to ~16 days ahead and recent past.
    now_utc = datetime.now(dt_timezone.utc)
    if (end_utc - now_utc).days > 15 or (now_utc - start_utc).days > 5:
        return {
            "status": "unavailable",
            "data_source": "open-meteo",
            "is_mock_data": False,
            "error": (
                "Selected departure/forecast window falls outside Open-Meteo's "
                "live forecast range (past 5 days to +15 days ahead)."
            ),
            "forecasts_by_coord": {},
        }

    unique_coords: dict[str, tuple[float, float]] = {}
    for lat, lon in coords:
        key = coord_key(lat, lon)
        if key not in unique_coords:
            unique_coords[key] = (round(float(lat), 2), round(float(lon), 2))

    forecasts_by_coord: dict[str, dict[str, dict[str, Any]]] = {}
    uncached_keys: list[str] = []

    for key in unique_coords:
        cache_key = _forecast_cache_key(key, start_date_str, end_date_str)
        cached = cache.get(cache_key)
        if cached is not None:
            forecasts_by_coord[key] = cached
        else:
            uncached_keys.append(key)

    errors: list[str] = []
    batch_size = 35
    timeout = getattr(settings, "EXTERNAL_API_TIMEOUT", 15)

    for i in range(0, len(uncached_keys), batch_size):
        batch_keys = uncached_keys[i : i + batch_size]
        lats = ",".join(str(unique_coords[k][0]) for k in batch_keys)
        lons = ",".join(str(unique_coords[k][1]) for k in batch_keys)

        params = {
            "latitude": lats,
            "longitude": lons,
            "hourly": "temperature_2m,rain,showers,snowfall,wind_speed_10m,weather_code",
            "wind_speed_unit": "mph",
            "precipitation_unit": "inch",
            "temperature_unit": "fahrenheit",
            "timezone": "UTC",
            "start_date": start_date_str,
            "end_date": end_date_str,
        }

        try:
            resp = requests.get(OPEN_METEO_FORECAST_URL, params=params, timeout=timeout)
            resp.raise_for_status()
            data = resp.json()

            # Open-Meteo returns a dict for 1 coordinate, or a list of dicts for >1
            records = data if isinstance(data, list) else [data]
            for key, record in zip(batch_keys, records):
                parsed = _parse_open_meteo_hourly(record)
                forecasts_by_coord[key] = parsed
                cache_key = _forecast_cache_key(key, start_date_str, end_date_str)
                cache.set(cache_key, parsed, timeout=1800)
                if persist_to_db:
                    lat_r, lon_r = unique_coords[key]
                    _persist_observations(lat_r, lon_r, parsed, "open-meteo")
        except requests.Timeout:
            errors.append("Open-Meteo weather API timed out.")
        except requests.RequestException as exc:
            errors.append(f"Open-Meteo weather API error: {exc}")
        except ValueError as exc:
            errors.append(f"Invalid response from Open-Meteo API: {exc}")

    status = "ok"
    if errors and not forecasts_by_coord:
        status = "unavailable"
    elif errors:
        status = "partial"

    return {
        "status": status,
        "data_source": "open-meteo",
        "is_mock_data": False,
        "error": " ".join(errors) if errors else None,
        "forecasts_by_coord": forecasts_by_coord,
    }


def generate_demo_forecasts(
    route_profiles: list[dict[str, Any]],
    start_dt: datetime,
    total_hours: int = 60,
) -> dict[str, Any]:
    """Generate deterministic simulated 48h+ weather scenarios for Demo Mode.

    Clearly flagged as simulated/mock data so the full risk engine, load rules,
    and 48-hour forecast slider can be exercised without external weather storms
    present at query time.
    """
    start_utc = _truncate_to_hour_utc(start_dt)
    forecasts_by_coord: dict[str, dict[str, dict[str, Any]]] = {}

    for r_idx, route in enumerate(route_profiles):
        checkpoints = route.get("checkpoints", [])
        n_cp = max(1, len(checkpoints))

        for cp_idx, cp in enumerate(checkpoints):
            key = coord_key(cp["lat"], cp["lon"])
            if key in forecasts_by_coord:
                continue

            progress = cp_idx / max(1, n_cp - 1)
            hourly_map: dict[str, dict[str, Any]] = {}

            for h in range(total_hours + 1):
                hour_dt = start_utc + timedelta(hours=h)
                hour_iso = _format_iso_hour(hour_dt)

                # Storm wave moves across progress over time
                storm_center = 0.52 + 0.18 * math.sin(h / 7.0)
                dist_from_storm = abs(progress - storm_center)
                intensity = max(0.0, 1.0 - dist_from_storm * 3.4)

                if r_idx == 0:
                    # Route 1: Direct corridor hits strong crosswinds & heavy rain
                    wind = 18.0 + 33.0 * intensity + 4.0 * math.sin(h * 0.6 + cp_idx)
                    rain = 0.03 + 0.56 * (intensity ** 1.4)
                    snow = 0.0
                    temp = 39.0 - 5.0 * intensity
                elif r_idx == 1:
                    # Route 2: Northern/sheltered corridor - safest balance
                    wind = 12.0 + 17.0 * intensity + 2.5 * math.cos(h * 0.4 + cp_idx)
                    rain = 0.01 + 0.14 * intensity
                    snow = 0.05 * intensity if h % 24 < 8 else 0.0
                    temp = 44.0 - 4.0 * intensity
                else:
                    # Route 3: High-elevation corridor - gusty winds (35-44 mph) + snow pockets
                    wind = 16.0 + 25.0 * intensity + 3.0 * math.sin(h * 0.5)
                    rain = 0.02 + 0.22 * intensity
                    snow = 0.1 + 1.35 * (intensity ** 1.3)
                    temp = 30.0 - 6.0 * intensity

                wind = round(max(2.0, wind), 1)
                rain = round(max(0.0, rain), 3)
                snow = round(max(0.0, snow), 2)
                temp = round(temp, 1)

                if snow >= 1.0:
                    cond = "Heavy snow" if snow >= 2.0 else "Moderate snow"
                elif rain >= 0.50:
                    cond = "Heavy rain & gusty winds"
                elif rain >= 0.10:
                    cond = "Moderate rain"
                elif wind >= 35.0:
                    cond = "High crosswinds"
                else:
                    cond = "Partly cloudy"

                hourly_map[hour_iso] = {
                    "time_iso": hour_iso,
                    "wind_speed_mph": wind,
                    "rainfall_in_hr": rain,
                    "snowfall_in_hr": snow,
                    "temperature_f": temp,
                    "weather_code": None,
                    "weather_condition": cond,
                }

            forecasts_by_coord[key] = hourly_map

    return {
        "status": "ok",
        "data_source": "demo-simulated",
        "is_mock_data": True,
        "error": None,
        "forecasts_by_coord": forecasts_by_coord,
    }


def lookup_hour_weather(
    forecasts_by_coord: dict[str, dict[str, dict[str, Any]]],
    lat: float,
    lon: float,
    target_dt: datetime,
) -> dict[str, Any]:
    """Lookup weather for the rounded coordinate and nearest forecast UTC hour."""
    key = coord_key(lat, lon)
    coord_map = forecasts_by_coord.get(key) or {}
    if not coord_map:
        return {
            "coord_key": key,
            "weather_available": False,
            "wind_speed_mph": None,
            "rainfall_in_hr": None,
            "snowfall_in_hr": None,
            "temperature_f": None,
            "weather_condition": "Unavailable",
        }

    # Round target_dt to nearest hour
    utc_dt = (
        target_dt.replace(tzinfo=dt_timezone.utc)
        if target_dt.tzinfo is None
        else target_dt.astimezone(dt_timezone.utc)
    )
    if utc_dt.minute >= 30:
        utc_dt = utc_dt + timedelta(hours=1)
    hour_iso = _format_iso_hour(utc_dt)

    obs = coord_map.get(hour_iso)
    if not obs:
        return {
            "coord_key": key,
            "weather_available": False,
            "wind_speed_mph": None,
            "rainfall_in_hr": None,
            "snowfall_in_hr": None,
            "temperature_f": None,
            "weather_condition": "Forecast unavailable for arrival time",
        }

    return {
        "coord_key": key,
        "weather_available": obs.get("wind_speed_mph") is not None,
        "wind_speed_mph": obs.get("wind_speed_mph"),
        "rainfall_in_hr": obs.get("rainfall_in_hr"),
        "snowfall_in_hr": obs.get("snowfall_in_hr"),
        "temperature_f": obs.get("temperature_f"),
        "weather_condition": obs.get("weather_condition", "Unknown"),
    }
