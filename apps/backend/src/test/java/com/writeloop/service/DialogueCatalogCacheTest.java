package com.writeloop.service;

import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Function;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class DialogueCatalogCacheTest {
    @Test
    void expiresAtFiveMinutesAndAtSeoulMidnight() {
        var beforeMidnight = Instant.parse("2026-12-05T14:54:00Z");
        var clock = mock(Clock.class);
        var cache = new DialogueCatalogCache<String>(clock);
        var loads = new AtomicInteger();
        Function<LocalDate, String> load = day -> day + "/" + loads.incrementAndGet();

        when(clock.instant()).thenReturn(beforeMidnight, beforeMidnight.plusSeconds(299),
                beforeMidnight.plusSeconds(300), beforeMidnight.plusSeconds(360));
        assertThat(cache.get(load)).isEqualTo("2026-12-05/1");
        assertThat(cache.get(load)).isEqualTo("2026-12-05/1");
        assertThat(cache.get(load)).isEqualTo("2026-12-05/2");
        assertThat(cache.get(load)).isEqualTo("2026-12-06/3");
    }
}
