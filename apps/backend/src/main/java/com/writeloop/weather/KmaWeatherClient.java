package com.writeloop.weather;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.Map;
import java.util.TreeMap;

@Component
class KmaWeatherClient {
    static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("uuuuMMdd");
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HHmm");
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build();
    private final ObjectMapper json;
    private final boolean enabled;
    private final String key;
    private final String baseUrl;
    private final int nx;
    private final int ny;

    KmaWeatherClient(ObjectMapper json, @Value("${app.weather.kma.enabled}") boolean enabled,
                     @Value("${app.weather.kma.service-key}") String key,
                     @Value("${app.weather.kma.base-url}") String baseUrl,
                     @Value("${app.weather.kma.nx}") int nx, @Value("${app.weather.kma.ny}") int ny) {
        this.json = json;
        this.enabled = enabled;
        this.key = key.strip();
        this.baseUrl = baseUrl;
        this.nx = nx;
        this.ny = ny;
    }

    boolean configured() {
        return enabled && !key.isBlank();
    }

    static ZonedDateTime observationBase(Instant now) {
        return now.atZone(SEOUL).minusMinutes(40).truncatedTo(ChronoUnit.HOURS);
    }

    static ZonedDateTime forecastBase(Instant now) {
        return now.atZone(SEOUL).minusMinutes(45).truncatedTo(ChronoUnit.HOURS).withMinute(30);
    }

    WeatherReading fetch(Instant now) throws IOException, InterruptedException {
        ZonedDateTime observedAt = observationBase(now);
        Map<String, String> observed = new HashMap<>();
        for (JsonNode item : items("getUltraSrtNcst", observedAt)) {
            observed.put(item.path("category").asText(), item.path("obsrValue").asText());
        }
        // 카테고리마다 여러 시간대가 온다. 가장 이른 예보 한 시점의 SKY와 LGT만 결합한다.
        var forecasts = new TreeMap<String, Map<String, String>>();
        for (JsonNode item : items("getUltraSrtFcst", forecastBase(now))) {
            String slot = item.path("fcstDate").asText() + item.path("fcstTime").asText();
            forecasts.computeIfAbsent(slot, unused -> new HashMap<>())
                    .put(item.path("category").asText(), item.path("fcstValue").asText());
        }
        Map<String, String> forecast = forecasts.firstEntry().getValue();
        int pty = Integer.parseInt(observed.get("PTY"));
        double temperature = number(observed, "T1H", -100, 100);
        int humidity = Integer.parseInt(observed.get("REH"));
        if (humidity < 0 || humidity > 100) throw new IOException("Invalid KMA humidity");
        double rain = KmaWeatherMapper.precipitationMm(observed.getOrDefault("RN1", ""));
        double wind = number(observed, "WSD", 0, Double.MAX_VALUE);
        int sky = Integer.parseInt(forecast.get("SKY"));
        double lightning = number(forecast, "LGT", 0, Double.MAX_VALUE);
        return new WeatherReading(KmaWeatherMapper.condition(pty, temperature, rain, humidity, wind, sky, lightning),
                temperature, humidity, rain, wind, observedAt.toInstant());
    }

    private static double number(Map<String, String> values, String category, double min, double max) {
        double value = Double.parseDouble(values.getOrDefault(category, ""));
        if (!Double.isFinite(value) || value < min || value > max) {
            throw new IllegalArgumentException("Invalid KMA measurement");
        }
        return value;
    }

    private JsonNode items(String operation, ZonedDateTime base) throws IOException, InterruptedException {
        String encodedKey = key.contains("%") ? key : URLEncoder.encode(key, StandardCharsets.UTF_8);
        URI uri = URI.create(baseUrl + "/" + operation + "?serviceKey=" + encodedKey
                + "&pageNo=1&numOfRows=100&dataType=JSON&nx=" + nx + "&ny=" + ny
                + "&base_date=" + DATE.format(base) + "&base_time=" + TIME.format(base));
        var request = HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(4)).GET().build();
        var response = http.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        if (response.statusCode() != 200) throw new IOException("KMA HTTP request failed");
        JsonNode root = json.readTree(response.body()).path("response");
        JsonNode rows = root.path("body").path("items").path("item");
        if (!"00".equals(root.path("header").path("resultCode").asText()) || !rows.isArray() || rows.isEmpty()) {
            throw new IOException("KMA data unavailable");
        }
        for (JsonNode row : rows) {
            if (!DATE.format(base).equals(row.path("baseDate").asText())
                    || !TIME.format(base).equals(row.path("baseTime").asText())
                    || nx != row.path("nx").asInt(-1) || ny != row.path("ny").asInt(-1)) {
                throw new IOException("Unexpected KMA publication or grid");
            }
        }
        return rows;
    }
}
