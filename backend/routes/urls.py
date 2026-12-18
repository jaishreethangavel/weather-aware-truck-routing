from django.urls import path
from .views import (
    HealthCheckView,
    LocationSearchView,
    RouteGenerateView,
    RouteHistoryView,
    RouteRecommendView,
)

urlpatterns = [
    path("health/", HealthCheckView.as_view(), name="health-check"),
    path("locations/search/", LocationSearchView.as_view(), name="location-search"),
    path("routes/generate/", RouteGenerateView.as_view(), name="routes-generate"),
    path("routes/recommend/", RouteRecommendView.as_view(), name="routes-recommend"),
    path("routes/history/", RouteHistoryView.as_view(), name="routes-history"),
]
