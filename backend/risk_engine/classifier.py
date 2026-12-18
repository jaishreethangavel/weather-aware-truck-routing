"""Weather and truck-load risk classification logic.

Pure functions with zero web/ORM dependencies so all risk thresholds and load
rules can be reused across route evaluation, forecast-slider updates, and tests.
"""

from dataclasses import dataclass
from typing import Optional

RISK_LOW = "Low"
RISK_MODERATE = "Moderate"
RISK_HIGH = "High"
RISK_SEVERE = "Severe"
RISK_NO_TRAVEL = "No Travel"
RISK_UNKNOWN = "Unknown"

RISK_SCORES = {
    RISK_LOW: 1,
    RISK_MODERATE: 2,
    RISK_HIGH: 3,
    RISK_SEVERE: 4,
    RISK_NO_TRAVEL: 5,
}

RISK_ORDER = [RISK_LOW, RISK_MODERATE, RISK_HIGH, RISK_SEVERE, RISK_NO_TRAVEL]


@dataclass(frozen=True)
class ThresholdRule:
    """Upper-bound threshold definition for a continuous weather metric."""

    level: str
    upper_bound: Optional[float]
    inclusive_upper: bool = False


# Ordered lowest to highest. First matching bound wins.
WIND_THRESHOLDS = (
    ThresholdRule(RISK_LOW, 25.0, inclusive_upper=False),
    ThresholdRule(RISK_MODERATE, 35.0, inclusive_upper=False),
    ThresholdRule(RISK_HIGH, 45.0, inclusive_upper=False),
    ThresholdRule(RISK_SEVERE, 55.0, inclusive_upper=False),
    ThresholdRule(RISK_NO_TRAVEL, None),
)

RAIN_THRESHOLDS = (
    ThresholdRule(RISK_LOW, 0.10, inclusive_upper=False),
    ThresholdRule(RISK_MODERATE, 0.25, inclusive_upper=False),
    ThresholdRule(RISK_HIGH, 0.50, inclusive_upper=False),
    ThresholdRule(RISK_SEVERE, 1.00, inclusive_upper=True),
    ThresholdRule(RISK_NO_TRAVEL, None),
)

SNOW_THRESHOLDS = (
    ThresholdRule(RISK_LOW, 0.5, inclusive_upper=False),
    ThresholdRule(RISK_MODERATE, 1.0, inclusive_upper=False),
    ThresholdRule(RISK_HIGH, 2.0, inclusive_upper=False),
    ThresholdRule(RISK_SEVERE, 3.0, inclusive_upper=True),
    ThresholdRule(RISK_NO_TRAVEL, None),
)


def _classify_against_thresholds(value: float, rules: tuple[ThresholdRule, ...]) -> str:
    """Classify a non-negative measurement against ordered upper-bound rules."""
    clamped = max(0.0, float(value))
    for rule in rules:
        if rule.upper_bound is None:
            return rule.level
        if rule.inclusive_upper:
            if clamped <= rule.upper_bound:
                return rule.level
        else:
            if clamped < rule.upper_bound:
                return rule.level
    return RISK_NO_TRAVEL


def classify_wind(wind_mph: float) -> str:
    """Classify wind speed (mph) into risk category.

    - Low: < 25 mph
    - Moderate: 25 to < 35 mph (25-34 mph)
    - High: 35 to < 45 mph (35-44 mph)
    - Severe: 45 to < 55 mph (45-54 mph)
    - No Travel: >= 55 mph
    """
    return _classify_against_thresholds(wind_mph, WIND_THRESHOLDS)


def classify_rain(rain_in_hr: float) -> str:
    """Classify rainfall intensity (inches/hour) into risk category.

    - Low: < 0.10 in/hr
    - Moderate: 0.10 to < 0.25 in/hr
    - High: 0.25 to < 0.50 in/hr
    - Severe: 0.50 to 1.00 in/hr
    - No Travel: > 1.00 in/hr
    """
    return _classify_against_thresholds(rain_in_hr, RAIN_THRESHOLDS)


def classify_snow(snow_in_hr: float) -> str:
    """Classify snowfall intensity (inches/hour) into risk category.

    - Low: < 0.5 in/hr
    - Moderate: 0.5 to < 1.0 in/hr
    - High: 1.0 to < 2.0 in/hr
    - Severe: 2.0 to 3.0 in/hr
    - No Travel: > 3.0 in/hr
    """
    return _classify_against_thresholds(snow_in_hr, SNOW_THRESHOLDS)


def max_risk_level(*levels: str) -> str:
    """Return the highest risk level among the provided risk strings."""
    valid = [lvl for lvl in levels if lvl in RISK_SCORES]
    if not valid:
        return RISK_UNKNOWN
    return max(valid, key=lambda lvl: RISK_SCORES[lvl])


def apply_load_rules(
    wind_mph: float,
    base_wind_risk: str,
    truck_load_lb: float,
) -> tuple[str, list[str]]:
    """Apply truck-load-specific wind escalation rules.

    Rules:
    - Wind >= 55 mph -> No Travel for any load.
    - Wind 45-54 mph (>= 45 and < 55) AND load > 30,000 lb -> No Travel.
    - Wind 35-44 mph (>= 35 and < 45) AND load > 40,000 lb -> Severe.
    """
    restrictions: list[str] = []
    effective_wind_risk = base_wind_risk

    if wind_mph >= 55.0:
        effective_wind_risk = RISK_NO_TRAVEL
        restrictions.append(
            "Wind 55 mph or above: No Travel permitted for any truck load."
        )
    elif 45.0 <= wind_mph < 55.0 and truck_load_lb > 30000.0:
        effective_wind_risk = max_risk_level(effective_wind_risk, RISK_NO_TRAVEL)
        restrictions.append(
            "Wind 45–54 mph with truck load above 30,000 lb: Escalated to No Travel."
        )
    elif 35.0 <= wind_mph < 45.0 and truck_load_lb > 40000.0:
        effective_wind_risk = max_risk_level(effective_wind_risk, RISK_SEVERE)
        restrictions.append(
            "Wind 35–44 mph with truck load above 40,000 lb: Escalated to Severe risk."
        )

    return effective_wind_risk, restrictions


def evaluate_checkpoint_risk(
    wind_mph: Optional[float],
    rain_in_hr: Optional[float],
    snow_in_hr: Optional[float],
    truck_load_lb: float,
) -> dict:
    """Evaluate overall risk and applicable load rules for a single checkpoint."""
    if wind_mph is None or rain_in_hr is None or snow_in_hr is None:
        return {
            "weather_available": False,
            "wind_risk": RISK_UNKNOWN,
            "rain_risk": RISK_UNKNOWN,
            "snow_risk": RISK_UNKNOWN,
            "load_adjusted_wind_risk": RISK_UNKNOWN,
            "overall_risk": RISK_UNKNOWN,
            "risk_score": None,
            "load_restrictions": [],
        }

    wind_risk = classify_wind(wind_mph)
    rain_risk = classify_rain(rain_in_hr)
    snow_risk = classify_snow(snow_in_hr)

    load_adjusted_wind_risk, load_restrictions = apply_load_rules(
        wind_mph=wind_mph,
        base_wind_risk=wind_risk,
        truck_load_lb=truck_load_lb,
    )

    overall_risk = max_risk_level(load_adjusted_wind_risk, rain_risk, snow_risk)

    return {
        "weather_available": True,
        "wind_risk": wind_risk,
        "rain_risk": rain_risk,
        "snow_risk": snow_risk,
        "load_adjusted_wind_risk": load_adjusted_wind_risk,
        "overall_risk": overall_risk,
        "risk_score": RISK_SCORES[overall_risk],
        "load_restrictions": load_restrictions,
    }
