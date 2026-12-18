from rest_framework import serializers


class CheckpointInputSerializer(serializers.Serializer):
    checkpoint_number = serializers.IntegerField(min_value=1, required=False)
    lat = serializers.FloatField(min_value=-90.0, max_value=90.0)
    lon = serializers.FloatField(min_value=-180.0, max_value=180.0)
    eta_iso = serializers.DateTimeField()
    distance_miles = serializers.FloatField(min_value=0.0, required=False, default=0.0)


class CheckpointWeatherRequestSerializer(serializers.Serializer):
    checkpoints = CheckpointInputSerializer(many=True, min_length=1)
    truck_load_lb = serializers.FloatField(min_value=0.0, max_value=200000.0, default=35000.0)
    demo_mode = serializers.BooleanField(required=False, default=False)
