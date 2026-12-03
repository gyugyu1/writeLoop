package com.writeloop.weather;

public enum WeatherCondition {
    CLEAR, PARTLY_CLOUDY, OVERCAST, FOG, RAIN, THUNDERSTORM, SNOW;

    boolean isRain() {
        return this == RAIN || this == THUNDERSTORM;
    }

    boolean isDry() {
        return !isRain() && this != SNOW;
    }
}
