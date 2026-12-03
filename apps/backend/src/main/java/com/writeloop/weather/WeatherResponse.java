package com.writeloop.weather;

import java.time.OffsetDateTime;

public record WeatherResponse(WeatherCondition condition, String city, double temperatureC,
                              int humidityPercent, double precipitationMm, double windSpeedMs,
                              boolean recentRainEnded, OffsetDateTime observedAt, OffsetDateTime fetchedAt,
                              boolean stale, String source) {}
