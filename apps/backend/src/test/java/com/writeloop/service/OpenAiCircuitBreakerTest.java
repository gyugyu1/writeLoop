package com.writeloop.service;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import io.sentry.Sentry;
import io.sentry.SentryLevel;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

import java.util.concurrent.atomic.AtomicLong;

import static com.writeloop.service.OpenAiCircuitBreaker.Outcome.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class OpenAiCircuitBreakerTest {
    final AtomicLong nanos = new AtomicLong();
    final OpenAiCircuitBreaker breaker = new OpenAiCircuitBreaker(OpenAiResilienceProperties.defaults(), nanos::get);

    @Test
    void logsEveryTransitionAndWarnsSentryOnlyOncePerOpening() {
        Logger logger = (Logger) LoggerFactory.getLogger(OpenAiCircuitBreaker.class);
        var events = new ListAppender<ILoggingEvent>();
        events.start();
        logger.addAppender(events);
        try (var sentry = mockStatic(Sentry.class)) {
            sentry.when(Sentry::isEnabled).thenReturn(true);
            int late = breaker.acquire();
            for (int i = 0; i < 5; i++) breaker.finish(breaker.acquire(), FAILURE);
            breaker.finish(late, FAILURE);
            assertThatThrownBy(breaker::acquire).isInstanceOf(OpenAiCircuitOpenException.class);
            nanos.addAndGet(20_000_000_000L);
            breaker.finish(breaker.acquire(), FAILURE);
            assertThat(breaker.available()).isFalse();
            nanos.addAndGet(20_000_000_000L);
            breaker.finish(breaker.acquire(), SUCCESS);
            breaker.finish(breaker.acquire(), SUCCESS);

            String first = "OpenAI circuit CLOSED -> OPEN reason=consecutive_failures calls=5"
                    + " failurePercent=100 consecutiveFailures=5 openSeconds=20";
            String retry = "OpenAI circuit HALF_OPEN -> OPEN reason=probe_failed calls=1"
                    + " failurePercent=100 consecutiveFailures=1 openSeconds=20";
            sentry.verify(() -> Sentry.captureMessage(first, SentryLevel.WARNING));
            sentry.verify(() -> Sentry.captureMessage(retry, SentryLevel.WARNING));
            sentry.verify(() -> Sentry.captureMessage(anyString(), any(SentryLevel.class)), times(2));
            assertThat(events.list).extracting(ILoggingEvent::getLevel, ILoggingEvent::getFormattedMessage)
                    .containsExactly(tuple(Level.WARN, first),
                            tuple(Level.INFO, "OpenAI circuit OPEN -> HALF_OPEN probes=2"),
                            tuple(Level.WARN, retry),
                            tuple(Level.INFO, "OpenAI circuit OPEN -> HALF_OPEN probes=2"),
                            tuple(Level.INFO, "OpenAI circuit HALF_OPEN -> CLOSED probesPassed=2"));
        } finally {
            logger.detachAppender(events);
            events.stop();
        }
    }

    @Test
    void rateOpensOnlyAtTenAndTwoSuccessfulProbesRestoreService() {
        for (int i = 0; i < 9; i++) breaker.finish(breaker.acquire(), i % 2 == 0 ? FAILURE : SUCCESS);
        assertThat(breaker.available()).isTrue();
        breaker.finish(breaker.acquire(), SUCCESS);
        assertThatThrownBy(breaker::acquire).isInstanceOf(OpenAiCircuitOpenException.class);
        nanos.addAndGet(20_000_000_000L);
        int first = breaker.acquire();
        int second = breaker.acquire();
        assertThat(first).isNegative();
        assertThat(breaker.available()).isFalse();
        breaker.finish(first, IGNORED);
        int replacement = breaker.acquire();
        breaker.finish(second, SUCCESS);
        assertThat(breaker.available()).isFalse();
        breaker.finish(replacement, SUCCESS);
        assertThat(breaker.acquire()).isPositive();
    }

    @Test
    void expiredSamplesAndLateProbeCompletionsCannotReopenOrCloseTheWrongGeneration() {
        for (int i = 0; i < 4; i++) breaker.finish(breaker.acquire(), FAILURE);
        nanos.addAndGet(61_000_000_000L);
        for (int i = 0; i < 5; i++) breaker.finish(breaker.acquire(), FAILURE);
        assertThat(breaker.available()).isFalse();
        nanos.addAndGet(20_000_000_000L);
        int late = breaker.acquire();
        breaker.finish(breaker.acquire(), FAILURE);
        breaker.finish(late, SUCCESS);
        assertThat(breaker.available()).isFalse();
        nanos.addAndGet(20_000_000_000L);
        assertThat(breaker.acquire()).isNegative();
    }
}
