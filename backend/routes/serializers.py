from rest_framework import serializers


class LocationInputSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=255)
    lat = serializers.FloatField(min_value=-90.0, max_value=90.0, required=False, allow_null=True)
    lon = serializers.FloatField(min_value=-180.0, max_value=180.0, required=False, allow_null=True)


class RouteGenerateRequestSerializer(serializers.Serializer):
    origin = LocationInputSerializer()
    destination = LocationInputSerializer()
    departure_time = serializers.DateTimeField()
    truck_load_lb = serializers.FloatField(min_value=0.0, max_value=200000.0)
    checkpoint_interval_miles = serializers.ChoiceField(choices=[10, 25, 50])
    demo_mode = serializers.BooleanField(required=False, default=False)

    def validate(self, attrs):
        origin = attrs["origin"]
        dest = attrs["destination"]
        if (
            origin.get("lat") is not None
            and dest.get("lat") is not None
            and abs(origin["lat"] - dest["lat"]) < 1e-4
            and abs(origin["lon"] - dest["lon"]) < 1e-4
        ):
            raise serializers.ValidationError(
                "Origin and destination cannot be the exact same location."
            )
        return attrs


class RouteRecommendInputSerializer(serializers.Serializer):
    route_id = serializers.CharField(max_length=64)
    route_name = serializers.CharField(max_length=255)
    duration_seconds = serializers.FloatField(min_value=0.0)
    severe_risk_miles = serializers.FloatField(min_value=0.0)
    high_risk_miles = serializers.FloatField(min_value=0.0)
    average_risk_score = serializers.FloatField(min_value=1.0, max_value=5.0, allow_null=True)
    has_no_travel = serializers.BooleanField(default=False)
    no_travel_risk_miles = serializers.FloatField(min_value=0.0, required=False, default=0.0)
    no_travel_checkpoint_count = serializers.IntegerField(min_value=0, required=False, default=0)


class RouteRecommendRequestSerializer(serializers.Serializer):
    routes = RouteRecommendInputSerializer(many=True, min_length=1)
