from django.urls import path
from .views import CheckpointWeatherView

urlpatterns = [
    path("checkpoints/", CheckpointWeatherView.as_view(), name="weather-checkpoints"),
]
