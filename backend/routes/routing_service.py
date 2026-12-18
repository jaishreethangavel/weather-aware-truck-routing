"""Routing service supporting OpenRouteService, OSRM 3-alternative routing,
and checkpoint sampling at configurable mile intervals.
"""

import logging
import math
from datetime import datetime, timedelta, timezone as dt_timezone
from typing import Any

import requests
from django.conf import settings

logger = logging.getLogger(__name__)

OSRM_BASE_URL = "https://router.project-osrm.org/route/v1/driving"
ORS_HGV_URL = "https://api.openrouteservice.org/v2/directions/driving-hgv/geojson"

METERS_TO_MILES = 0.000621371192
EARTH_RADIUS_MILES = 3958.7613


def haversine_miles(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculate great-circle distance in miles between two WGS84 coordinates."""
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    )
    return 2.0 * EARTH_RADIUS_MILES * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def sample_checkpoints_along_geometry(
    geometry_latlon: list[list[float]],
    total_distance_miles: float,
    duration_seconds: float,
    departure_dt: datetime,
    interval_miles: int,
) -> list[dict[str, Any]]:
    """Sample checkpoints along route polyline every `interval_miles`.

    Includes origin (0 mi) and destination (total_distance_miles).
    Interpolates exact lat/lon along polyline segments and computes ETA
    proportionally from departure time and estimated route duration.
    """
    if not geometry_latlon:
        return []

    utc_dep = (
        departure_dt.replace(tzinfo=dt_timezone.utc)
        if departure_dt.tzinfo is None
        else departure_dt.astimezone(dt_timezone.utc)
    )

    # Compute cumulative geometric distances along polyline
    cum_geom = [0.0]
    for i in range(1, len(geometry_latlon)):
        seg = haversine_miles(
            geometry_latlon[i - 1][0],
            geometry_latlon[i - 1][1],
            geometry_latlon[i][0],
            geometry_latlon[i][1],
        )
        cum_geom.append(cum_geom[-1] + seg)

    geom_total = cum_geom[-1]
    effective_total = max(float(total_distance_miles), 0.1)
    scale = (effective_total / geom_total) if geom_total > 0 else 1.0

    # Target mile markers: 0, interval, 2*interval, ..., effective_total
    targets = [0.0]
    current = float(interval_miles)
    while current < effective_total - 0.5:
        targets.append(current)
        current += float(interval_miles)
    if effective_total > 0.25:
        targets.append(effective_total)

    checkpoints: list[dict[str, Any]] = []
    seg_idx = 0

    for cp_num, target_miles in enumerate(targets, start=1):
        if target_miles <= 0.0 or geom_total == 0.0:
            lat, lon = geometry_latlon[0]
        elif target_miles >= effective_total:
            lat, lon = geometry_latlon[-1]
        else:
            geom_target = target_miles / scale
            while seg_idx < len(cum_geom) - 2 and cum_geom[seg_idx + 1] < geom_target:
                seg_idx += 1
            seg_start = cum_geom[seg_idx]
            seg_end = cum_geom[seg_idx + 1]
            span = seg_end - seg_start
            t = ((geom_target - seg_start) / span) if span > 1e-9 else 0.0
            t = max(0.0, min(1.0, t))
            lat = geometry_latlon[seg_idx][0] + t * (
                geometry_latlon[seg_idx + 1][0] - geometry_latlon[seg_idx][0]
            )
            lon = geometry_latlon[seg_idx][1] + t * (
                geometry_latlon[seg_idx + 1][1] - geometry_latlon[seg_idx][1]
            )

        ratio = target_miles / effective_total if effective_total > 0 else 0.0
        elapsed_secs = duration_seconds * ratio
        eta_dt = utc_dep + timedelta(seconds=elapsed_secs)

        checkpoints.append(
            {
                "checkpoint_number": cp_num,
                "lat": round(lat, 5),
                "lon": round(lon, 5),
                "distance_miles": round(target_miles, 2),
                "elapsed_seconds": round(elapsed_secs, 1),
                "eta_iso": eta_dt.isoformat(),
            }
        )

    return checkpoints


def _route_signature(route: dict[str, Any]) -> tuple[int, float, float]:
    """Coarse signature to detect duplicate/near-identical routes."""
    geom = route["geometry"]
    mid = geom[len(geom) // 2] if geom else [0.0, 0.0]
    return (
        round(route["total_distance_miles"] / 2.0),
        round(mid[0], 1),
        round(mid[1], 1),
    )


def _are_routes_distinct(candidate: dict[str, Any], existing: list[dict[str, Any]]) -> bool:
    """Return True if candidate differs meaningfully from already selected routes."""
    cand_geom = candidate["geometry"]
    if not cand_geom:
        return False
    cand_mid = cand_geom[len(cand_geom) // 2]
    for ex in existing:
        ex_geom = ex["geometry"]
        ex_mid = ex_geom[len(ex_geom) // 2]
        mid_sep = haversine_miles(cand_mid[0], cand_mid[1], ex_mid[0], ex_mid[1])
        dist_diff = abs(candidate["total_distance_miles"] - ex["total_distance_miles"])
        if mid_sep < 3.0 and dist_diff < 3.0:
            return False
    return True


def _parse_osrm_route(route_obj: dict[str, Any], idx: int, label_hint: str = "") -> dict[str, Any]:
    coords_lonlat = route_obj["geometry"]["coordinates"]
    geometry_latlon = [[round(c[1], 5), round(c[0], 5)] for c in coords_lonlat]
    distance_miles = round(float(route_obj["distance"]) * METERS_TO_MILES, 2)
    duration_seconds = round(float(route_obj["duration"]), 1)

    legs = route_obj.get("legs") or []
    summaries = [leg.get("summary", "").strip() for leg in legs if leg.get("summary")]
    road_summary = " / ".join(dict.fromkeys(s for s in summaries if s))

    base_name = f"Route {idx}"
    if road_summary:
        route_name = f"{base_name} ({road_summary})"
    elif label_hint:
        route_name = f"{base_name} ({label_hint})"
    else:
        route_name = f"{base_name} — Corridor {idx}"

    return {
        "route_id": f"route-{idx}",
        "route_name": route_name[:120],
        "total_distance_miles": distance_miles,
        "duration_seconds": duration_seconds,
        "geometry": geometry_latlon,
        "provider": "osrm",
    }


def _fetch_ors_routes(
    origin: dict[str, Any],
    destination: dict[str, Any],
    timeout: int,
) -> list[dict[str, Any]]:
    """Try OpenRouteService heavy-goods-vehicle (driving-hgv) routing when key is set."""
    api_key = getattr(settings, "ORS_API_KEY", "")
    if not api_key:
        return []

    straight_miles = haversine_miles(
        origin["lat"], origin["lon"], destination["lat"], destination["lon"]
    )
    # ORS alternative_routes endpoint enforces a ~100 km / ~150 km limit depending on plan
    if straight_miles > 85:
        return []

    body = {
        "coordinates": [
            [origin["lon"], origin["lat"]],
            [destination["lon"], destination["lat"]],
        ],
        "alternative_routes": {
            "target_count": 3,
            "weight_factor": 1.6,
            "share_factor": 0.6,
        },
        "units": "mi",
    }
    headers = {"Authorization": api_key, "Content-Type": "application/json"}
    try:
        resp = requests.post(ORS_HGV_URL, json=body, headers=headers, timeout=timeout)
        resp.raise_for_status()
        features = resp.json().get("features") or []
        routes: list[dict[str, Any]] = []
        for idx, feat in enumerate(features[:3], start=1):
            coords_lonlat = feat["geometry"]["coordinates"]
            summary = feat["properties"]["summary"]
            routes.append(
                {
                    "route_id": f"route-{idx}",
                    "route_name": f"Route {idx} — HGV Corridor",
                    "total_distance_miles": round(float(summary["distance"]), 2),
                    "duration_seconds": round(float(summary["duration"]), 1),
                    "geometry": [[round(c[1], 5), round(c[0], 5)] for c in coords_lonlat],
                    "provider": "openrouteservice-hgv",
                }
            )
        return routes
    except requests.RequestException as exc:
        logger.warning("OpenRouteService request failed, falling back to OSRM: %s", exc)
        return []


def _fetch_osrm_routes(
    origin: dict[str, Any],
    destination: dict[str, Any],
    timeout: int,
) -> list[dict[str, Any]]:
    """Fetch 3 distinct driving routes from OSRM.

    Starts with OSRM `alternatives=3`. If OSRM returns fewer than 3 distinct
    alternatives for a long-distance pair, queries OSRM with perpendicular
    corridor via-waypoints so all 3 routes remain genuine road-network routes.
    """
    coord_str = f"{origin['lon']},{origin['lat']};{destination['lon']},{destination['lat']}"
    resp = requests.get(
        f"{OSRM_BASE_URL}/{coord_str}",
        params={
            "alternatives": "3",
            "geometries": "geojson",
            "overview": "full",
            "steps": "false",
        },
        timeout=timeout,
    )
    resp.raise_for_status()
    payload = resp.json()
    if payload.get("code") != "Ok" or not payload.get("routes"):
        raise RuntimeError(payload.get("message") or "OSRM returned no valid routes.")

    routes: list[dict[str, Any]] = []
    for raw in payload["routes"]:
        parsed = _parse_osrm_route(raw, len(routes) + 1)
        if _are_routes_distinct(parsed, routes):
            routes.append(parsed)
        if len(routes) == 3:
            return routes

    # Generate perpendicular corridor via-points to discover genuine alternative highways
    mid_lat = (origin["lat"] + destination["lat"]) / 2.0
    mid_lon = (origin["lon"] + destination["lon"]) / 2.0
    dlat = destination["lat"] - origin["lat"]
    dlon = destination["lon"] - origin["lon"]
    span = math.hypot(dlat, dlon) or 0.5
    perp_lat = -dlon / span
    perp_lon = dlat / span

    offsets = [
        (0.16, "Northern/Alt Corridor"),
        (-0.16, "Southern/Alt Corridor"),
        (0.28, "Extended Bypass"),
        (-0.28, "Secondary Bypass"),
    ]

    for factor, label in offsets:
        if len(routes) >= 3:
            break
        via_lat = max(-85.0, min(85.0, mid_lat + perp_lat * span * factor))
        via_lon = max(-179.0, min(179.0, mid_lon + perp_lon * span * factor))
        via_str = (
            f"{origin['lon']},{origin['lat']};"
            f"{via_lon:.5f},{via_lat:.5f};"
            f"{destination['lon']},{destination['lat']}"
        )
        try:
            via_resp = requests.get(
                f"{OSRM_BASE_URL}/{via_str}",
                params={"geometries": "geojson", "overview": "full", "steps": "false"},
                timeout=timeout,
            )
            via_resp.raise_for_status()
            via_data = via_resp.json()
            if via_data.get("code") == "Ok" and via_data.get("routes"):
                candidate = _parse_osrm_route(
                    via_data["routes"][0], len(routes) + 1, label_hint=label
                )
                if _are_routes_distinct(candidate, routes):
                    routes.append(candidate)
        except requests.RequestException:
            continue

    # Ensure exactly 3 routes with unique IDs
    for idx, r in enumerate(routes[:3], start=1):
        r["route_id"] = f"route-{idx}"
    return routes[:3]


def _generate_demo_routes(
    origin: dict[str, Any],
    destination: dict[str, Any],
) -> list[dict[str, Any]]:
    """Generate 3 distinct simulated corridors when demo_mode=True."""
    base_miles = max(
        20.0,
        haversine_miles(origin["lat"], origin["lon"], destination["lat"], destination["lon"])
        * 1.16,
    )
    dlat = destination["lat"] - origin["lat"]
    dlon = destination["lon"] - origin["lon"]
    span = math.hypot(dlat, dlon) or 0.5
    perp_lat = -dlon / span
    perp_lon = dlat / span

    configs = [
        ("Route 1 — Direct Interstate (Simulated)", 0.03, 1.0, 1.0),
        ("Route 2 — Northern Safe Corridor (Simulated)", 0.16, 1.09, 1.11),
        ("Route 3 — Southern Ridge Corridor (Simulated)", -0.18, 1.13, 1.16),
    ]

    routes: list[dict[str, Any]] = []
    num_pts = 40
    for idx, (name, arc, dist_mult, time_mult) in enumerate(configs, start=1):
        geom: list[list[float]] = []
        for s in range(num_pts + 1):
            t = s / num_pts
            bend = math.sin(t * math.pi) * span * arc
            lat = origin["lat"] + dlat * t + perp_lat * bend
            lon = origin["lon"] + dlon * t + perp_lon * bend
            geom.append([round(lat, 5), round(lon, 5)])

        miles = round(base_miles * dist_mult, 2)
        # Average 58 mph freight speed
        duration_sec = round((miles / 58.0) * 3600.0 * time_mult, 1)
        routes.append(
            {
                "route_id": f"route-{idx}",
                "route_name": name,
                "total_distance_miles": miles,
                "duration_seconds": duration_sec,
                "geometry": geom,
                "provider": "demo-simulated",
            }
        )
    return routes


def generate_three_routes(
    origin: dict[str, Any],
    destination: dict[str, Any],
    demo_mode: bool = False,
) -> dict[str, Any]:
    """Generate 3 distinct route alternatives between origin and destination."""
    if demo_mode or getattr(settings, "FORCE_DEMO_MODE", False):
        return {
            "routes": _generate_demo_routes(origin, destination),
            "data_source": "demo-simulated",
            "is_mock_data": True,
        }

    timeout = getattr(settings, "EXTERNAL_API_TIMEOUT", 15)

    # Try OpenRouteService HGV first if API key is configured
    routes = _fetch_ors_routes(origin, destination, timeout=timeout)
    if len(routes) == 3:
        return {
            "routes": routes,
            "data_source": "openrouteservice-hgv",
            "is_mock_data": False,
        }

    # Otherwise use OSRM driving routes
    try:
        routes = _fetch_osrm_routes(origin, destination, timeout=timeout)
    except requests.Timeout as exc:
        raise RuntimeError(
            "Routing service timed out while computing alternatives. Please retry or enable Demo Mode."
        ) from exc
    except requests.RequestException as exc:
        raise RuntimeError(
            f"Unable to reach live routing service ({exc}). Check network connectivity or enable Demo Mode."
        ) from exc

    if len(routes) < 3:
        raise RuntimeError(
            f"Routing service returned only {len(routes)} distinct route(s) for these locations."
        )

    return {
        "routes": routes,
        "data_source": "osrm",
        "is_mock_data": False,
    }
