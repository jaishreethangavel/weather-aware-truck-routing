from datetime import datetime, timezone as dt_timezone
from django.conf import settings
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from risk_engine.classifier import evaluate_checkpoint_risk
from .open_meteo import (
    coord_key,
    fetch_open_meteo_forecasts,
    generate_demo_forecasts,
    lookup_hour_weather,
)
from .serializers import CheckpointWeatherRequestSerializer


class CheckpointWeatherView(APIView):
    """POST /api/weather/checkpoints/ - Retrieve and classify weather for checkpoints."""

    def post(self, request):
        serializer = CheckpointWeatherRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {"error": "Invalid checkpoint weather request.", "details": serializer.errors},
                status=status.HTTP_400_BAD_REQUEST,
            )

        data = serializer.validated_data
        checkpoints = data["checkpoints"]
        truck_load_lb = float(data["truck_load_lb"])
        demo_mode = bool(data.get("demo_mode", False)) or getattr(
            settings, "FORCE_DEMO_MODE", False
        )

        etas = [
            cp["eta_iso"].astimezone(dt_timezone.utc)
            if cp["eta_iso"].tzinfo
            else cp["eta_iso"].replace(tzinfo=dt_timezone.utc)
            for cp in checkpoints
        ]
        start_dt = min(etas)
        end_dt = max(etas)

        if demo_mode:
            weather_res = generate_demo_forecasts(
                route_profiles=[{"checkpoints": checkpoints}],
                start_dt=start_dt,
                total_hours=max(48, int((end_dt - start_dt).total_seconds() // 3600) + 2),
            )
        else:
            coords = [(cp["lat"], cp["lon"]) for cp in checkpoints]
            weather_res = fetch_open_meteo_forecasts(
                coords=coords,
                start_dt=start_dt,
                end_dt=end_dt,
            )

        forecasts_by_coord = weather_res["forecasts_by_coord"]
        enriched = []
        for idx, (cp, eta_dt) in enumerate(zip(checkpoints, etas), start=1):
            wx = lookup_hour_weather(forecasts_by_coord, cp["lat"], cp["lon"], eta_dt)
            risk = evaluate_checkpoint_risk(
                wind_mph=wx["wind_speed_mph"],
                rain_in_hr=wx["rainfall_in_hr"],
                snow_in_hr=wx["snowfall_in_hr"],
                truck_load_lb=truck_load_lb,
            )
            enriched.append(
                {
                    "checkpoint_number": cp.get("checkpoint_number", idx),
                    "lat": cp["lat"],
                    "lon": cp["lon"],
                    "coord_key": coord_key(cp["lat"], cp["lon"]),
                    "distance_miles": cp.get("distance_miles", 0.0),
                    "eta_iso": eta_dt.isoformat(),
                    **wx,
                    **risk,
                }
            )

        return Response(
            {
                "status": weather_res["status"],
                "data_source": weather_res["data_source"],
                "is_mock_data": weather_res["is_mock_data"],
                "error": weather_res["error"],
                "checkpoints": enriched,
            },
            status=status.HTTP_200_OK,
        )
