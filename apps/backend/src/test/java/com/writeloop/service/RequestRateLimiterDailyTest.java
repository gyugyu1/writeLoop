package com.writeloop.service;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentMatchers;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class RequestRateLimiterDailyTest {
    @Test
    void redisFailureKeepsDailyCountsBeyondTheShortWindowCleanup() {
        var redis = mock(StringRedisTemplate.class);
        when(redis.execute(ArgumentMatchers.<RedisScript<Long>>any(), anyList(), any(Object[].class)))
                .thenThrow(new IllegalStateException("Redis unavailable"));
        Clock clock = mock(Clock.class);
        Instant start = Instant.parse("2026-04-15T01:00:00Z");
        when(clock.instant()).thenReturn(start);
        var limiter = new RequestRateLimiter(redis, clock, Duration.ofHours(2));

        assertThat(limiter.tryConsumeDailyLlm("user:301", 1, 2)).isEmpty();
        when(clock.instant()).thenReturn(start.plus(Duration.ofHours(3)));
        limiter.evictStaleBuckets();
        assertThat(limiter.tryConsumeDailyLlm("user:301", 1, 2)).hasValueSatisfying(rejection ->
                assertThat(rejection.global()).isFalse());
        assertThat(limiter.tryConsumeDailyLlm("user:302", 1, 2)).isEmpty();
        assertThat(limiter.tryConsumeDailyLlm("user:303", 1, 2)).hasValueSatisfying(rejection ->
                assertThat(rejection.global()).isTrue());
    }
}
