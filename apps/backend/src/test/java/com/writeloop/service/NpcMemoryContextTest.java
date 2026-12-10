package com.writeloop.service;

import com.writeloop.dto.NpcMissionDto.VisitQuery;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

class NpcMemoryContextTest {
    @Test
    void onlyConfirmedSignalsContributeAndPlaceHitsOnlyOnce() {
        var raw = new VisitQuery("CLEAR", "MORNING", "VILLAGE", "WALK");
        var visit = NpcVisitContext.resolve(raw.weather(), raw.timeOfDay(), raw.location(), raw.activity(), 10);
        var context = NpcMemoryContext.of(NpcMissionCatalog.OLIVER, "wind-letter", null, null, visit, raw, "MAILBOX");
        assertThat(context.match(List.of("mail", "walk", "outdoors", "clear", "morning"))).isCloseTo(1.0, within(1e-10));
        var legacy = NpcVisitContext.resolve(null, null, null, null, 10);
        var home = NpcMemoryContext.of(NpcMissionCatalog.OLIVER, "unknown", null, null, legacy, null, "BENCH");
        assertThat(home.match(List.of("morning", "home", "bench"))).isZero();
        var shop = NpcMemoryContext.of(NpcMissionCatalog.ARTHUR, "", null, null, legacy, null, "BENCH");
        assertThat(shop.match(List.of("shop"))).isEqualTo(0.15);
    }

    @Test
    void badWeatherCorrectsActivityAndSocialOmitsTheLivePlace() {
        var rainy = NpcVisitContext.resolve("THUNDERSTORM", "NIGHT", "VILLAGE", "FISH", 22);
        var context = NpcMemoryContext.of(NpcMissionCatalog.LUNA, "record", null, null, rainy, rainy.snapshot(), "PIER");
        assertThat(context.match(List.of("fish"))).isZero();
        assertThat(context.match(List.of("waterside", "storm", "night"))).isCloseTo(0.35, within(1e-10));
        var social = NpcVisitContext.resolve(null, null, "VILLAGE", "SOCIAL", 10);
        var chat = NpcMemoryContext.of(NpcMissionCatalog.LUNA, null, null, null, social, null, "BENCH");
        assertThat(chat.match(List.of("bench", "social"))).isEqualTo(0.20);
    }
}
