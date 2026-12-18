from datetime import datetime, timedelta, timezone as dt_timezone
from unittest.mock import MagicMock, patch

import requests
from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from .open_meteo import fetch_open_meteo_forecasts


class OpenMeteoWeatherTests(TestCase):
    def setUp(self):
        cache.clear()

    @patch("weather.open_meteo.requests.get")
    def test_fetch_and_cache_deduplicates_coordinates(self, mock_get):
        now = datetime.now(dt_timezone.utc).replace(minute=0, second=0, microsecond=0)
        hour_str = now.strftime("%Y-%m-%dT%H:00")

        mock_resp = MagicMock()
        mock_resp.raise_for_status.return_value = None
        mock_resp.json.return_value = {
            "hourly": {
                "time": [hour_str],
                "wind_speed_10m": [38.0],
                "rain": [0.15],
                "showers": [0.05],
                "snowfall": [0.0],
                "temperature_2m": [42.0],
                "weather_code": [63],
            }
        }
        mock_get.return_value = mock_resp

        # Two coordinates that round to same 41.88, -87.63
        res1 = fetch_open_meteo_forecasts(
            coords=[(41.881, -87.629), (41.884, -87.631)],
            start_dt=now,
            end_dt=now + timedelta(hours=2),
        )
        self.assertEqual(res1["status"], "ok")
        self.assertEqual(mock_get.call_count, 1)

        # Second call hits cache without another HTTP request
        res2 = fetch_open_meteo_forecasts(
            coords=[(41.881, -87.629)],
            start_dt=now,
            end_dt=now + timedelta(hours=2),
        )
        self.assertEqual(res2["status"], "ok")
        self.assertEqual(mock_get.call_count, 1)

    @patch("weather.open_meteo.requests.get")
    def test_timeout_returns_unavailable_not_fake_data(self, mock_get):
        mock_get.side_effect = requests.Timeout("timed out")
        now = datetime.now(dt_timezone.utc).replace(minute=0, second=0, microsecond=0)

        res = fetch_open_meteo_forecasts(
            coords=[(40.0, -90.0)],
            start_dt=now,
            end_dt=now + timedelta(hours=2),
        )
        self.assertEqual(res["status"], "unavailable")
        self.assertFalse(res["is_mock_data"])
        self.assertIn("timed out", res["error"])


class CheckpointWeatherEndpointTests(TestCase):
    def test_checkpoint_weather_demo_endpoint(self):
        client = APIClient()
        now_iso = datetime.now(dt_timezone.utc).isoformat()
        resp = client.post(
            "/api/weather/checkpoints/",
            {
                "truck_load_lb": 42000,
                "demo_mode": True,
                "checkpoints": [
                    {"checkpoint_number": 1, "lat": 41.88, "lon": -87.63, "eta_iso": now_iso, "distance_miles": 0},
                    {"checkpoint_number": 2, "lat": 41.60, "lon": -90.50, "eta_iso": now_iso, "distance_miles": 25},
                ],
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertTrue(body["is_mock_data"])
        self.assertEqual(len(body["checkpoints"]), 2)
        self.assertIn("overall_risk", body["checkpoints"][0])
