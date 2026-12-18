from django.test import SimpleTestCase

from .classifier import (
    RISK_HIGH,
    RISK_LOW,
    RISK_MODERATE,
    RISK_NO_TRAVEL,
    RISK_SEVERE,
    RISK_UNKNOWN,
    classify_rain,
    classify_snow,
    classify_wind,
    evaluate_checkpoint_risk,
)
from .recommender import recommend_route
from .route_scorer import calculate_route_risk


class WindClassificationTests(SimpleTestCase):
    def test_wind_thresholds_and_boundaries(self):
        self.assertEqual(classify_wind(0.0), RISK_LOW)
        self.assertEqual(classify_wind(24.9), RISK_LOW)
        self.assertEqual(classify_wind(25.0), RISK_MODERATE)
        self.assertEqual(classify_wind(34.9), RISK_MODERATE)
        self.assertEqual(classify_wind(35.0), RISK_HIGH)
        self.assertEqual(classify_wind(44.9), RISK_HIGH)
        self.assertEqual(classify_wind(45.0), RISK_SEVERE)
        self.assertEqual(classify_wind(54.9), RISK_SEVERE)
        self.assertEqual(classify_wind(55.0), RISK_NO_TRAVEL)
        self.assertEqual(classify_wind(80.0), RISK_NO_TRAVEL)


class RainClassificationTests(SimpleTestCase):
    def test_rain_thresholds_and_boundaries(self):
        self.assertEqual(classify_rain(0.0), RISK_LOW)
        self.assertEqual(classify_rain(0.09), RISK_LOW)
        self.assertEqual(classify_rain(0.10), RISK_MODERATE)
        self.assertEqual(classify_rain(0.24), RISK_MODERATE)
        self.assertEqual(classify_rain(0.25), RISK_HIGH)
        self.assertEqual(classify_rain(0.49), RISK_HIGH)
        self.assertEqual(classify_rain(0.50), RISK_SEVERE)
        self.assertEqual(classify_rain(1.00), RISK_SEVERE)
        self.assertEqual(classify_rain(1.01), RISK_NO_TRAVEL)


class SnowClassificationTests(SimpleTestCase):
    def test_snow_thresholds_and_boundaries(self):
        self.assertEqual(classify_snow(0.0), RISK_LOW)
        self.assertEqual(classify_snow(0.49), RISK_LOW)
        self.assertEqual(classify_snow(0.50), RISK_MODERATE)
        self.assertEqual(classify_snow(0.99), RISK_MODERATE)
        self.assertEqual(classify_snow(1.00), RISK_HIGH)
        self.assertEqual(classify_snow(1.99), RISK_HIGH)
        self.assertEqual(classify_snow(2.00), RISK_SEVERE)
        self.assertEqual(classify_snow(3.00), RISK_SEVERE)
        self.assertEqual(classify_snow(3.01), RISK_NO_TRAVEL)


class LoadRuleAndCombinedRiskTests(SimpleTestCase):
    def test_wind_55_no_travel_for_any_load(self):
        res_light = evaluate_checkpoint_risk(55.0, 0.0, 0.0, truck_load_lb=5000.0)
        res_heavy = evaluate_checkpoint_risk(62.0, 0.0, 0.0, truck_load_lb=45000.0)
        self.assertEqual(res_light["overall_risk"], RISK_NO_TRAVEL)
        self.assertEqual(res_heavy["overall_risk"], RISK_NO_TRAVEL)
        self.assertEqual(res_light["risk_score"], 5)

    def test_wind_45_to_54_load_over_30000_escalates_to_no_travel(self):
        # At boundary 30,000 -> stays Severe
        at_limit = evaluate_checkpoint_risk(48.0, 0.0, 0.0, truck_load_lb=30000.0)
        self.assertEqual(at_limit["overall_risk"], RISK_SEVERE)
        self.assertEqual(at_limit["load_restrictions"], [])

        # Above 30,000 -> escalates to No Travel
        over_limit = evaluate_checkpoint_risk(48.0, 0.0, 0.0, truck_load_lb=30001.0)
        self.assertEqual(over_limit["overall_risk"], RISK_NO_TRAVEL)
        self.assertEqual(over_limit["risk_score"], 5)
        self.assertTrue(len(over_limit["load_restrictions"]) == 1)

    def test_wind_35_to_44_load_over_40000_escalates_to_severe(self):
        # At boundary 40,000 -> stays High
        at_limit = evaluate_checkpoint_risk(38.0, 0.0, 0.0, truck_load_lb=40000.0)
        self.assertEqual(at_limit["overall_risk"], RISK_HIGH)

        # Above 40,000 -> escalates to Severe
        over_limit = evaluate_checkpoint_risk(38.0, 0.0, 0.0, truck_load_lb=40001.0)
        self.assertEqual(over_limit["overall_risk"], RISK_SEVERE)
        self.assertEqual(over_limit["risk_score"], 4)
        self.assertTrue(len(over_limit["load_restrictions"]) == 1)

    def test_combined_checkpoint_takes_highest_hazard(self):
        # Wind is Low (10 mph), Snow is Low (0.1), Rain is Severe (0.75)
        res = evaluate_checkpoint_risk(10.0, 0.75, 0.1, truck_load_lb=25000.0)
        self.assertEqual(res["wind_risk"], RISK_LOW)
        self.assertEqual(res["rain_risk"], RISK_SEVERE)
        self.assertEqual(res["snow_risk"], RISK_LOW)
        self.assertEqual(res["overall_risk"], RISK_SEVERE)
        self.assertEqual(res["risk_score"], 4)

    def test_missing_weather_handled_gracefully(self):
        res = evaluate_checkpoint_risk(None, None, None, truck_load_lb=35000.0)
        self.assertFalse(res["weather_available"])
        self.assertEqual(res["overall_risk"], RISK_UNKNOWN)
        self.assertIsNone(res["risk_score"])


class RouteScoringTests(SimpleTestCase):
    def test_distance_weighted_average_risk_score(self):
        # 100-mile route with checkpoints at 0, 50, 100
        # Segments: CP1=25 mi (Low=1), CP2=50 mi (High=3), CP3=25 mi (Low=1)
        # Weighted avg = (25*1 + 50*3 + 25*1) / 100 = 200 / 100 = 2.0
        checkpoints = [
            {"distance_miles": 0.0, "overall_risk": RISK_LOW, "risk_score": 1},
            {"distance_miles": 50.0, "overall_risk": RISK_HIGH, "risk_score": 3},
            {"distance_miles": 100.0, "overall_risk": RISK_LOW, "risk_score": 1},
        ]
        metrics = calculate_route_risk(checkpoints, total_distance_miles=100.0, duration_seconds=7200)
        self.assertEqual(metrics["low_risk_miles"], 50.0)
        self.assertEqual(metrics["high_risk_miles"], 50.0)
        self.assertEqual(metrics["severe_risk_miles"], 0.0)
        self.assertEqual(metrics["average_risk_score"], 2.0)
        self.assertEqual(metrics["overall_route_risk"], RISK_MODERATE)
        self.assertFalse(metrics["has_no_travel"])


class RecommendationEngineTests(SimpleTestCase):
    def test_lexicographical_priority_safety_beats_duration(self):
        # Route 1 is fastest (2h) but has 10 Severe miles.
        # Route 2 is slower (3h) with 0 Severe miles and 20 High miles.
        # Route 3 is slowest (3.5h) with 0 Severe miles and 5 High miles -> MUST WIN.
        routes = [
            {
                "route_id": "route-1",
                "route_name": "Fast Severe",
                "severe_risk_miles": 10.0,
                "high_risk_miles": 0.0,
                "average_risk_score": 1.3,
                "duration_seconds": 7200,
                "has_no_travel": False,
                "no_travel_risk_miles": 0.0,
                "no_travel_checkpoint_count": 0,
            },
            {
                "route_id": "route-2",
                "route_name": "Medium High",
                "severe_risk_miles": 0.0,
                "high_risk_miles": 20.0,
                "average_risk_score": 1.6,
                "duration_seconds": 10800,
                "has_no_travel": False,
                "no_travel_risk_miles": 0.0,
                "no_travel_checkpoint_count": 0,
            },
            {
                "route_id": "route-3",
                "route_name": "Safest Corridor",
                "severe_risk_miles": 0.0,
                "high_risk_miles": 5.0,
                "average_risk_score": 1.8,
                "duration_seconds": 12600,
                "has_no_travel": False,
                "no_travel_risk_miles": 0.0,
                "no_travel_checkpoint_count": 0,
            },
        ]
        rec = recommend_route(routes)
        self.assertFalse(rec["all_routes_unsafe"])
        self.assertEqual(rec["recommended_route_id"], "route-3")

    def test_tie_breaks_by_avg_risk_then_duration(self):
        routes = [
            {
                "route_id": "route-1",
                "route_name": "Route A",
                "severe_risk_miles": 0.0,
                "high_risk_miles": 10.0,
                "average_risk_score": 1.75,
                "duration_seconds": 7000,
                "has_no_travel": False,
                "no_travel_risk_miles": 0.0,
                "no_travel_checkpoint_count": 0,
            },
            {
                "route_id": "route-2",
                "route_name": "Route B",
                "severe_risk_miles": 0.0,
                "high_risk_miles": 10.0,
                "average_risk_score": 1.40,
                "duration_seconds": 9000,
                "has_no_travel": False,
                "no_travel_risk_miles": 0.0,
                "no_travel_checkpoint_count": 0,
            },
        ]
        rec = recommend_route(routes)
        self.assertEqual(rec["recommended_route_id"], "route-2")

    def test_no_travel_route_excluded_when_safe_exists(self):
        routes = [
            {
                "route_id": "route-1",
                "route_name": "No Travel Route",
                "severe_risk_miles": 0.0,
                "high_risk_miles": 0.0,
                "average_risk_score": 1.2,
                "duration_seconds": 5000,
                "has_no_travel": True,
                "no_travel_risk_miles": 10.0,
                "no_travel_checkpoint_count": 1,
            },
            {
                "route_id": "route-2",
                "route_name": "Safe Longer Route",
                "severe_risk_miles": 5.0,
                "high_risk_miles": 15.0,
                "average_risk_score": 2.1,
                "duration_seconds": 10000,
                "has_no_travel": False,
                "no_travel_risk_miles": 0.0,
                "no_travel_checkpoint_count": 0,
            },
        ]
        rec = recommend_route(routes)
        self.assertFalse(rec["all_routes_unsafe"])
        self.assertEqual(rec["recommended_route_id"], "route-2")

    def test_all_routes_no_travel_does_not_recommend_any(self):
        routes = [
            {
                "route_id": f"route-{i}",
                "route_name": f"Unsafe {i}",
                "severe_risk_miles": 10.0,
                "high_risk_miles": 10.0,
                "average_risk_score": 3.5,
                "duration_seconds": 8000,
                "has_no_travel": True,
                "no_travel_risk_miles": 25.0,
                "no_travel_checkpoint_count": 1,
            }
            for i in (1, 2, 3)
        ]
        rec = recommend_route(routes)
        self.assertTrue(rec["all_routes_unsafe"])
        self.assertIsNone(rec["recommended_route_id"])
        self.assertEqual(rec["status"], "all_unsafe")


class NoTravelAndLoadVerificationTests(SimpleTestCase):
    """Dedicated verification of exact No Travel and truck load restriction scenarios."""

    def test_exact_wind_and_truck_load_scenarios(self):
        scenarios = [
            # (wind_mph, truck_load_lb, expected_overall_risk, expected_score, expect_restriction)
            (55.0, 20000.0, RISK_NO_TRAVEL, 5, True),
            (50.0, 30000.0, RISK_SEVERE, 4, False),
            (50.0, 30001.0, RISK_NO_TRAVEL, 5, True),
            (40.0, 40000.0, RISK_HIGH, 3, False),
            (40.0, 40001.0, RISK_SEVERE, 4, True),
        ]
        for wind_mph, load_lb, expected_risk, expected_score, expect_restriction in scenarios:
            with self.subTest(wind_mph=wind_mph, truck_load_lb=load_lb):
                res = evaluate_checkpoint_risk(
                    wind_mph=wind_mph,
                    rain_in_hr=0.0,
                    snow_in_hr=0.0,
                    truck_load_lb=load_lb,
                )
                self.assertEqual(res["overall_risk"], expected_risk)
                self.assertEqual(res["risk_score"], expected_score)
                self.assertEqual(bool(res["load_restrictions"]), expect_restriction)

    def test_rainfall_and_snowfall_no_travel_thresholds(self):
        # Rainfall: <= 1.00 in/hr is Severe; > 1.00 in/hr is No Travel
        rain_at_boundary = evaluate_checkpoint_risk(0.0, 1.00, 0.0, truck_load_lb=20000.0)
        self.assertEqual(rain_at_boundary["rain_risk"], RISK_SEVERE)
        self.assertEqual(rain_at_boundary["overall_risk"], RISK_SEVERE)

        for rain_val in (1.01, 1.25):
            with self.subTest(rain_in_hr=rain_val):
                res = evaluate_checkpoint_risk(0.0, rain_val, 0.0, truck_load_lb=20000.0)
                self.assertEqual(res["rain_risk"], RISK_NO_TRAVEL)
                self.assertEqual(res["overall_risk"], RISK_NO_TRAVEL)
                self.assertEqual(res["risk_score"], 5)

        # Snowfall: <= 3.0 in/hr is Severe; > 3.0 in/hr is No Travel
        snow_at_boundary = evaluate_checkpoint_risk(0.0, 0.0, 3.0, truck_load_lb=20000.0)
        self.assertEqual(snow_at_boundary["snow_risk"], RISK_SEVERE)
        self.assertEqual(snow_at_boundary["overall_risk"], RISK_SEVERE)

        for snow_val in (3.01, 3.50):
            with self.subTest(snow_in_hr=snow_val):
                res = evaluate_checkpoint_risk(0.0, 0.0, snow_val, truck_load_lb=20000.0)
                self.assertEqual(res["snow_risk"], RISK_NO_TRAVEL)
                self.assertEqual(res["overall_risk"], RISK_NO_TRAVEL)
                self.assertEqual(res["risk_score"], 5)

    def _build_evaluated_route(
        self,
        route_id: str,
        route_name: str,
        duration_seconds: float,
        checkpoint_weather: list[tuple[float, float, float, float]],
        truck_load_lb: float,
    ) -> dict:
        evaluated_cps = []
        for dist_mi, wind, rain, snow in checkpoint_weather:
            risk = evaluate_checkpoint_risk(wind, rain, snow, truck_load_lb=truck_load_lb)
            evaluated_cps.append({"distance_miles": dist_mi, **risk})
        metrics = calculate_route_risk(
            evaluated_cps,
            total_distance_miles=checkpoint_weather[-1][0],
            duration_seconds=duration_seconds,
        )
        return {
            "route_id": route_id,
            "route_name": route_name,
            **metrics,
        }

    def test_route_recommendation_excludes_no_travel_route_over_safe_routes(self):
        # Load = 30,001 lb: Route 1 hits 50 mph wind -> No Travel despite being fastest.
        # Route 2 hits 40 mph wind (High), Route 3 hits 30 mph wind (Moderate).
        load_lb = 30001.0
        routes = [
            self._build_evaluated_route(
                "route-1",
                "Route 1 (Fastest, Load-Restricted)",
                duration_seconds=5400,
                checkpoint_weather=[(0.0, 15.0, 0.0, 0.0), (50.0, 50.0, 0.0, 0.0), (100.0, 15.0, 0.0, 0.0)],
                truck_load_lb=load_lb,
            ),
            self._build_evaluated_route(
                "route-2",
                "Route 2 (Passable High)",
                duration_seconds=7200,
                checkpoint_weather=[(0.0, 15.0, 0.0, 0.0), (55.0, 40.0, 0.0, 0.0), (110.0, 15.0, 0.0, 0.0)],
                truck_load_lb=load_lb,
            ),
            self._build_evaluated_route(
                "route-3",
                "Route 3 (Passable Moderate)",
                duration_seconds=9000,
                checkpoint_weather=[(0.0, 15.0, 0.0, 0.0), (60.0, 30.0, 0.0, 0.0), (120.0, 15.0, 0.0, 0.0)],
                truck_load_lb=load_lb,
            ),
        ]
        self.assertTrue(routes[0]["has_no_travel"])
        self.assertFalse(routes[1]["has_no_travel"])
        self.assertFalse(routes[2]["has_no_travel"])

        rec = recommend_route(routes)
        self.assertFalse(rec["all_routes_unsafe"])
        self.assertEqual(rec["status"], "recommended")
        self.assertNotEqual(rec["recommended_route_id"], "route-1")
        self.assertEqual(rec["recommended_route_id"], "route-3")

    def test_all_three_routes_no_travel_reports_no_safe_route_available(self):
        # Route 1: Wind 55 mph (No Travel for 20,000 lb)
        # Route 2: Rain 1.05 in/hr (No Travel)
        # Route 3: Snow 3.10 in/hr (No Travel)
        load_lb = 20000.0
        routes = [
            self._build_evaluated_route(
                "route-1",
                "Route 1 (High Wind)",
                duration_seconds=6000,
                checkpoint_weather=[(0.0, 20.0, 0.0, 0.0), (50.0, 55.0, 0.0, 0.0), (100.0, 20.0, 0.0, 0.0)],
                truck_load_lb=load_lb,
            ),
            self._build_evaluated_route(
                "route-2",
                "Route 2 (Extreme Rain)",
                duration_seconds=6600,
                checkpoint_weather=[(0.0, 15.0, 0.0, 0.0), (50.0, 15.0, 1.05, 0.0), (100.0, 15.0, 0.0, 0.0)],
                truck_load_lb=load_lb,
            ),
            self._build_evaluated_route(
                "route-3",
                "Route 3 (Extreme Snow)",
                duration_seconds=7200,
                checkpoint_weather=[(0.0, 15.0, 0.0, 0.0), (50.0, 15.0, 0.0, 3.10), (100.0, 15.0, 0.0, 0.0)],
                truck_load_lb=load_lb,
            ),
        ]
        self.assertTrue(all(r["has_no_travel"] for r in routes))

        rec = recommend_route(routes)
        self.assertTrue(rec["all_routes_unsafe"])
        self.assertEqual(rec["status"], "all_unsafe")
        self.assertIsNone(rec["recommended_route_id"])
        self.assertIsNone(rec["recommended_route_name"])
        self.assertIn("no route is currently safe", rec["reason"].lower())
        self.assertEqual(len(rec["comparisons"]), 3)
