package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Function;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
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

    @Test
    void emptyOrUnavailableDatabaseAssignsNeutralPromptsAndRestoresLegacyRotation() {
        var jdbc = mock(JdbcTemplate.class);
        var day = LocalDate.of(2026, 12, 5);
        for (boolean offline : new boolean[]{false, true}) {
            if (offline) {
                when(jdbc.query(anyString(), any(RowMapper.class)))
                        .thenThrow(new DataAccessResourceFailureException("unavailable"));
            }
            var service = new NpcSmalltalkCatalogService(jdbc, new ObjectMapper(), Clock.systemUTC());
            for (var npc : NpcMissionCatalog.values()) {
                var expected = NpcSmalltalkCatalog.resolve(npc, day, null);
                var context = new NpcStoryletContext(StoryletSelector.Facts.UNKNOWN, npc.id, day.toEpochDay(), java.util.List.of());
                var chosen = service.assign(npc, day, context);
                assertThat(chosen).isEqualTo(NpcSmalltalkCatalog.neutral(npc));
                assertThat(NpcSmalltalkCatalog.condition(chosen.key())).isEqualTo(StoryletSelector.Condition.ANY);
                assertThat(service.resolve(npc, day, null)).isEqualTo(expected);
                assertThat(service.findByPromptKey(expected.key())).contains(expected);
            }
        }
    }
}
