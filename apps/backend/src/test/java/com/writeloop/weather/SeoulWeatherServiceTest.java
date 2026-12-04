package com.writeloop.weather;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.data.redis.RedisConnectionFailureException;

import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;

import static com.writeloop.weather.WeatherCondition.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class SeoulWeatherServiceTest {
    private static final Instant START = Instant.parse("2026-12-03T15:40:00Z");
    private final Clock clock = mock(Clock.class);
    private final KmaWeatherClient client = mock(KmaWeatherClient.class);
    private final WeatherCache cache = mock(WeatherCache.class);
    private final WeatherCache.Entry empty = new WeatherCache.Entry("", null);

    @Test
    void missingKeySkipsAllIo() {
        var unconfigured = spy(new KmaWeatherClient(new ObjectMapper(), true, " ", "invalid", 60, 127));
        var service = service(unconfigured);
        service.refresh();
        assertThat(service.current()).satisfies(weather -> {
            assertThat(weather.condition()).isEqualTo(CLEAR);
            assertThat(weather.source()).isEqualTo("FALLBACK");
            assertThat(weather.stale()).isTrue();
            assertThat(weather.recentRainEnded()).isFalse();
        });
        verifyNoInteractions(cache);
        verify(unconfigured, only()).configured();
    }

    @ParameterizedTest
    @EnumSource(value = WeatherCondition.class, names = {"RAIN", "THUNDERSTORM"})
    void dryTransitionUsesObservationTimeAndDoesNotRestartWindow(WeatherCondition rain) throws Exception {
        var service = configuredService();
        Instant dryAt = START.plus(20, ChronoUnit.MINUTES);
        when(client.fetch(any())).thenReturn(reading(rain, START.minus(40, ChronoUnit.MINUTES)),
                reading(CLEAR, dryAt), reading(PARTLY_CLOUDY, dryAt));
        service.refresh();
        assertThat(service.current().recentRainEnded()).isFalse();
        when(clock.instant()).thenReturn(dryAt.plus(40, ChronoUnit.MINUTES));
        service.refresh();
        assertThat(service.current().recentRainEnded()).isTrue();
        when(clock.instant()).thenReturn(dryAt.plus(60, ChronoUnit.MINUTES));
        service.refresh();
        assertThat(service.current().recentRainEnded()).isTrue();
        when(clock.instant()).thenReturn(dryAt.plusSeconds(3601));
        assertThat(service.current().recentRainEnded()).isFalse();
    }

    @Test
    void snowSuppressesRainbowAndReturningRainClearsEndTime() throws Exception {
        var service = configuredService();
        when(client.fetch(any())).thenReturn(reading(RAIN, START), reading(SNOW, START), reading(CLEAR, START),
                reading(THUNDERSTORM, START));
        service.refresh();
        service.refresh();
        assertThat(service.current().recentRainEnded()).isFalse();
        service.refresh();
        assertThat(service.current().recentRainEnded()).isTrue();
        service.refresh();
        assertThat(service.current().recentRainEnded()).isFalse();
        verify(cache).save(empty, new WeatherCache.Snapshot(reading(THUNDERSTORM, START), START, null));
    }

    @Test
    void successfulReadingBecomesStaleAtFifteenMinutes() throws Exception {
        var service = configuredService();
        when(client.fetch(any())).thenReturn(reading(OVERCAST, START));
        service.refresh();

        Instant threshold = START.plus(15, ChronoUnit.MINUTES);
        when(clock.instant()).thenReturn(threshold.minusSeconds(1));
        assertThat(service.current().stale()).isFalse();
        when(clock.instant()).thenReturn(threshold);
        assertThat(service.current().stale()).isTrue();
    }

    @Test
    void kmaFailureServesLastReadingUntilTwoHoursThenDefaults() throws Exception {
        var service = configuredService();
        when(client.fetch(any())).thenReturn(reading(OVERCAST, START)).thenThrow(new IOException());
        service.refresh();
        assertThat(service.current().stale()).isFalse();
        when(clock.instant()).thenReturn(START.plusSeconds(600));
        assertThat(service.current().stale()).isFalse();
        service.refresh();
        assertThat(service.current()).satisfies(weather -> {
            assertThat(weather.condition()).isEqualTo(OVERCAST);
            assertThat(weather.source()).isEqualTo("KMA");
            assertThat(weather.stale()).isTrue();
            assertThat(weather.fetchedAt().toInstant()).isEqualTo(START);
        });
        when(clock.instant()).thenReturn(START.plusSeconds(7200));
        assertThat(service.current().source()).isEqualTo("FALLBACK");
    }

    @Test
    void refreshFailureLogsSafeReasonWithoutKeyOrMessage() throws Exception {
        var appender = new ListAppender<ILoggingEvent>();
        appender.start();
        var logger = (Logger) LoggerFactory.getLogger(SeoulWeatherService.class);
        logger.addAppender(appender);
        try {
            var service = configuredService();
            when(client.fetch(any())).thenThrow(new KmaWeatherException("getUltraSrtFcst",
                    KmaWeatherException.Stage.PUBLICATION_MISMATCH, 200, null))
                    .thenThrow(new IOException("https://x/?serviceKey=SECRET"));
            service.refresh();
            service.refresh();
        } finally {
            logger.detachAppender(appender);
        }
        assertThat(appender.list).extracting(ILoggingEvent::getFormattedMessage).satisfiesExactly(
                first -> assertThat(first).contains("reason=getUltraSrtFcst:PUBLICATION_MISMATCH:http=200",
                        "type=KmaWeatherException"),
                second -> assertThat(second).contains("reason=UNCLASSIFIED", "type=IOException")
                        .doesNotContain("SECRET", "serviceKey"));
    }

    @Test
    void restartRecoversRedisReadingAndRainEndEvenWhenKmaIsDown() throws Exception {
        var service = configuredService();
        var cached = new WeatherCache.Snapshot(reading(FOG, START), START, START.minusSeconds(1800));
        when(cache.load()).thenReturn(new WeatherCache.Entry("old", cached));
        when(client.fetch(any())).thenThrow(new IOException());
        service.refresh();
        assertThat(service.current().condition()).isEqualTo(FOG);
        assertThat(service.current().recentRainEnded()).isTrue();
        assertThat(service.current().stale()).isTrue();
    }

    @Test
    void redisOutagePreservesLocalTransitionAndFreshReading() throws Exception {
        var service = configuredService();
        when(cache.load()).thenThrow(new RedisConnectionFailureException("offline"));
        when(client.fetch(any())).thenReturn(reading(RAIN, START), reading(CLEAR, START));
        service.refresh();
        service.refresh();
        assertThat(service.current().recentRainEnded()).isTrue();
        assertThat(service.current().stale()).isFalse();
        assertThat(service.current().source()).isEqualTo("KMA");
    }

    private SeoulWeatherService configuredService() throws Exception {
        when(client.configured()).thenReturn(true);
        when(cache.load()).thenReturn(empty);
        when(cache.save(any(), any())).thenReturn(true);
        return service(client);
    }

    private SeoulWeatherService service(KmaWeatherClient weatherClient) {
        when(clock.instant()).thenReturn(START);
        var beans = new StaticListableBeanFactory(Map.of("clock", clock));
        return new SeoulWeatherService(weatherClient, cache, beans.getBeanProvider(Clock.class));
    }

    private static WeatherReading reading(WeatherCondition condition, Instant time) {
        return new WeatherReading(condition, 14.2, 58, condition.isRain() ? 2 : 0, 2.3, time);
    }
}
