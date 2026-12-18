from django.db import models
from weather.models import WeatherObservation


class RouteSearch(models.Model):
    """Stores a user's truck route evaluation request and recommendation summary."""

    origin_name = models.CharField(max_length=255)
    origin_lat = models.FloatField()
    origin_lon = models.FloatField()
    destination_name = models.CharField(max_length=255)
    destination_lat = models.FloatField()
    destination_lon = models.FloatField()
    departure_time = models.DateTimeField()
    truck_load_lb = models.FloatField()
    checkpoint_interval_miles = models.IntegerField()
    recommended_route_name = models.CharField(max_length=255, null=True, blank=True)
    all_routes_unsafe = models.BooleanField(default=False)
    recommendation_reason = models.TextField(blank=True, default="")
    data_source = models.CharField(max_length=64, default="live")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.origin_name} -> {self.destination_name} ({self.created_at:%Y-%m-%d %H:%M})"


class RouteOption(models.Model):
    """Stores one of the 3 alternative routes evaluated for a RouteSearch."""

    search = models.ForeignKey(
        RouteSearch, on_delete=models.CASCADE, related_name="route_options"
    )
    route_id = models.CharField(max_length=64)
    route_name = models.CharField(max_length=255)
    total_distance_miles = models.FloatField()
    duration_seconds = models.FloatField()
    geometry_json = models.JSONField(default=list)
    low_risk_miles = models.FloatField(default=0.0)
    moderate_risk_miles = models.FloatField(default=0.0)
    high_risk_miles = models.FloatField(default=0.0)
    severe_risk_miles = models.FloatField(default=0.0)
    no_travel_risk_miles = models.FloatField(default=0.0)
    average_risk_score = models.FloatField(null=True, blank=True)
    overall_route_risk = models.CharField(max_length=32, default="Unknown")
    has_no_travel = models.BooleanField(default=False)
    is_recommended = models.BooleanField(default=False)

    class Meta:
        ordering = ["id"]

    def __str__(self) -> str:
        return f"{self.route_name} ({self.total_distance_miles:.1f} mi)"


class Checkpoint(models.Model):
    """Stores an evaluated distance checkpoint along a RouteOption."""

    route_option = models.ForeignKey(
        RouteOption, on_delete=models.CASCADE, related_name="checkpoints"
    )
    checkpoint_number = models.IntegerField()
    lat = models.FloatField()
    lon = models.FloatField()
    distance_miles = models.FloatField()
    segment_miles = models.FloatField(default=0.0)
    eta = models.DateTimeField()
    weather_observation = models.ForeignKey(
        WeatherObservation,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="checkpoints",
    )
    wind_risk = models.CharField(max_length=32, default="Unknown")
    rain_risk = models.CharField(max_length=32, default="Unknown")
    snow_risk = models.CharField(max_length=32, default="Unknown")
    overall_risk = models.CharField(max_length=32, default="Unknown")
    risk_score = models.IntegerField(null=True, blank=True)
    load_restrictions = models.JSONField(default=list)

    class Meta:
        ordering = ["checkpoint_number"]

    def __str__(self) -> str:
        return f"CP#{self.checkpoint_number} ({self.distance_miles:.1f} mi) - {self.overall_risk}"
