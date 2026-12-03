package com.writeloop.weather;

import java.time.Instant;

record WeatherReading(WeatherCondition condition, double temperatureC, int humidityPercent,
                      double precipitationMm, double windSpeedMs, Instant observedAt) {}
