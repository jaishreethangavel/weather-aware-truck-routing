"""Distance-weighted route risk aggregation."""

from typing import Sequence

from .classifier import (
    RISK_HIGH,
    RISK_LOW,
    RISK_MODERATE,
    RISK_NO_TRAVEL,
    RISK_SEVERE,
    RISK_UNKNOWN,
)

SCORING_EXPLANATION = (
    "Each checkpoint is assigned a numeric risk score: "
    "Low = 1, Moderate = 2, High = 3, Severe = 4, No Travel = 5 "
    "(highest of wind, rainfall, snowfall, and truck-load rules). "
    "Each checkpoint represents a corridor segment spanning half the distance "
    "to its preceding and following checkpoints so segment miles sum to the total "
    "route distance. Average route risk is the distance-weighted mean: "
    "sum(checkpoint_score * segment_miles) / evaluated_miles."
)


def compute_checkpoint_segment_miles(
    distances: Sequence[float],
    total_distance_miles: float,
) -> list[float]:
    """Allocate Voronoi midpoint segment miles to each checkpoint.

    Guarantees that all segment miles are non-negative and sum to
    total_distance_miles when checkpoints span the route.
    """
    n = len(distances)
    if n == 0:
        return []
    if n == 1:
        return [round(max(0.0, total_distance_miles), 4)]

    total = max(float(total_distance_miles), float(distances[-1]))
    segments: list[float] = []
    for i in range(n):
        if i == 0:
            right_mid = (distances[0] + distances[1]) / 2.0
            seg = max(0.0, right_mid)
        elif i == n - 1:
            left_mid = (distances[i - 1] + distances[i]) / 2.0
            seg = max(0.0, total - left_mid)
        else:
            left_mid = (distances[i - 1] + distances[i]) / 2.0
            right_mid = (distances[i] + distances[i + 1]) / 2.0
            seg = max(0.0, right_mid - left_mid)
        segments.append(round(seg, 4))
    return segments


def score_to_overall_risk(avg_score: float | None, has_no_travel: bool) -> str:
    """Map distance-weighted average score and No-Travel exposure to route risk."""
    if has_no_travel:
        return RISK_NO_TRAVEL
    if avg_score is None:
        return RISK_UNKNOWN
    if avg_score < 1.5:
        return RISK_LOW
    if avg_score < 2.5:
        return RISK_MODERATE
    if avg_score < 3.5:
        return RISK_HIGH
    if avg_score < 4.5:
        return RISK_SEVERE
    return RISK_NO_TRAVEL


def calculate_route_risk(
    checkpoints: list[dict],
    total_distance_miles: float,
    duration_seconds: float,
) -> dict:
    """Calculate distance-weighted risk miles and overall score for a route."""
    distances = [float(cp.get("distance_miles", 0.0)) for cp in checkpoints]
    segments = compute_checkpoint_segment_miles(distances, total_distance_miles)

    miles_by_risk = {
        RISK_LOW: 0.0,
        RISK_MODERATE: 0.0,
        RISK_HIGH: 0.0,
        RISK_SEVERE: 0.0,
        RISK_NO_TRAVEL: 0.0,
        RISK_UNKNOWN: 0.0,
    }

    weighted_score_sum = 0.0
    evaluated_miles = 0.0
    no_travel_count = 0

    for cp, seg_miles in zip(checkpoints, segments):
        cp["segment_miles"] = round(seg_miles, 2)
        risk = cp.get("overall_risk", RISK_UNKNOWN)
        score = cp.get("risk_score")

        if risk in miles_by_risk:
            miles_by_risk[risk] += seg_miles
        else:
            miles_by_risk[RISK_UNKNOWN] += seg_miles

        if risk == RISK_NO_TRAVEL:
            no_travel_count += 1

        if score is not None:
            weighted_score_sum += float(score) * seg_miles
            evaluated_miles += seg_miles

    avg_score = (
        round(weighted_score_sum / evaluated_miles, 2)
        if evaluated_miles > 0
        else None
    )
    has_no_travel = no_travel_count > 0
    overall_route_risk = score_to_overall_risk(avg_score, has_no_travel)

    return {
        "low_risk_miles": round(miles_by_risk[RISK_LOW], 2),
        "moderate_risk_miles": round(miles_by_risk[RISK_MODERATE], 2),
        "high_risk_miles": round(miles_by_risk[RISK_HIGH], 2),
        "severe_risk_miles": round(miles_by_risk[RISK_SEVERE], 2),
        "no_travel_risk_miles": round(miles_by_risk[RISK_NO_TRAVEL], 2),
        "unknown_risk_miles": round(miles_by_risk[RISK_UNKNOWN], 2),
        "average_risk_score": avg_score,
        "overall_route_risk": overall_route_risk,
        "has_no_travel": has_no_travel,
        "no_travel_checkpoint_count": no_travel_count,
        "duration_seconds": round(float(duration_seconds), 1),
        "scoring_explanation": SCORING_EXPLANATION,
    }
