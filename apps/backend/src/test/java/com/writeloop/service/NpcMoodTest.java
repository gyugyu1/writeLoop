package com.writeloop.service;

import org.junit.jupiter.api.Test;
import java.util.Arrays;
import static org.assertj.core.api.Assertions.assertThat;

class NpcMoodTest {
    @Test
    void everyResidentHasExactlyOneRecoveryTypeAndLocalizedDialogue() {
        assertThat(NpcMood.values()).hasSameSizeAs(NpcMissionCatalog.values());
        assertThat(Arrays.stream(NpcMood.values()).filter(p -> p.gradual)).containsExactlyInAnyOrder(
                NpcMood.HAZEL, NpcMood.LUNA, NpcMood.ARTHUR, NpcMood.CELINE, NpcMood.BRUNO);
        for (var npc : NpcMissionCatalog.values()) {
            var profile = NpcMood.of(npc);
            assertThat(profile.decline.en()).isNotBlank();
            assertThat(profile.decline.ko()).isNotBlank();
            for (int mood : new int[]{-1, -2}) {
                assertThat(profile.impression(mood, 1)).isNotEqualTo(profile.impression(mood, 3));
                assertThat(profile.boundary(npc, mood, 1)).isNotEqualTo(profile.boundary(npc, mood, 3));
            }
        }
    }

    @Test
    void allStartingStatesAndJudgmentsRespectTheTwoIndependentAxes() {
        for (var profile : NpcMood.values()) {
            int[][] expected = {{0,0,-1,-2}, {-1,0,-2,-2}, {-2,profile.gradual ? -1 : 0,-2,-2}};
            for (int start = 0; start >= -2; start--) {
                for (var tone : NpcMood.Tone.values()) {
                    var normal = profile.apply(start, tone, false);
                    assertThat(normal.next()).isEqualTo(expected[-start][tone.ordinal()]);
                    boolean attack = tone == NpcMood.Tone.HURTFUL || tone == NpcMood.Tone.ABUSIVE;
                    assertThat(normal.penalize()).isEqualTo(start == -2 && attack);
                    assertThat(normal.close()).isEqualTo(normal.next() == -2);
                    var repair = profile.apply(start, tone, true);
                    assertThat(repair.next()).isEqualTo(normal.next());
                    assertThat(repair.close()).isTrue();
                    assertThat(repair.protectedTurn()).isTrue();
                }
            }
        }
    }

    @Test
    void everyNeighborReconcilesInItsOwnVoiceAndSaysLastTimeOnALaterDay() {
        var fullLines = new java.util.HashSet<String>();
        for (var npc : NpcMissionCatalog.values()) {
            var profile = NpcMood.of(npc);
            var partial = profile.apology(-1, true, false);
            var full = profile.apology(0, true, false);
            var continuing = profile.apology(0, true, true);
            assertThat(fullLines.add(full.en())).as("%s", npc).isTrue();
            assertThat(partial).isNotEqualTo(full);
            assertThat(continuing.en()).startsWith(full.en() + " ").endsWith("?");
            assertThat(profile.apology(-1, true, true)).isEqualTo(partial);
            assertThat(full.ko()).matches(npc.isShop() ? ".*요[.!?]*$" : ".*[^요][.!?]*$");
            for (var line : java.util.List.of(partial, full, continuing, profile.reserved, profile.decline)) {
                var later = line.since(false);
                assertThat(later.ko()).doesNotContain("아까");
                if (line.ko().contains("아까")) assertThat(later.ko()).contains("지난번");
                assertThat(line.since(true)).isEqualTo(line);
            }
        }
    }

    @Test
    void sameDayFollowsTheSeoulDateOfTheLastMoodChange() {
        var mood = new com.writeloop.persistence.NpcRelationshipMood(1L, "oliver");
        var today = java.time.LocalDate.of(2026, 12, 11);
        assertThat(NpcMood.sameDay(mood, today)).isTrue();
        mood.change(-1, java.time.Instant.parse("2026-12-10T15:30:00Z"));
        assertThat(NpcMood.sameDay(mood, today)).isTrue();
        mood.change(-1, java.time.Instant.parse("2026-12-10T14:30:00Z"));
        assertThat(NpcMood.sameDay(mood, today)).isFalse();
    }
}
