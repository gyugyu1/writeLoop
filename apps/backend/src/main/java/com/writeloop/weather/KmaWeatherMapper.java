package com.writeloop.weather;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class KmaWeatherMapper {
    private static final Pattern PRECIPITATION = Pattern.compile(
            "(\\d+(?:\\.\\d+)?)(?:\\s*~\\s*\\d+(?:\\.\\d+)?)?\\s*(?:mm)?\\s*(이상|미만)?");

    static double precipitationMm(String value) {
        if ("강수없음".equals(value.strip())) {
            return 0;
        }
        Matcher match = PRECIPITATION.matcher(value.strip());
        if (!match.matches()) {
            throw new IllegalArgumentException("Invalid KMA precipitation");
        }
        double bound = Double.parseDouble(match.group(1));
        if (!Double.isFinite(bound)) {
            throw new IllegalArgumentException("Invalid KMA precipitation");
        }
        // 구간은 하한을, 미만은 0과 상한의 중간값을 대표값으로 쓴다.
        return "미만".equals(match.group(2)) ? bound / 2 : bound;
    }

    static WeatherCondition condition(int pty, double temperature, double rain, int humidity,
                               double wind, int sky, double lightning) {
        return switch (pty) {
            case 3, 7 -> WeatherCondition.SNOW;
            case 2, 6 -> temperature <= 1.0 ? WeatherCondition.SNOW : WeatherCondition.RAIN;
            case 1, 5 -> lightning > 0 || rain >= 15.0 ? WeatherCondition.THUNDERSTORM : WeatherCondition.RAIN;
            case 0 -> {
                if (lightning > 0) yield WeatherCondition.THUNDERSTORM;
                if (humidity >= 92 && wind <= 2.5) yield WeatherCondition.FOG;
                yield switch (sky) {
                    case 4 -> WeatherCondition.OVERCAST;
                    case 3 -> WeatherCondition.PARTLY_CLOUDY;
                    case 1 -> WeatherCondition.CLEAR;
                    default -> throw new IllegalArgumentException("Invalid KMA sky");
                };
            }
            default -> throw new IllegalArgumentException("Invalid KMA precipitation type");
        };
    }
}
