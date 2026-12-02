package com.writeloop.service;

import org.junit.jupiter.api.Test;
import java.time.LocalDate;
import java.util.HashSet;
import static org.assertj.core.api.Assertions.assertThat;

class NpcMissionCatalogTest {
    @Test
    void bothNeighborsHaveSevenDistinctPlayableMissionsInAWeeklyRotation() {
        var start = LocalDate.of(2026, 12, 27);
        for (var npc : NpcMissionCatalog.values()) {
            var keys = new HashSet<String>();
            for (int day = 0; day < 7; day++) {
                var mission = npc.missionOn(start.plusDays(day));
                assertThat(keys.add(mission.key())).isTrue();
                assertThat(mission.openingEn()).isNotBlank();
                assertThat(mission.openingKo()).isNotBlank();
                assertThat(mission.guideKo()).isNotBlank();
                assertThat(mission.phrases()).hasSizeGreaterThanOrEqualTo(2);
                assertThat(npc.missionOn(start.plusDays(day + 7))).isEqualTo(mission);
            }
        }
    }
}
