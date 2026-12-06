package com.writeloop.service;

import org.junit.jupiter.api.Test;
import java.time.LocalDate;
import java.util.HashSet;
import static org.assertj.core.api.Assertions.assertThat;

class NpcMissionCatalogTest {
    @Test
    void allResidentsHaveSevenDistinctPlayableMissionsInAWeeklyRotation() {
        var start = LocalDate.of(2026, 12, 27);
        for (var npc : NpcMissionCatalog.values()) {
            var keys = new HashSet<String>();
            for (int day = 0; day < 7; day++) {
                var mission = npc.missionOn(start.plusDays(day));
                assertThat(keys.add(mission.key())).isTrue();
                assertThat(mission.openingEn()).isNotBlank();
                assertThat(mission.openingKo()).isNotBlank();
                assertThat(mission.guideKo()).isNotBlank();
                assertTranslated(mission);
                assertThat(npc.missionOn(start.plusDays(day + 7))).isEqualTo(mission);
            }
        }
    }
    @Test
    void everyEpisodeDayHasTranslatedChips() {
        for (var episode : NpcEpisode.values()) {
            for (int day = 1; day <= 3; day++) assertTranslated(episode.seed(day));
        }
    }

    private static void assertTranslated(NpcMissionCatalog.Mission mission) {
        assertThat(mission.phrases()).as(mission.key()).hasSizeGreaterThanOrEqualTo(2).allSatisfy(phrase -> {
            assertThat(phrase.phraseEn()).containsPattern("[a-zA-Z]");
            assertThat(phrase.meaningKo()).containsPattern("[가-힣]");
        });
    }
}
