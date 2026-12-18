from django.db import connection
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from risk_engine.recommender import recommend_route
from .geocoding import search_locations
from .models import RouteSearch
from .serializers import RouteGenerateRequestSerializer, RouteRecommendRequestSerializer
from .services import generate_and_evaluate_routes


class HealthCheckView(APIView):
    """GET /api/health/ - Backend & database health check."""

    def get(self, request):
        db_ok = True
        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
        except Exception:
            db_ok = False

        return Response(
            {
                "status": "healthy" if db_ok else "degraded",
                "database": "ok" if db_ok else "error",
                "service": "Spotter Weather-Aware Truck Routing API",
            },
            status=status.HTTP_200_OK if db_ok else status.HTTP_503_SERVICE_UNAVAILABLE,
        )


class LocationSearchView(APIView):
    """GET /api/locations/search/?q=... - Autocomplete location search."""

    def get(self, request):
        query = request.query_params.get("q", "")
        demo_mode = request.query_params.get("demo_mode", "false").lower() == "true"
        if len(query.strip()) < 2:
            return Response(
                {"results": [], "data_source": "none", "is_mock_data": False},
                status=status.HTTP_200_OK,
            )
        result = search_locations(query, demo_mode=demo_mode)
        return Response(result, status=status.HTTP_200_OK)


class RouteGenerateView(APIView):
    """POST /api/routes/generate/ - Generate 3 routes, fetch forecast, evaluate & recommend."""

    def post(self, request):
        serializer = RouteGenerateRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {
                    "error": "Invalid route search parameters.",
                    "details": serializer.errors,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            payload = generate_and_evaluate_routes(serializer.validated_data)
            return Response(payload, status=status.HTTP_200_OK)
        except ValueError as exc:
            return Response(
                {"error": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except RuntimeError as exc:
            return Response(
                {"error": str(exc)},
                status=status.HTTP_502_BAD_GATEWAY,
            )


class RouteRecommendView(APIView):
    """POST /api/routes/recommend/ - Compare evaluated routes and recommend safest."""

    def post(self, request):
        serializer = RouteRecommendRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {
                    "error": "Invalid route recommendation payload.",
                    "details": serializer.errors,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        recommendation = recommend_route(serializer.validated_data["routes"])
        return Response(recommendation, status=status.HTTP_200_OK)


class RouteHistoryView(APIView):
    """GET /api/routes/history/ - Retrieve recent route searches."""

    def get(self, request):
        searches = RouteSearch.objects.prefetch_related("route_options")[:15]
        items = []
        for s in searches:
            items.append(
                {
                    "id": s.id,
                    "origin_name": s.origin_name,
                    "origin_lat": s.origin_lat,
                    "origin_lon": s.origin_lon,
                    "destination_name": s.destination_name,
                    "destination_lat": s.destination_lat,
                    "destination_lon": s.destination_lon,
                    "departure_time": s.departure_time.isoformat(),
                    "truck_load_lb": s.truck_load_lb,
                    "checkpoint_interval_miles": s.checkpoint_interval_miles,
                    "recommended_route_name": s.recommended_route_name,
                    "all_routes_unsafe": s.all_routes_unsafe,
                    "recommendation_reason": s.recommendation_reason,
                    "data_source": s.data_source,
                    "created_at": s.created_at.isoformat(),
                    "routes_summary": [
                        {
                            "route_id": opt.route_id,
                            "route_name": opt.route_name,
                            "total_distance_miles": opt.total_distance_miles,
                            "duration_seconds": opt.duration_seconds,
                            "average_risk_score": opt.average_risk_score,
                            "overall_route_risk": opt.overall_route_risk,
                            "severe_risk_miles": opt.severe_risk_miles,
                            "high_risk_miles": opt.high_risk_miles,
                            "is_recommended": opt.is_recommended,
                        }
                        for opt in s.route_options.all()
                    ],
                }
            )
        return Response({"history": items}, status=status.HTTP_200_OK)
