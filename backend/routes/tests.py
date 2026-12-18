from datetime import datetime, timezone as dt_timezone
from unittest.mock import patch

from django.test import TestCase
from rest_framework.test import APIClient

from .models import Checkpoint, RouteOption, RouteSearch


class RouteAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()

    def test_health_endpoint(self):
        resp = self.client.get("/api/health/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()["status"], "healthy")

    def test_generate_routes_validation_rejects_bad_interval(self):
        resp = self.client.post(
            "/api/routes/generate/",
            {
                "origin": {"name": "Chicago, IL", "lat": 41.88, "lon": -87.63},
                "destination": {"name": "Des Moines, IA", "lat": 41.59, "lon": -93.62},
                "departure_time": datetime.now(dt_timezone.utc).isoformat(),
                "truck_load_lb": 35000,
                "checkpoint_interval_miles": 15,  # invalid: only 10, 25, 50 allowed
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 400)

    def test_generate_routes_demo_mode_persists_models_and_returns_3_routes(self):
        dep = datetime.now(dt_timezone.utc).replace(minute=0, second=0, microsecond=0)
        resp = self.client.post(
            "/api/routes/generate/",
            {
                "origin": {"name": "Chicago, Illinois", "lat": 41.8781, "lon": -87.6298},
                "destination": {"name": "Des Moines, Iowa", "lat": 41.5868, "lon": -93.6250},
                "departure_time": dep.isoformat(),
                "truck_load_lb": 38000,
                "checkpoint_interval_miles": 50,
                "demo_mode": True,
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertTrue(data["is_mock_data"])
        self.assertEqual(len(data["routes"]), 3)
        self.assertIn("recommendation", data)
        self.assertIn("forecast_series_by_coord", data)
        self.assertEqual(RouteSearch.objects.count(), 1)
        self.assertEqual(RouteOption.objects.count(), 3)
        self.assertGreater(Checkpoint.objects.count(), 6)

        # History endpoint should return the saved search
        hist = self.client.get("/api/routes/history/")
        self.assertEqual(hist.status_code, 200)
        self.assertEqual(len(hist.json()["history"]), 1)

    @patch("routes.services.fetch_open_meteo_forecasts")
    @patch("routes.services.generate_three_routes")
    def test_generate_routes_with_mocked_live_apis(self, mock_routing, mock_weather):
        dep = datetime(2026, 12, 16, 15, 0, tzinfo=dt_timezone.utc)
        mock_routing.return_value = {
            "data_source": "osrm",
            "is_mock_data": False,
            "routes": [
                {
                    "route_id": f"route-{i}",
                    "route_name": f"Route {i}",
                    "provider": "osrm",
                    "total_distance_miles": 50.0 + i * 5.0,
                    "duration_seconds": 3600.0 + i * 300.0,
                    "geometry": [[41.88, -87.63], [41.88 + 0.1 * i, -88.10], [41.88, -88.60]],
                }
                for i in (1, 2, 3)
            ],
        }
        mock_weather.return_value = {
            "status": "ok",
            "data_source": "open-meteo",
            "is_mock_data": False,
            "error": None,
            "forecasts_by_coord": {
                "41.88,-87.63": {
                    "2026-12-16T15:00Z": {
                        "time_iso": "2026-12-16T15:00Z",
                        "wind_speed_mph": 15.0,
                        "rainfall_in_hr": 0.0,
                        "snowfall_in_hr": 0.0,
                        "temperature_f": 45.0,
                        "weather_code": 1,
                        "weather_condition": "Mainly clear",
                    }
                }
            },
        }

        resp = self.client.post(
            "/api/routes/generate/",
            {
                "origin": {"name": "Origin City", "lat": 41.88, "lon": -87.63},
                "destination": {"name": "Dest City", "lat": 41.88, "lon": -88.60},
                "departure_time": dep.isoformat(),
                "truck_load_lb": 25000,
                "checkpoint_interval_miles": 25,
                "demo_mode": False,
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertFalse(body["is_mock_data"])
        self.assertEqual(body["routing_source"], "osrm")
        self.assertEqual(body["weather_source"], "open-meteo")
        self.assertEqual(len(body["routes"]), 3)

    def test_recommend_endpoint(self):
        resp = self.client.post(
            "/api/routes/recommend/",
            {
                "routes": [
                    {
                        "route_id": "route-1",
                        "route_name": "Route 1",
                        "duration_seconds": 3600,
                        "severe_risk_miles": 12.0,
                        "high_risk_miles": 0.0,
                        "average_risk_score": 1.8,
                        "has_no_travel": False,
                    },
                    {
                        "route_id": "route-2",
                        "route_name": "Route 2",
                        "duration_seconds": 4200,
                        "severe_risk_miles": 0.0,
                        "high_risk_miles": 8.0,
                        "average_risk_score": 1.4,
                        "has_no_travel": False,
                    },
                ]
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()["recommended_route_id"], "route-2")

    def _post_three_routes_with_weather(
        self,
        route_mid_weather: dict[str, tuple[float, float, float]],
        truck_load_lb: float,
    ):
        from weather.open_meteo import coord_key

        dep = datetime(2026, 12, 18, 12, 0, tzinfo=dt_timezone.utc)
        # Well-separated midpoint latitudes so sampled intermediate checkpoints map cleanly per route
        route_midpoints = {
            "route-1": (42.50, -88.10),
            "route-2": (41.88, -88.10),
            "route-3": (41.20, -88.10),
        }
        routing_payload = {
            "data_source": "osrm",
            "is_mock_data": False,
            "routes": [
                {
                    "route_id": rid,
                    "route_name": f"Route {idx}",
                    "provider": "osrm",
                    "total_distance_miles": 60.0 + idx * 5.0,
                    "duration_seconds": 3600.0 + idx * 300.0,
                    "geometry": [[41.88, -87.63], [mid[0], mid[1]], [41.88, -88.60]],
                }
                for idx, (rid, mid) in enumerate(route_midpoints.items(), start=1)
            ],
        }

        def make_obs(hour_iso: str, wind: float, rain: float, snow: float) -> dict:
            return {
                "time_iso": hour_iso,
                "wind_speed_mph": wind,
                "rainfall_in_hr": rain,
                "snowfall_in_hr": snow,
                "temperature_f": 32.0,
                "weather_code": 3,
                "weather_condition": "Overcast",
            }

        def fake_fetch(coords, start_dt, end_dt, persist_to_db=True):
            forecasts = {}
            for lat, lon in coords:
                # Endpoints get calm weather; intermediate points get their route's weather
                if -88.45 < lon < -87.75:
                    if lat > 42.10:
                        wind, rain, snow = route_mid_weather["route-1"]
                    elif lat < 41.70:
                        wind, rain, snow = route_mid_weather["route-3"]
                    else:
                        wind, rain, snow = route_mid_weather["route-2"]
                else:
                    wind, rain, snow = (10.0, 0.0, 0.0)

                forecasts[coord_key(lat, lon)] = {
                    f"2026-12-18T{h:02d}:00Z": make_obs(f"2026-12-18T{h:02d}:00Z", wind, rain, snow)
                    for h in range(12, 16)
                }
            return {
                "status": "ok",
                "data_source": "open-meteo",
                "is_mock_data": False,
                "error": None,
                "forecasts_by_coord": forecasts,
            }

        with (
            patch("routes.services.generate_three_routes", return_value=routing_payload),
            patch("routes.services.fetch_open_meteo_forecasts", side_effect=fake_fetch),
        ):
            return self.client.post(
                "/api/routes/generate/",
                {
                    "origin": {"name": "Origin City", "lat": 41.88, "lon": -87.63},
                    "destination": {"name": "Dest City", "lat": 41.88, "lon": -88.60},
                    "departure_time": dep.isoformat(),
                    "truck_load_lb": truck_load_lb,
                    "checkpoint_interval_miles": 25,
                    "demo_mode": False,
                },
                format="json",
            )

    def test_generate_excludes_no_travel_route_when_safe_route_exists(self):
        # Route 1 hits 50 mph wind with 30,001 lb load -> No Travel; Route 2 & 3 are safe
        resp = self._post_three_routes_with_weather(
            route_mid_weather={
                "route-1": (50.0, 0.0, 0.0),
                "route-2": (30.0, 0.0, 0.0),
                "route-3": (15.0, 0.0, 0.0),
            },
            truck_load_lb=30001.0,
        )
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        rec = body["recommendation"]
        self.assertFalse(rec["all_routes_unsafe"])
        self.assertEqual(rec["status"], "recommended")
        self.assertNotEqual(rec["recommended_route_id"], "route-1")
        self.assertEqual(rec["recommended_route_id"], "route-3")

        routes_by_id = {r["route_id"]: r for r in body["routes"]}
        self.assertTrue(routes_by_id["route-1"]["has_no_travel"])
        self.assertFalse(routes_by_id["route-1"]["is_recommended"])
        self.assertTrue(routes_by_id["route-3"]["is_recommended"])

    def test_generate_all_three_routes_no_travel_reports_no_safe_route(self):
        # All 3 routes encounter No Travel (wind >= 55, rain > 1.00, snow > 3.0)
        resp = self._post_three_routes_with_weather(
            route_mid_weather={
                "route-1": (55.0, 0.0, 0.0),
                "route-2": (10.0, 1.05, 0.0),
                "route-3": (10.0, 0.0, 3.1),
            },
            truck_load_lb=20000.0,
        )
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        rec = body["recommendation"]
        self.assertTrue(rec["all_routes_unsafe"])
        self.assertEqual(rec["status"], "all_unsafe")
        self.assertIsNone(rec["recommended_route_id"])
        self.assertIsNone(rec["recommended_route_name"])
        self.assertIn("no route is currently safe", rec["reason"].lower())
        self.assertTrue(all(r["has_no_travel"] and not r["is_recommended"] for r in body["routes"]))
        self.assertTrue(RouteSearch.objects.filter(id=body["search_id"], all_routes_unsafe=True).exists())


class DeploymentConfigTests(TestCase):
    """Regression checks for production deployment, security, and Render blueprint."""

    def test_production_settings_require_secret_key_and_enable_https_headers(self):
        import importlib
        import os
        from unittest.mock import patch
        from django.core.exceptions import ImproperlyConfigured
        import config.settings as settings_mod

        try:
            with patch.dict(
                os.environ,
                {"DJANGO_DEBUG": "False", "DJANGO_SECRET_KEY": ""},
                clear=False,
            ):
                with self.assertRaises(ImproperlyConfigured):
                    importlib.reload(settings_mod)

            with patch.dict(
                os.environ,
                {
                    "DJANGO_DEBUG": "False",
                    "DJANGO_SECRET_KEY": "a" * 60,
                    "DJANGO_ALLOWED_HOSTS": "api.example.com",
                    "CORS_ALLOWED_ORIGINS": "https://app.example.com",
                },
                clear=False,
            ):
                reloaded = importlib.reload(settings_mod)
                self.assertFalse(reloaded.DEBUG)
                self.assertFalse(reloaded.CORS_ALLOW_ALL_ORIGINS)
                self.assertEqual(reloaded.CORS_ALLOWED_ORIGINS, ["https://app.example.com"])
                self.assertEqual(reloaded.CSRF_TRUSTED_ORIGINS, ["https://app.example.com"])
                self.assertEqual(
                    reloaded.SECURE_PROXY_SSL_HEADER, ("HTTP_X_FORWARDED_PROTO", "https")
                )
                self.assertTrue(reloaded.SESSION_COOKIE_SECURE)
                self.assertTrue(reloaded.CSRF_COOKIE_SECURE)
                self.assertTrue(reloaded.SECURE_SSL_REDIRECT)
                self.assertGreaterEqual(reloaded.SECURE_HSTS_SECONDS, 31536000)
        finally:
            importlib.reload(settings_mod)

    def test_render_blueprint_and_build_script_production_readiness(self):
        from pathlib import Path

        repo_root = Path(__file__).resolve().parent.parent.parent
        render_yaml = (repo_root / "render.yaml").read_text(encoding="utf-8")
        build_sh = (repo_root / "backend" / "build.sh").read_text(encoding="utf-8")
        requirements = (repo_root / "backend" / "requirements.txt").read_text(encoding="utf-8")

        self.assertNotIn("your-vercel-app", render_yaml)
        self.assertIn("bash build.sh", render_yaml)
        self.assertIn("DATABASE_URL", render_yaml)
        self.assertIn("CORS_ALLOWED_ORIGINS", render_yaml)
        self.assertIn("migrate --no-input", build_sh)
        self.assertIn("psycopg2-binary", requirements)
