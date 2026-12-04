package com.writeloop.weather;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIOException;

class KmaWeatherClientTest {
    private static final Instant NOW = Instant.parse("2026-12-03T15:40:00Z");
    private static final String OBSERVATIONS = """
            {"category":"PTY","obsrValue":"0"},{"category":"T1H","obsrValue":"14.2"},
            {"category":"REH","obsrValue":"58"},{"category":"RN1","obsrValue":"강수없음"},
            {"category":"WSD","obsrValue":"2.3"}
            """;
    private static final String FORECASTS = """
            {"fcstDate":"20261204","fcstTime":"0100","category":"SKY","fcstValue":"4"},
            {"fcstDate":"20261204","fcstTime":"0000","category":"LGT","fcstValue":"0"},
            {"fcstDate":"20261204","fcstTime":"0000","category":"SKY","fcstValue":"3"},
            {"fcstDate":"20261204","fcstTime":"0100","category":"LGT","fcstValue":"1"}
            """;
    private HttpServer server;
    private final List<String> queries = new CopyOnWriteArrayList<>();

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.start();
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    @ParameterizedTest
    @CsvSource({
            "2027-01-01T00:39+09:00,2026-12-31T23:00+09:00,2026-12-31T23:30+09:00",
            "2027-01-01T00:40+09:00,2027-01-01T00:00+09:00,2026-12-31T23:30+09:00",
            "2027-01-01T00:44+09:00,2027-01-01T00:00+09:00,2026-12-31T23:30+09:00",
            "2027-01-01T00:45+09:00,2027-01-01T00:00+09:00,2027-01-01T00:30+09:00"
    })
    void selectsSeoulPublicationAtBoundaries(OffsetDateTime now, OffsetDateTime observation, OffsetDateTime forecast) {
        assertThat(KmaWeatherClient.observationBase(now.toInstant()).toOffsetDateTime()).isEqualTo(observation);
        assertThat(KmaWeatherClient.forecastBase(now.toInstant()).toOffsetDateTime()).isEqualTo(forecast);
    }

    @ParameterizedTest
    @ValueSource(strings = {"test+/=", "test%2B%2F%3D"})
    void sendsBothQueriesAndMergesEarliestForecast(String key) throws Exception {
        serve("/getUltraSrtNcst", 200, rows(OBSERVATIONS, "20261204", "0000"));
        serve("/getUltraSrtFcst", 200, rows(FORECASTS, "20261203", "2330"));
        WeatherReading result = client(key).fetch(NOW);
        assertThat(result).isEqualTo(new WeatherReading(WeatherCondition.PARTLY_CLOUDY, 14.2, 58,
                0.0, 2.3, Instant.parse("2026-12-03T15:00:00Z")));
        assertThat(queries).hasSize(2).allSatisfy(query -> assertThat(query).contains(
                "serviceKey=test%2B%2F%3D", "nx=60", "ny=127", "dataType=JSON"));
        assertThat(queries.getFirst()).contains("base_date=20261204", "base_time=0000");
        assertThat(queries.getLast()).contains("base_date=20261203", "base_time=2330");
    }

    @Test
    void acceptsHourlyBaseTimeKmaReturnsForHalfHourForecastRequest() throws Exception {
        // 실제 기상청은 base_time=2330으로 요청해도 예보 행의 baseTime을 "2300"으로 돌려준다.
        String hourly = """
                {"fcstDate":"20261204","fcstTime":"0200","category":"SKY","fcstValue":"1"},
                {"fcstDate":"20261204","fcstTime":"0200","category":"LGT","fcstValue":"0"},
                {"fcstDate":"20261204","fcstTime":"0100","category":"SKY","fcstValue":"4"},
                {"fcstDate":"20261204","fcstTime":"0100","category":"LGT","fcstValue":"0"},
                {"fcstDate":"20261204","fcstTime":"0000","category":"SKY","fcstValue":"3"},
                {"fcstDate":"20261204","fcstTime":"0000","category":"LGT","fcstValue":"2"},
                {"fcstDate":"20261204","fcstTime":"0300","category":"SKY","fcstValue":"1"},
                {"fcstDate":"20261204","fcstTime":"0300","category":"LGT","fcstValue":"0"}
                """;
        serve("/getUltraSrtNcst", 200, rows(OBSERVATIONS, "20261204", "0000"));
        serve("/getUltraSrtFcst", 200, rows(hourly, "20261203", "2300"));
        WeatherReading result = client("test").fetch(NOW);
        // 가장 이른 예보(0000)의 SKY=3, LGT=2가 쓰여 뇌우가 된다.
        assertThat(result.condition()).isEqualTo(WeatherCondition.THUNDERSTORM);
        assertThat(queries.getLast()).contains("base_date=20261203", "base_time=2330");
    }

    @ParameterizedTest
    @CsvSource({"20261203,2200", "20261203,2400", "20261202,2300", "20261204,2300"})
    void rejectsForecastFromAnotherHourOrDate(String date, String baseTime) {
        serve("/getUltraSrtNcst", 200, rows(OBSERVATIONS, "20261204", "0000"));
        serve("/getUltraSrtFcst", 200, rows(FORECASTS, date, baseTime));
        assertThatIOException().isThrownBy(() -> client("test").fetch(NOW));
    }

    @Test
    void rejectsObservationWithHalfHourBaseTime() {
        serve("/getUltraSrtNcst", 200, rows(OBSERVATIONS, "20261204", "0030"));
        assertThatIOException().isThrownBy(() -> client("test").fetch(NOW));
    }

    @Test
    void failureReasonNeverExposesKeyUrlOrBody() {
        String key = "SECRET+key/=";
        serve("/getUltraSrtNcst", 200, "{\"response\":{\"header\":{\"resultCode\":\"30\","
                + "\"resultMsg\":\"" + key + " leaked\"}}}");
        assertThatIOException().isThrownBy(() -> client(key).fetch(NOW))
                .isInstanceOfSatisfying(KmaWeatherException.class, e -> {
                    assertThat(e.reason()).isEqualTo("getUltraSrtNcst:RESULT_CODE:http=200:code=30");
                    assertThat(e.toString()).doesNotContain("SECRET", "127.0.0.1", "leaked");
                });
    }

    @Test
    void nonNumericResultCodeIsMasked() {
        serve("/getUltraSrtNcst", 200, "{\"response\":{\"header\":{\"resultCode\":\"SECRET\"}}}");
        assertThatIOException().isThrownBy(() -> client("test").fetch(NOW))
                .isInstanceOfSatisfying(KmaWeatherException.class, e ->
                        assertThat(e.reason()).isEqualTo("getUltraSrtNcst:RESULT_CODE:http=200:code=?"));
    }

    @Test
    void forecastHttpFailureReportsOperationAndStatusOnly() {
        serve("/getUltraSrtNcst", 200, rows(OBSERVATIONS, "20261204", "0000"));
        serve("/getUltraSrtFcst", 503, "SECRET body");
        assertThatIOException().isThrownBy(() -> client("test").fetch(NOW))
                .isInstanceOfSatisfying(KmaWeatherException.class, e ->
                        assertThat(e.reason()).isEqualTo("getUltraSrtFcst:HTTP_STATUS:http=503"));
    }

    @Test
    void malformedBodyDoesNotLeakIntoReason() {
        serve("/getUltraSrtNcst", 200, "SECRET not json");
        assertThatIOException().isThrownBy(() -> client("test").fetch(NOW))
                .isInstanceOfSatisfying(KmaWeatherException.class, e -> {
                    assertThat(e.reason()).isEqualTo("getUltraSrtNcst:PARSE:http=200");
                    assertThat(e.toString()).doesNotContain("SECRET");
                });
    }

    @Test
    void rejectsServiceErrorsEvenWithHttp200() {
        serve("/getUltraSrtNcst", 200, "{\"response\":{\"header\":{\"resultCode\":\"03\"}}}");
        assertThatIOException().isThrownBy(() -> client("test").fetch(NOW));
        assertThat(queries).hasSize(1);
    }

    @Test
    void rejectsPartialUpdateOnForecastFailure() {
        serve("/getUltraSrtNcst", 200, rows(OBSERVATIONS, "20261204", "0000"));
        serve("/getUltraSrtFcst", 503, "temporarily unavailable");
        assertThatIOException().isThrownBy(() -> client("test").fetch(NOW));
    }

    private KmaWeatherClient client(String key) {
        return new KmaWeatherClient(new ObjectMapper(), true, key,
                "http://127.0.0.1:" + server.getAddress().getPort(), 60, 127);
    }

    @Test
    void rejectsOlderObservationReturnedForNewPublication() {
        serve("/getUltraSrtNcst", 200, rows(OBSERVATIONS, "20261203", "2300"));
        assertThatIOException().isThrownBy(() -> client("test").fetch(NOW));
        assertThat(queries).hasSize(1);
    }

    private static String rows(String items, String date, String baseTime) {
        String location = "\"nx\":60,\"ny\":127,\"baseDate\":\"" + date + "\",\"baseTime\":\"" + baseTime + "\",";
        return "{\"response\":{\"header\":{\"resultCode\":\"00\"},\"body\":{\"items\":{\"item\":["
                + items.replace("{", "{" + location) + "]}}}}";
    }

    private void serve(String path, int status, String body) {
        server.createContext(path, exchange -> {
            queries.add(exchange.getRequestURI().getRawQuery());
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(status, bytes.length);
            try (var stream = exchange.getResponseBody()) {
                stream.write(bytes);
            }
        });
    }
}
