package com.writeloop.weather;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.web.SecurityFilterChain;

import java.time.OffsetDateTime;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

class WeatherControllerTest extends IntegrationTestSupport {
    @Autowired ObjectMapper json;
    @Autowired SecurityFilterChain weatherSecurityFilterChain;

    @Test
    void weatherSecurityIsLimitedToTheExactPathAndOnlyGetIsPublic() {
        assertThat(weatherSecurityFilterChain.matches(new MockHttpServletRequest("GET", "/api/weather"))).isTrue();
        assertThat(weatherSecurityFilterChain.matches(new MockHttpServletRequest("GET", "/api/weather/private"))).isFalse();
        for (HttpMethod method : Set.of(HttpMethod.HEAD, HttpMethod.POST)) {
            assertThat(rest.exchange("/api/weather", method, HttpEntity.EMPTY, String.class).getStatusCode())
                    .as(method.toString()).isEqualTo(HttpStatus.FORBIDDEN);
        }
    }

    @Test
    void anonymousGetReturnsEntirePublicCacheableContract() throws Exception {
        var response = rest.getForEntity("/api/weather", String.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getHeaders().getCacheControl()).isEqualTo("public, max-age=300");
        var body = json.readTree(response.getBody());
        var fields = Set.of("condition", "city", "temperatureC", "humidityPercent", "precipitationMm", "windSpeedMs",
                "recentRainEnded", "observedAt", "fetchedAt", "stale", "source");
        assertThat(body.size()).isEqualTo(fields.size());
        fields.forEach(field -> assertThat(body.hasNonNull(field)).as(field).isTrue());
        assertThat(body.get("city").textValue()).isEqualTo("Seoul");
        assertThat(body.get("condition").textValue()).isEqualTo("CLEAR");
        assertThat(body.get("source").textValue()).isEqualTo("FALLBACK");
        assertThat(body.get("stale").booleanValue()).isTrue();
        assertThat(body.get("recentRainEnded").booleanValue()).isFalse();
        assertThat(body.get("humidityPercent").isIntegralNumber()).isTrue();
        for (String field : Set.of("temperatureC", "precipitationMm", "windSpeedMs")) {
            assertThat(body.get(field).isFloatingPointNumber()).as(field).isTrue();
        }
        for (String field : Set.of("observedAt", "fetchedAt")) {
            assertThat(OffsetDateTime.parse(body.get(field).textValue()).getOffset().getTotalSeconds())
                    .as(field).isEqualTo(9 * 3600);
        }
    }

    @Test
    void publicWeatherIgnoresExpiredBearer() {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth("expired");
        var response = rest.exchange("/api/weather", HttpMethod.GET, new HttpEntity<>(headers), String.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
    }
}
