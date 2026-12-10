package com.writeloop.service;

import org.junit.jupiter.api.Test;
import java.util.concurrent.atomic.AtomicLong;

import static com.writeloop.service.OpenAiCircuitBreaker.Outcome.*;
import static org.assertj.core.api.Assertions.*;

class OpenAiCircuitBreakerTest {
    final AtomicLong nanos = new AtomicLong();
    final OpenAiCircuitBreaker breaker = new OpenAiCircuitBreaker(OpenAiResilienceProperties.defaults(), nanos::get);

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
