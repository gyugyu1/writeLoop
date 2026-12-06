package com.writeloop.service;

import org.junit.jupiter.api.Test;
import java.time.LocalDate;
import java.util.HashSet;
import static org.assertj.core.api.Assertions.assertThat;

class NpcMissionCatalogTest {
    @Test
    void eachResidentSignsOffInPlaceInTheirOwnVoice() {
        for (var npc : NpcMissionCatalog.values()) {
            String activity = switch (npc) {
                case OLIVER -> "thoughts drift";
                case HAZEL -> "sketch";
                case MILO -> "twist in the dough";
                case LUNA -> "hum";
                case KYLE -> "calf stretch";
            };
            assertThat(npc.farewellEn).contains(activity).doesNotContainIgnoringCase("head out", "go outside", "for a jog", "goodbye for now");
            assertThat(npc.farewellKo).doesNotContain("저는", "이웃님", "나가", "나갈", "달리러").doesNotContainPattern("요[.!?]");
        }
    }

    @Test
    void everyGiftPoolUsesShopItemsAndCanAlwaysGiveGiftableFurniture() {
        for (var npc : NpcMissionCatalog.values()) {
            var owned = new java.util.HashMap<String, Integer>();
            var clothes = new HashSet<String>();
            for (var candidate : NpcNeighborGiftService.pool(npc)) {
                var item = candidate.item();
                assertThat(item.sold()).as(item.id()).isTrue();
                assertThat(item.shopName()).isNotBlank();
                assertThat(candidate.nameEn()).containsPattern("[a-z]");
                var line = npc.giftLine(new com.writeloop.dto.NpcMissionDto.NeighborGift(
                        item.kind(), item.id(), item.id(), item.shopName(), candidate.nameEn()));
                assertThat(line.en()).contains(candidate.nameEn());
                assertThat(line.ko()).contains(item.shopName()).doesNotContainPattern("요[.!?]");
                if (item.isFurniture()) {
                    assertThat(item.draw().path("removable").asBoolean()).isTrue();
                    owned.put(item.id(), 1);
                } else clothes.add(item.id());
            }
            assertThat(NpcNeighborGiftService.choose(npc, clothes, owned).item().isFurniture()).isTrue();
        }
    }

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

    @Test
    void everyOutdoorActivityHasABilingualReactionAndIsIgnoredInside() {
        var date = LocalDate.of(2026, 12, 5);
        for (var activity : NpcVisitContext.Activity.values()) {
            var outside = NpcVisitContext.resolve("SNOW", "EVENING", "VILLAGE", activity.name(), 0);
            var visit = NpcMissionCatalog.LUNA.dailyOpening(date, outside, false, 1);
            assertThat(visit.openingEn()).startsWith(activity.en).contains("snowy evening").endsWith("?");
            assertThat(visit.openingKo()).contains("눈 오는 저녁", activity.ko);
            var home = NpcVisitContext.resolve("THUNDERSTORM", "DAY", "HOME", activity.name(), 0);
            assertThat(home.activity()).isNull();
            assertThat(home.greetingEn()).startsWith("Come in").contains("stormy afternoon");
        }
    }

    private static void assertTranslated(NpcMissionCatalog.Mission mission) {
        assertThat(mission.phrases()).as(mission.key()).hasSizeGreaterThanOrEqualTo(2).allSatisfy(phrase -> {
            assertThat(phrase.phraseEn()).containsPattern("[a-zA-Z]");
            assertThat(phrase.phraseEn()).doesNotContainIgnoringCase("Tomorrow sounds lovely", "What time shall we meet");
            assertThat(phrase.meaningKo()).containsPattern("[가-힣]");
        });
    }
}
