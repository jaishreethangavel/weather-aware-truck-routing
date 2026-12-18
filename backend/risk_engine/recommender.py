"""Lexicographical route recommendation engine."""

from typing import Any


def _format_duration_delta(delta_seconds: float) -> str:
    """Format signed duration difference in human-readable minutes/hours."""
    abs_mins = round(abs(delta_seconds) / 60.0)
    hours, mins = divmod(abs_mins, 60)
    label = f"{hours}h {mins}m" if hours else f"{mins}m"
    if abs_mins == 0:
        return "same travel time"
    return f"+{label} slower" if delta_seconds > 0 else f"{label} faster"


def _safety_sort_key(route: dict[str, Any]) -> tuple:
    """Lexicographical comparison tuple for passable routes.

    Exact priority order:
    1. Fewest Severe miles
    2. Fewest High-risk miles
    3. Lowest average risk score
    4. Shortest travel time
    """
    avg = route.get("average_risk_score")
    avg_val = float(avg) if avg is not None else 999.0
    return (
        round(float(route.get("severe_risk_miles", 0.0)), 4),
        round(float(route.get("high_risk_miles", 0.0)), 4),
        round(avg_val, 4),
        float(route.get("duration_seconds", 0.0)),
    )


def _unsafe_sort_key(route: dict[str, Any]) -> tuple:
    """Comparison tuple when all routes have No Travel exposure."""
    avg = route.get("average_risk_score")
    avg_val = float(avg) if avg is not None else 999.0
    return (
        round(float(route.get("no_travel_risk_miles", 0.0)), 4),
        round(float(route.get("severe_risk_miles", 0.0)), 4),
        round(float(route.get("high_risk_miles", 0.0)), 4),
        round(avg_val, 4),
        float(route.get("duration_seconds", 0.0)),
    )


def _deciding_factor(best: dict[str, Any], other: dict[str, Any]) -> str:
    """Identify the first lexicographical criterion that separates two routes."""
    if other.get("has_no_travel") and not best.get("has_no_travel"):
        return (
            f"Avoids No Travel exposure ({other.get('no_travel_checkpoint_count', 0)} "
            f"unsafe checkpoint(s), {other.get('no_travel_risk_miles', 0):.1f} mi)"
        )
    sev_diff = float(other.get("severe_risk_miles", 0.0)) - float(
        best.get("severe_risk_miles", 0.0)
    )
    if abs(sev_diff) > 1e-4:
        return f"Saves {sev_diff:.1f} Severe-risk miles"

    high_diff = float(other.get("high_risk_miles", 0.0)) - float(
        best.get("high_risk_miles", 0.0)
    )
    if abs(high_diff) > 1e-4:
        return f"Saves {high_diff:.1f} High-risk miles"

    b_avg = best.get("average_risk_score")
    o_avg = other.get("average_risk_score")
    if b_avg is not None and o_avg is not None and abs(o_avg - b_avg) > 1e-4:
        return f"Lower distance-weighted risk ({b_avg:.2f} vs {o_avg:.2f})"

    dur_diff = float(other.get("duration_seconds", 0.0)) - float(
        best.get("duration_seconds", 0.0)
    )
    if dur_diff > 0:
        return f"Shortest travel time ({_format_duration_delta(-dur_diff)})"
    return "Equal safety and travel profile"


def recommend_route(routes: list[dict[str, Any]]) -> dict[str, Any]:
    """Compare evaluated routes and produce the recommendation result."""
    if not routes:
        return {
            "recommended_route_id": None,
            "recommended_route_name": None,
            "all_routes_unsafe": True,
            "status": "no_routes",
            "reason": "No routes were available to evaluate.",
            "safety_advantages": [],
            "estimated_time_difference": None,
            "comparisons": [],
            "ranked_route_ids": [],
        }

    safe_routes = [r for r in routes if not r.get("has_no_travel")]
    unsafe_routes = [r for r in routes if r.get("has_no_travel")]

    # All routes encounter No Travel conditions -> never falsely recommend one.
    if not safe_routes:
        ranked_unsafe = sorted(unsafe_routes, key=_unsafe_sort_key)
        comparisons = [
            {
                "route_id": r["route_id"],
                "route_name": r["route_name"],
                "has_no_travel": True,
                "no_travel_risk_miles": r.get("no_travel_risk_miles", 0.0),
                "severe_risk_miles": r.get("severe_risk_miles", 0.0),
                "high_risk_miles": r.get("high_risk_miles", 0.0),
                "average_risk_score": r.get("average_risk_score"),
                "duration_seconds": r.get("duration_seconds", 0.0),
                "summary": (
                    f"UNSAFE: {r.get('no_travel_checkpoint_count', 0)} No-Travel checkpoint(s) "
                    f"({r.get('no_travel_risk_miles', 0):.1f} mi), "
                    f"{r.get('severe_risk_miles', 0):.1f} mi Severe."
                ),
            }
            for r in ranked_unsafe
        ]
        return {
            "recommended_route_id": None,
            "recommended_route_name": None,
            "all_routes_unsafe": True,
            "status": "all_unsafe",
            "reason": (
                "No route is currently safe for dispatch. All evaluated routes encounter "
                "No Travel weather or load-restriction thresholds. Delay departure or "
                "use the 48-hour forecast slider to identify a safer departure window."
            ),
            "safety_advantages": [
                "All 3 route options breach No Travel thresholds under current load and timing."
            ],
            "estimated_time_difference": None,
            "comparisons": comparisons,
            "ranked_route_ids": [r["route_id"] for r in ranked_unsafe],
        }

    ranked_safe = sorted(safe_routes, key=_safety_sort_key)
    ranked_unsafe = sorted(unsafe_routes, key=_unsafe_sort_key)
    ranked_all = ranked_safe + ranked_unsafe
    best = ranked_safe[0]

    fastest_duration = min(float(r.get("duration_seconds", 0.0)) for r in routes)
    time_vs_fastest = float(best.get("duration_seconds", 0.0)) - fastest_duration
    time_diff_text = (
        "Fastest route overall"
        if abs(time_vs_fastest) < 60
        else f"{_format_duration_delta(time_vs_fastest)} than fastest alternative"
    )

    advantages: list[str] = []
    comparisons: list[dict[str, Any]] = []

    for other in ranked_all:
        if other["route_id"] == best["route_id"]:
            continue
        factor = _deciding_factor(best, other)
        dur_delta = float(best.get("duration_seconds", 0.0)) - float(
            other.get("duration_seconds", 0.0)
        )
        advantages.append(f"vs {other['route_name']}: {factor}.")
        comparisons.append(
            {
                "route_id": other["route_id"],
                "route_name": other["route_name"],
                "has_no_travel": bool(other.get("has_no_travel")),
                "no_travel_risk_miles": other.get("no_travel_risk_miles", 0.0),
                "severe_risk_miles": other.get("severe_risk_miles", 0.0),
                "high_risk_miles": other.get("high_risk_miles", 0.0),
                "average_risk_score": other.get("average_risk_score"),
                "duration_seconds": other.get("duration_seconds", 0.0),
                "time_difference_seconds": round(dur_delta, 1),
                "time_difference_label": _format_duration_delta(dur_delta),
                "deciding_factor": factor,
            }
        )

    avg_display = (
        f"{best['average_risk_score']:.2f}"
        if best.get("average_risk_score") is not None
        else "N/A"
    )
    reason = (
        f"{best['route_name']} is recommended by safety priority order "
        f"(0 No-Travel exposure, {best.get('severe_risk_miles', 0):.1f} mi Severe, "
        f"{best.get('high_risk_miles', 0):.1f} mi High, {avg_display} avg risk score)."
    )

    return {
        "recommended_route_id": best["route_id"],
        "recommended_route_name": best["route_name"],
        "all_routes_unsafe": False,
        "status": "recommended",
        "reason": reason,
        "safety_advantages": advantages,
        "estimated_time_difference": time_diff_text,
        "comparisons": comparisons,
        "ranked_route_ids": [r["route_id"] for r in ranked_all],
    }
