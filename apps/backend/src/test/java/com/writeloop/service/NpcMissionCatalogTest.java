package com.writeloop.service;

import org.junit.jupiter.api.Test;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.Optional;
import static org.assertj.core.api.Assertions.assertThat;

class NpcMissionCatalogTest {
    @Test
    void generatedOpeningCanRecallTheLastVisitWithoutCountingOrMisdatingIt() {
        for (var line : new String[]{"It's been exactly five days!", "We met 12 days ago.", "A five-day streak!",
                "5일 만에 왔네!", "5일 만에 왔네", "3주 전", "It's been 5 days", "three days ago",
                "하루 만에 또 보네!", "두달 만이야!", "사흘 전에 말했지?", "일주일째야!", "Remember what we said yesterday?", "어제 말한 편지 있잖아."}) {
            assertThat(NpcMeeting.REUNION.allowsOpening(line)).as(line).isFalse();
        }
        for (var line : new String[]{"Remember that envelope from last time?", "One day I'd love to go there.",
                "지난번에 본 별 셋 기억나?", "며칠 만에 보니 반갑다!",
                "It's been a long day", "After a long day of baking", "After a day on the trail",
                "The festival is two days away", "It's rained three days in a row", "The festival is in two days.",
                "이 주전자 좀 봐", "이 일만 끝내고", "하루만 더", "오늘 하루 전부", "이틀 연속 비가 왔어"}) {
            assertThat(NpcMeeting.REUNION.allowsOpening(line)).as(line).isTrue();
        }
    }

    @Test
    void calendarDaysSelectAnIntroductionANextDayGreetingOrAReunionForEveryResident() {
        var today = LocalDate.of(2027, 1, 1);
        var visit = NpcVisitContext.resolve("RAIN", "MORNING", "HOME", null, 8);
        var reunionEn = new HashSet<String>();
        var reunionKo = new HashSet<String>();
        for (var npc : NpcMissionCatalog.values()) {
            var scene = NpcVisitGreeting.forVisit(npc, visit, today);
            var reunion = npc.openingGreeting(today, visit, NpcMeeting.REUNION, 1);
            assertThat(reunionEn.add(reunion.en().replace(scene.en(), ""))).as("%s", npc).isTrue();
            assertThat(reunionKo.add(reunion.ko().replace(scene.ko(), ""))).as("%s", npc).isTrue();
            var first = npc.openingGreeting(today, visit, NpcMeeting.since(Optional.empty(), today), 1);
            assertThat(first.en()).isEqualTo(npc.introEn);
            assertThat(first.ko()).isEqualTo(npc.introKo);
            assertThat(npc.openingGreeting(today, visit, NpcMeeting.since(Optional.of(today.minusDays(1)), today), 1))
                    .isEqualTo(scene);
            for (int days : new int[]{2, 4, 7, 32}) {
                var meeting = NpcMeeting.since(Optional.of(today.minusDays(days)), today);
                var greeting = npc.openingGreeting(today, visit, meeting, 1);
                if (npc.isShop()) {
                    assertThat(greeting.en()).endsWith(scene.en());
                    assertThat(greeting.ko()).endsWith(scene.ko());
                } else {
                    assertThat(greeting.en()).doesNotContain(scene.en());
                    assertThat(greeting.ko()).doesNotContain(scene.ko());
                }
                assertThat(greeting.en()).containsPattern("(?i)a while|long time no see");
                assertThat(greeting.ko()).contains("오랜만").doesNotContainPattern("\\d|어제|스트릭");
            }
        }
    }

    @Test
    void closeResidentsStillGreetWithTheSituationTheyAreIn() {
        var today = LocalDate.of(2027, 1, 1);
        for (var npc : NpcMissionCatalog.values()) {
            if (npc.isShop()) continue;
            for (var visit : java.util.List.of(NpcVisitContext.resolve("SNOW", "DAY", "VILLAGE", "IDLE", 12),
                    NpcVisitContext.resolve("CLEAR", "DAY", "VILLAGE", "FISH", 12),
                    NpcVisitContext.resolve("CLEAR", "MORNING", "HOME", null, 8))) {
                var scene = NpcVisitGreeting.forVisit(npc, visit, today);
                for (var meeting : java.util.List.of(NpcMeeting.NEXT_DAY, NpcMeeting.REUNION)) {
                    for (int level : new int[]{2, 5}) {
                        var greeting = npc.openingGreeting(today, visit, meeting, level);
                        assertThat(greeting.en()).as("%s %s %s", npc, meeting, visit).endsWith(" " + scene.en());
                        assertThat(greeting.ko()).as("%s %s %s", npc, meeting, visit).endsWith(" " + scene.ko());
                        assertThat(greeting.en()).isNotEqualTo(scene.en());
                    }
                }
            }
        }
    }

    private static NpcMissionCatalog.Mission dailyOpening(NpcMissionCatalog npc, LocalDate date,
                                                          NpcVisitContext visit, NpcMeeting meeting, int level) {
        return topic(npc, date, meeting, visit, level).greetedBy(npc.openingGreeting(date, visit, meeting, level));
    }

    private static NpcMissionCatalog.Mission topic(NpcMissionCatalog npc, LocalDate date, NpcMeeting meeting,
                                                    NpcVisitContext visit, int level) {
        var context = NpcStoryletContext.of(npc, date, visit, visit.snapshot(), null, level, 0, java.util.List.of());
        return npc.dailyTopic(meeting, visit, context);
    }

    @Test
    void residentsNeverShareTheSituationalGreetingEvenBeforeTheirTopicQuestion() {
        var date = LocalDate.of(2026, 12, 7);
        for (var location : NpcVisitContext.Location.values()) {
            for (var activity : NpcVisitContext.Activity.values()) {
                var visit = NpcVisitContext.resolve("CLEAR", "DAY", location.name(), activity.name(), 12);
                var english = new HashSet<String>();
                var korean = new HashSet<String>();
                for (var npc : NpcMissionCatalog.values()) {
                    var opening = dailyOpening(npc, date, visit, NpcMeeting.NEXT_DAY, 1);
                    var topic = topic(npc, date, NpcMeeting.NEXT_DAY, visit, 1);
                    String en = opening.openingEn().substring(0, opening.openingEn().length() - topic.openingEn().length()).strip();
                    String ko = opening.openingKo().substring(0, opening.openingKo().length() - topic.openingKo().length()).strip();
                    assertThat(english.add(en)).as("%s %s", npc, visit).isTrue();
                    assertThat(korean.add(ko)).isTrue();
                    assertTone(npc, ko);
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

                    for (var activity : NpcVisitContext.Activity.values()) {
                        var visit = new NpcVisitContext(weather, time, NpcVisitContext.Location.VILLAGE, activity);
                        var opening = dailyOpening(npc, date, visit, NpcMeeting.NEXT_DAY, 2);
                        assertThat(opening.openingEn()).endsWith("?");
                        assertPageBreaks(npc, opening);
                    }
                    var home = new NpcVisitContext(weather, time, NpcVisitContext.Location.HOME, null);
                    var first = dailyOpening(npc, date, home, NpcMeeting.FIRST, 1);
                    assertThat(first.openingEn().split("(?<=[.!?]) +")).hasSize(2);
                    assertPageBreaks(npc, first);
                }
            }
        }
    }

    private static void assertPageBreaks(NpcMissionCatalog npc, NpcMissionCatalog.Mission opening) {
        assertThat(opening.openingEn().split("(?<=[.!?]) +")).allMatch(sentence -> sentence.length() <= 60);
        assertTone(npc, opening.openingKo());
    }

    private static void assertTone(NpcMissionCatalog npc, String ko) {
        if (npc.isShop()) assertThat(ko).containsPattern("요[.!?]");
        else assertThat(ko).doesNotContainPattern("(요|니다|세요)[.!?]");
    }

    @Test
    void eachResidentSignsOffInPlaceInTheirOwnVoice() {
        for (var npc : NpcMissionCatalog.values()) {
            assertThat(npc.farewellEn).hasSizeLessThanOrEqualTo(60)
                    .doesNotContainIgnoringCase("head out", "go outside", "for a jog", "dough");
            assertThat(npc.farewellKo).doesNotContain("저는", "이웃님", "나가", "나갈", "달리러");
            assertTone(npc, npc.farewellKo);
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
                // 3D 모델·아이콘이 없는 유령 아이템은 선물로 주지 않는다.
                assertThat(item.files()).as(item.id()).isNotNull();
                assertThat(item.files().model()).as(item.id()).isNotNull();
                assertThat(item.files().icon()).as(item.id()).isNotNull();
                assertThat(candidate.nameEn()).containsPattern("[a-z]");
                var line = npc.giftLine(new com.writeloop.dto.NpcMissionDto.NeighborGift(
                        item.kind(), item.id(), item.id(), item.shopName(), candidate.nameEn(), null, null));
                assertThat(line.en()).contains(candidate.nameEn());
                assertThat(line.ko()).contains(item.shopName());
                assertTone(npc, line.ko());
                if (item.isFurniture()) {
                    assertThat(item.draw().path("removable").asBoolean()).isTrue();
                    owned.put(item.id(), 1);
                } else clothes.add(item.id());
            }
            assertThat(NpcNeighborGiftService.choose(npc, clothes, owned).item().isFurniture()).isTrue();
            var pool = NpcNeighborGiftService.pool(npc);
            assertThat(pool).as(npc.id).hasSizeGreaterThanOrEqualTo(4)
                    .extracting(NpcNeighborGiftService.Candidate::type).doesNotHaveDuplicates();
        }
    }

    @Test
    void giftsPreferUnownedItemsThenTheLeastOwnedFurniture() {
        var npc = NpcMissionCatalog.ARTHUR;
        assertThat(NpcNeighborGiftService.choose(npc, Set.of(), Map.of()).type()).isEqualTo("books");
        assertThat(NpcNeighborGiftService.choose(npc, Set.of(), Map.of("books", 1, "frame", 1)).type()).isEqualTo("nightstand");
        var all = Map.of("books", 2, "frame", 1, "nightstand", 3, "lamp", 2);
        assertThat(NpcNeighborGiftService.choose(npc, Set.of(), all).type()).isEqualTo("frame");
        var chloe = NpcMissionCatalog.CHLOE;
        assertThat(NpcNeighborGiftService.choose(chloe, Set.of("mufflerRed"), Map.of("rug", 1)).type())
                .isEqualTo("wear-top-tide-sailor");
    }

    @Test
    void eachNeighborHasDistinctPlayableMissions() {
        for (var npc : NpcMissionCatalog.values()) {
            var keys = new HashSet<String>();
            int period = npc.isShop() ? 4 : 7;
            assertThat(npc.missions).hasSize(period);
            for (var mission : npc.missions) {
                assertThat(keys.add(mission.key())).isTrue();
                assertThat(mission.openingEn()).isNotBlank();
                assertThat(mission.openingKo()).isNotBlank();
                assertThat(mission.guideKo()).isNotBlank();
                assertTranslated(mission);
            }
        }
    }
    @Test
    void shopGreetingsVaryAtTheSameHourAndQuestionsStayDistinctAcrossBothPools() {
        var start = LocalDate.ofEpochDay(0);
        var visit = NpcVisitContext.resolve("CLEAR", "DAY", "HOME", null, 12);
        for (var npc : NpcMissionCatalog.values()) {
            if (!npc.isShop()) continue;
            var greetingsEn = new HashSet<String>();
            var greetingsKo = new HashSet<String>();
            var questionsEn = new HashSet<String>();
            var questionsKo = new HashSet<String>();
            for (int day = 0; day < 4; day++) {
                var date = start.plusDays(day);
                var greeting = npc.openingGreeting(date, visit, NpcMeeting.NEXT_DAY, 2);
                assertThat(greetingsEn.add(greeting.en())).as(npc.id).isTrue();
                assertThat(greetingsKo.add(greeting.ko())).as(npc.id).isTrue();
                var mission = npc.missions.get(day);
                assertThat(questionsEn.add(mission.openingEn())).as("%s: %s", npc, mission.openingEn()).isTrue();
                assertThat(questionsKo.add(mission.openingKo())).as("%s: %s", npc, mission.openingKo()).isTrue();
            }
        }
    }

    @Test
    void everyEpisodeDayHasTranslatedChips() {
        for (var episode : NpcEpisode.values()) {
            for (int day = 1; day <= episode.dayCount(); day++) assertTranslated(episode.seed(day));
        }
    }

    @Test
    void outdoorGreetingsAvoidTimeOfDayAndUnrelatedHobbyReferences() {
        var date = LocalDate.ofEpochDay(0);
        for (var npc : NpcMissionCatalog.values()) {
            if (npc.isShop()) continue;
            for (var weather : NpcVisitContext.Weather.values()) {
                for (var activity : NpcVisitContext.Activity.values()) {
                    var visit = new NpcVisitContext(weather, NpcVisitContext.Time.DAY, NpcVisitContext.Location.VILLAGE, activity);
                    var line = NpcVisitGreeting.forVisit(npc, visit, date);
                    assertThat(line.en()).as("%s %s", npc, visit).doesNotContainIgnoringCase(
                            "morning", "afternoon", "evening", "tonight", "postcard", "letters dancing",
                            "beat", "bass line", "groove", "toast", "cookies", "powdered sugar");
                    assertThat(line.ko()).doesNotContain("아침", "저녁", "엽서", "박자", "리듬", "토스트", "쿠키");
                }
            }
        }
    }

    @Test
    void everyOutdoorActivityHasABilingualReactionAndIsIgnoredInside() {
        var date = LocalDate.of(2026, 12, 5);
        for (var activity : NpcVisitContext.Activity.values()) {
            var outside = NpcVisitContext.resolve("CLEAR", "EVENING", "VILLAGE", activity.name(), 0);
            var visit = dailyOpening(NpcMissionCatalog.LUNA, date, outside, NpcMeeting.NEXT_DAY, 1);
            String activityWord = switch (activity) {
                case IDLE -> "village";
                case WALK -> "walk";
                case BENCH_READ -> "reading";
                case BENCH_DAYDREAM -> "bench";
                case FISH -> "float";
                case JOG -> "ran";
                case WATER -> "watering can";
                case SOCIAL -> "chat";
            };
            assertThat(visit.openingEn()).contains(activityWord).endsWith("?");
            assertThat(visit.openingKo()).isNotBlank();
            if (activity == NpcVisitContext.Activity.WATER || activity == NpcVisitContext.Activity.FISH
                    || activity == NpcVisitContext.Activity.BENCH_READ) {
                var snow = NpcVisitContext.resolve("SNOW", "EVENING", "VILLAGE", activity.name(), 0);
                assertThat(snow.activity()).isEqualTo(NpcVisitContext.Activity.IDLE);
                assertThat(NpcVisitGreeting.forVisit(NpcMissionCatalog.LUNA, snow, date).en()).containsIgnoringCase("snow").doesNotContain(activityWord);
            }
            var home = NpcVisitContext.resolve("THUNDERSTORM", "DAY", "HOME", activity.name(), 0);
            assertThat(home.activity()).isNull();
            assertThat(dailyOpening(NpcMissionCatalog.LUNA, date, home, NpcMeeting.NEXT_DAY, 1).openingEn())
                    .startsWith("Found an old record I thought I'd lost.");
        }
    }

    private static void assertTranslated(NpcMissionCatalog.Mission mission) {
        assertThat(mission.phrases()).as(mission.key()).hasSize(2).allSatisfy(phrase -> {
            assertThat(phrase.phraseEn()).containsPattern("[a-zA-Z]").doesNotContain(".", "?", "!", "…");
            if (!phrase.phraseEn().contains("___")) {
                assertThat(phrase.phraseEn()).as("word or phrase in %s", mission.key()).matches("[a-z][a-zA-Z ,'-]*");
            }
            assertThat(phrase.phraseEn()).doesNotContainIgnoringCase("Tomorrow sounds lovely", "What time shall we meet");
            assertThat(phrase.meaningKo()).containsPattern("[가-힣]");
            assertThat(phrase.meaningKo().contains("___")).isEqualTo(phrase.phraseEn().contains("___"));
        });
    }
}
