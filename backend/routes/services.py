"""Orchestration service for generating, evaluating, and persisting truck routes."""

from datetime import datetime, timedelta, timezone as dt_timezone
from typing import Any

from django.conf import settings
from django.db import transaction

from risk_engine.classifier import evaluate_checkpoint_risk
from risk_engine.recommender import recommend_route
from risk_engine.route_scorer import calculate_route_risk
from weather.models import WeatherObservation
from weather.open_meteo import (
    coord_key,
    fetch_open_meteo_forecasts,
    generate_demo_forecasts,
    lookup_hour_weather,
)
from .geocoding import resolve_location
from .models import Checkpoint, RouteOption, RouteSearch
from .routing_service import generate_three_routes, sample_checkpoints_along_geometry


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=dt_timezone.utc)
    return dt.astimezone(dt_timezone.utc)


def _trim_forecast_window(
    forecasts_by_coord: dict[str, dict[str, dict[str, Any]]],
    start_dt: datetime,
    end_dt: datetime,
) -> dict[str, list[dict[str, Any]]]:
    """Convert hourly forecast maps into sorted compact lists for the slider window."""
    start_hour = _ensure_utc(start_dt).replace(minute=0, second=0, microsecond=0)
    end_hour = _ensure_utc(end_dt).replace(minute=0, second=0, microsecond=0) + timedelta(hours=1)
    start_iso = start_hour.strftime("%Y-%m-%dT%H:00Z")
    end_iso = end_hour.strftime("%Y-%m-%dT%H:00Z")

    trimmed: dict[str, list[dict[str, Any]]] = {}
    for key, hour_map in forecasts_by_coord.items():
        entries = [
            obs
            for h_iso, obs in sorted(hour_map.items())
            if start_iso <= h_iso <= end_iso
        ]
        trimmed[key] = entries
    return trimmed


def generate_and_evaluate_routes(validated_data: dict[str, Any]) -> dict[str, Any]:
    """Run full route generation, weather integration, risk scoring, and recommendation."""
    demo_mode = bool(validated_data.get("demo_mode", False)) or getattr(
        settings, "FORCE_DEMO_MODE", False
    )

    origin_in = validated_data["origin"]
    dest_in = validated_data["destination"]
    origin = resolve_location(
        origin_in["name"],
        lat=origin_in.get("lat"),
        lon=origin_in.get("lon"),
        demo_mode=demo_mode,
    )
    destination = resolve_location(
        dest_in["name"],
        lat=dest_in.get("lat"),
        lon=dest_in.get("lon"),
        demo_mode=demo_mode,
    )

    departure_dt = _ensure_utc(validated_data["departure_time"])
    truck_load_lb = float(validated_data["truck_load_lb"])
    interval_miles = int(validated_data["checkpoint_interval_miles"])

    # 1. Generate 3 distinct routes
    routing_result = generate_three_routes(origin, destination, demo_mode=demo_mode)
    raw_routes = routing_result["routes"]

    # 2. Sample checkpoints along each route
    all_coords: list[tuple[float, float]] = []
    max_duration_sec = 0.0
    for route in raw_routes:
        cps = sample_checkpoints_along_geometry(
            geometry_latlon=route["geometry"],
            total_distance_miles=route["total_distance_miles"],
            duration_seconds=route["duration_seconds"],
            departure_dt=departure_dt,
            interval_miles=interval_miles,
        )
        route["checkpoints"] = cps
        max_duration_sec = max(max_duration_sec, float(route["duration_seconds"]))
        for cp in cps:
            all_coords.append((cp["lat"], cp["lon"]))

    # 3. Fetch 48h+ weather forecasts (departure through departure + 48h + trip duration)
    max_hours = max(48, int(max_duration_sec // 3600) + 49)
    forecast_end_dt = departure_dt + timedelta(hours=max_hours)

    if demo_mode:
        weather_res = generate_demo_forecasts(
            route_profiles=raw_routes,
            start_dt=departure_dt,
            total_hours=max_hours,
        )
    else:
        weather_res = fetch_open_meteo_forecasts(
            coords=all_coords,
            start_dt=departure_dt,
            end_dt=forecast_end_dt,
            persist_to_db=True,
        )

    forecasts_by_coord = weather_res["forecasts_by_coord"]

    # 4. Evaluate checkpoint & route risk
    evaluated_routes: list[dict[str, Any]] = []
    for route in raw_routes:
        evaluated_cps: list[dict[str, Any]] = []
        for cp in route["checkpoints"]:
            eta_dt = datetime.fromisoformat(cp["eta_iso"])
            wx = lookup_hour_weather(forecasts_by_coord, cp["lat"], cp["lon"], eta_dt)
            risk = evaluate_checkpoint_risk(
                wind_mph=wx["wind_speed_mph"],
                rain_in_hr=wx["rainfall_in_hr"],
                snow_in_hr=wx["snowfall_in_hr"],
                truck_load_lb=truck_load_lb,
            )
            evaluated_cps.append(
                {
                    **cp,
                    **wx,
                    **risk,
                }
            )

        route_metrics = calculate_route_risk(
            checkpoints=evaluated_cps,
            total_distance_miles=route["total_distance_miles"],
            duration_seconds=route["duration_seconds"],
        )

        evaluated_routes.append(
            {
                "route_id": route["route_id"],
                "route_name": route["route_name"],
                "provider": route["provider"],
                "total_distance_miles": route["total_distance_miles"],
                "duration_seconds": route["duration_seconds"],
                "geometry": route["geometry"],
                "checkpoints": evaluated_cps,
                **route_metrics,
            }
        )

    # 5. Recommendation engine
    recommendation = recommend_route(evaluated_routes)
    rec_id = recommendation.get("recommended_route_id")
    for r in evaluated_routes:
        r["is_recommended"] = r["route_id"] == rec_id

    # 6. Persist to SQLite without duplicating WeatherObservation rows
    search_id = _persist_route_search(
        origin=origin,
        destination=destination,
        departure_dt=departure_dt,
        truck_load_lb=truck_load_lb,
        interval_miles=interval_miles,
        evaluated_routes=evaluated_routes,
        recommendation=recommendation,
        data_source=f"{routing_result['data_source']}+{weather_res['data_source']}",
    )

    # Trim forecast series for frontend 0-48h slider
    forecast_series = _trim_forecast_window(forecasts_by_coord, departure_dt, forecast_end_dt)

    return {
        "search_id": search_id,
        "origin": origin,
        "destination": destination,
        "departure_time": departure_dt.isoformat(),
        "truck_load_lb": truck_load_lb,
        "checkpoint_interval_miles": interval_miles,
        "routing_source": routing_result["data_source"],
        "weather_source": weather_res["data_source"],
        "is_mock_data": bool(routing_result["is_mock_data"] or weather_res["is_mock_data"]),
        "weather_status": weather_res["status"],
        "weather_error": weather_res["error"],
        "routes": evaluated_routes,
        "recommendation": recommendation,
        "forecast_series_by_coord": forecast_series,
    }


@transaction.atomic
def _persist_route_search(
    origin: dict[str, Any],
    destination: dict[str, Any],
    departure_dt: datetime,
    truck_load_lb: float,
    interval_miles: int,
    evaluated_routes: list[dict[str, Any]],
    recommendation: dict[str, Any],
    data_source: str,
) -> int:
    """Save RouteSearch, RouteOption, and Checkpoint records in SQLite."""
    search = RouteSearch.objects.create(
        origin_name=origin["name"],
        origin_lat=origin["lat"],
        origin_lon=origin["lon"],
        destination_name=destination["name"],
        destination_lat=destination["lat"],
        destination_lon=destination["lon"],
        departure_time=departure_dt,
        truck_load_lb=truck_load_lb,
        checkpoint_interval_miles=interval_miles,
        recommended_route_name=recommendation.get("recommended_route_name"),
        all_routes_unsafe=bool(recommendation.get("all_routes_unsafe", False)),
        recommendation_reason=recommendation.get("reason", ""),
        data_source=data_source,
    )

    # Pre-index existing WeatherObservation objects to link without N+1 duplication
    obs_cache: dict[tuple[float, float, datetime], WeatherObservation] = {}

    for r in evaluated_routes:
        option = RouteOption.objects.create(
            search=search,
            route_id=r["route_id"],
            route_name=r["route_name"],
            total_distance_miles=r["total_distance_miles"],
            duration_seconds=r["duration_seconds"],
            geometry_json=r["geometry"],
            low_risk_miles=r["low_risk_miles"],
            moderate_risk_miles=r["moderate_risk_miles"],
            high_risk_miles=r["high_risk_miles"],
            severe_risk_miles=r["severe_risk_miles"],
            no_travel_risk_miles=r["no_travel_risk_miles"],
            average_risk_score=r["average_risk_score"],
            overall_route_risk=r["overall_route_risk"],
            has_no_travel=r["has_no_travel"],
            is_recommended=r["is_recommended"],
        )

        cp_objs: list[Checkpoint] = []
        for cp in r["checkpoints"]:
            eta_dt = _ensure_utc(datetime.fromisoformat(cp["eta_iso"]))
            eta_hour = eta_dt.replace(minute=0, second=0, microsecond=0)
            if eta_dt.minute >= 30:
                eta_hour = eta_hour + timedelta(hours=1)
            lat_r = round(float(cp["lat"]), 2)
            lon_r = round(float(cp["lon"]), 2)

            wx_obs = obs_cache.get((lat_r, lon_r, eta_hour))
            if wx_obs is None:
                wx_obs = WeatherObservation.objects.filter(
                    lat_rounded=lat_r,
                    lon_rounded=lon_r,
                    forecast_hour=eta_hour,
                ).first()
                if wx_obs is not None:
                    obs_cache[(lat_r, lon_r, eta_hour)] = wx_obs

            cp_objs.append(
                Checkpoint(
                    route_option=option,
                    checkpoint_number=cp["checkpoint_number"],
                    lat=cp["lat"],
                    lon=cp["lon"],
                    distance_miles=cp["distance_miles"],
                    segment_miles=cp.get("segment_miles", 0.0),
                    eta=eta_dt,
                    weather_observation=wx_obs,
                    wind_risk=cp["wind_risk"],
                    rain_risk=cp["rain_risk"],
                    snow_risk=cp["snow_risk"],
                    overall_risk=cp["overall_risk"],
                    risk_score=cp["risk_score"],
                    load_restrictions=cp.get("load_restrictions", []),
                )
            )
        Checkpoint.objects.bulk_create(cp_objs)

    return search.id
