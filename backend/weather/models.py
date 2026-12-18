from django.db import models


class WeatherObservation(models.Model):
    """Cached hourly weather observation keyed by rounded coordinates and UTC hour."""

    lat_rounded = models.FloatField(db_index=True)
    lon_rounded = models.FloatField(db_index=True)
    forecast_hour = models.DateTimeField(db_index=True)
    wind_speed_mph = models.FloatField(null=True, blank=True)
    rainfall_in_hr = models.FloatField(null=True, blank=True)
    snowfall_in_hr = models.FloatField(null=True, blank=True)
    temperature_f = models.FloatField(null=True, blank=True)
    weather_code = models.IntegerField(null=True, blank=True)
    weather_condition = models.CharField(max_length=120, default="Unknown")
    data_source = models.CharField(max_length=32, default="open-meteo")
    fetched_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("lat_rounded", "lon_rounded", "forecast_hour", "data_source")
        ordering = ["forecast_hour"]

    def __str__(self) -> str:
        return (
            f"({self.lat_rounded}, {self.lon_rounded}) @ {self.forecast_hour.isoformat()} "
            f"[{self.data_source}]"
        )
