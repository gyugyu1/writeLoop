package com.writeloop.service;

import org.junit.jupiter.api.Test;
import java.time.LocalDate;
import java.util.HashSet;
import static org.assertj.core.api.Assertions.assertThat;

class NpcMissionCatalogTest {
    @Test
    void residentsNeverShareTheSituationalGreetingEvenBeforeTheirTopicQuestion() {
        var date = LocalDate.of(2026, 12, 7);
        for (var location : NpcVisitContext.Location.values()) {
            for (var activity : NpcVisitContext.Activity.values()) {
                var visit = NpcVisitContext.resolve("CLEAR", "DAY", location.name(), activity.name(), 12);
                var english = new HashSet<String>();
                var korean = new HashSet<String>();
                for (var npc : NpcMissionCatalog.values()) {
                    var opening = npc.dailyOpening(date, visit, false, 1);
                    var topic = npc.missionOn(date);
                    String en = opening.openingEn().substring(0, opening.openingEn().length() - topic.openingEn().length()).strip();
                    String ko = opening.openingKo().substring(0, opening.openingKo().length() - topic.openingKo().length()).strip();
                    assertThat(english.add(en)).as("%s %s", npc, visit).isTrue();
                    assertThat(korean.add(ko)).isTrue();
                    assertThat(ko).doesNotContainPattern("(요|니다|세요)[.!?]");
                    assertThat(en.split("(?<=[.!?]) +")).allMatch(sentence -> sentence.length() <= 60);
                }
            }
        }
    }
    @Test
    void everyWeatherAndTimeFitsAtSentenceBoundariesOnFirstAndFamiliarVisits() {
        var date = LocalDate.of(2026, 12, 7);
        for (var weather : NpcVisitContext.Weather.values()) {
            for (var time : NpcVisitContext.Time.values()) {
                for (var npc : NpcMissionCatalog.values()) {
                    var greetings = new HashSet<String>();
                    for (var activity : NpcVisitContext.Activity.values()) {
                        var visit = new NpcVisitContext(weather, time, NpcVisitContext.Location.VILLAGE, activity);
                        var opening = npc.dailyOpening(date, visit, false, 2);
                        assertThat(greetings.add(opening.openingEn())).as("%s %s", npc, visit).isTrue();
                        assertPageBreaks(opening);
                    }
                    var home = new NpcVisitContext(weather, time, NpcVisitContext.Location.HOME, null);
                    assertPageBreaks(npc.dailyOpening(date, home, true, 1));
                }
            }
        }
    }

    private static void assertPageBreaks(NpcMissionCatalog.Mission opening) {
        assertThat(opening.openingEn().split("(?<=[.!?]) +")).allMatch(sentence -> sentence.length() <= 60);
        assertThat(opening.openingKo()).doesNotContainPattern("(요|니다|세요)[.!?]");
    }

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
            String activityWord = switch (activity) {
                case IDLE -> "village";
                case WALK -> "steps";
                case BENCH_READ -> "reading";
                case BENCH_DAYDREAM -> "bench";
                case FISH -> "float";
                case JOG -> "ran";
                case WATER -> "watering can";
                case SOCIAL -> "traded";
            };
            assertThat(visit.openingEn()).contains(activityWord, "snowy evening").endsWith("?");
            assertThat(visit.openingKo()).contains("눈 오는 저녁");
            var home = NpcVisitContext.resolve("THUNDERSTORM", "DAY", "HOME", activity.name(), 0);
            assertThat(home.activity()).isNull();
            assertThat(NpcMissionCatalog.LUNA.dailyOpening(date, home, false, 1).openingEn())
                    .startsWith("My records sound softer in here this stormy afternoon.");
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
