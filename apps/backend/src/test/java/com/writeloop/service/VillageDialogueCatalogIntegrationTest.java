package com.writeloop.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.VillageDialoguePackDto.Line;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

class VillageDialogueCatalogIntegrationTest extends IntegrationTestSupport {
    private static final String PATH = "/api/village/dialogue-pack";
    private static final Pattern META = Pattern.compile(
            "(?i)\\b(?:level|xp|points?|mission|streak|quest|bonus|day\\s+\\d+)\\b|lv\\.|레벨|우정\\s*\\+|미션|퀘스트|연속\\s*학습|점수|보너스|\\+\\d+룹");
    @Autowired ObjectMapper json;

    @Test
    void seededRevisitsMatchBundledTranslationsAndUseOutdoorVariants() throws Exception {
        var pack = new VillageDialoguePackService(jdbc, Clock.systemUTC()).current();
        try (var input = getClass().getResourceAsStream("/npc/revisit-lines.json")) {
            Map<String, List<Line>> bundled = json.readValue(input, new TypeReference<>() {});
            for (var npc : NpcMissionCatalog.values()) {
                var tiers = pack.revisitLines().get(npc.id);
                var lines = bundled.get(npc.id);
                if (npc.isShop()) {
                    assertThat(tiers.get("tier_1").getFirst()).as("%s 첫 재방문", npc).isEqualTo(lines.getFirst());
                    continue;
                }
                var seeded = List.of("tier_1", "tier_2", "tier_3").stream()
                        .flatMap(tier -> tiers.get(tier).stream()).toList();
                // 실내 전용 대사만 건너뛰고 앱의 단계별 순서와 번역 쌍을 지킨다.
                assertThat(seeded).hasSize(9).extracting(Line::en).allSatisfy(en -> assertThat(en)
                        .doesNotContainIgnoringCase("come in", "mind the mushrooms", "warm here", "greenhouse", "make yourself at home"));
                assertThat(lines).as("%s 야외 재방문", npc).containsSubsequence(seeded.toArray(Line[]::new));
            }
        }
    }

    @Test
    void anonymousGetReturnsBilingualSlotsAndOnlyGetIsPublic() throws Exception {
        var response = rest.getForEntity(PATH, String.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        var pack = json.readTree(response.getBody());
        assertThat(pack.properties()).extracting(java.util.Map.Entry::getKey)
                .containsExactlyInAnyOrder("version", "shopChatter", "revisitLines");
        assertThat(LocalDate.parse(pack.required("version").asText())).isNotNull();
        var shops = pack.required("shopChatter");
        assertThat(shops.size()).isEqualTo(4);
        for (String npc : List.of("arthur", "chloe", "leo", "celine")) {
            var slots = shops.required(npc);
            assertThat(slots.findValuesAsText("ko")).allMatch(line -> java.util.Arrays.stream(line.split("(?<=[.!?]) +"))
                    .allMatch(sentence -> sentence.matches(".*[요죠][.!?]$")));
            assertThat(slots.size()).isEqualTo(21);
            for (String key : List.of("default", "familiar_2", "familiar_3", "weather_clear", "weather_clear_night",
                    "weather_cloudy", "weather_rain", "weather_snow")) checkLines(slots.required(key), 1);
            for (String period : List.of("morning", "afternoon", "evening", "night")) {
                for (String prefix : List.of("", "familiar_2_", "familiar_3_")) {
                    checkLines(slots.required(prefix + "time_" + period), 1);
                }
            }
            checkLines(slots.required("neighbor"), 3);
        }
        // Greetings for familiarity tiers 2 and 3 must never be mixed into the first-visit time slots.
        assertThat(jdbc.queryForList(
                "SELECT line_key FROM village_dialogue_lines WHERE slot LIKE 'time\\_%'", String.class))
                .hasSize(16).allMatch(key -> key.endsWith("_1"));
        assertThat(jdbc.queryForList(
                "SELECT line_key FROM village_dialogue_lines WHERE slot LIKE 'familiar\\_2\\_time\\_%'", String.class))
                .hasSize(16).allMatch(key -> key.endsWith("_2"));
        assertThat(jdbc.queryForList(
                "SELECT line_key FROM village_dialogue_lines WHERE slot LIKE 'familiar\\_3\\_time\\_%'", String.class))
                .hasSize(16).allMatch(key -> key.endsWith("_3"));
        var residents = pack.required("revisitLines");
        assertThat(residents.size()).isEqualTo(10);
        for (String npc : List.of("arthur", "chloe", "leo", "celine", "bruno")) {
            var slots = residents.required(npc);
            for (String tier : List.of("tier_1", "tier_2", "tier_3")) {
                var lines = slots.required(tier);
                checkLines(lines, 3);
                // 상점은 대화 종료 후 답장을 쓸 수 없는 재회 화면에도 이 대사를 쓴다.
                assertThat(lines.findValuesAsText("en")).doesNotHaveDuplicates().noneMatch(line -> line.contains("?"));
                assertThat(lines.findValuesAsText("ko")).doesNotHaveDuplicates()
                        .allMatch(line -> !line.contains("?") && line.matches(".*요[.!]$"));
            }
        }
        for (String npc : List.of("oliver", "hazel", "milo", "luna", "kyle")) {
            var slots = residents.required(npc);
            assertThat(slots.findValuesAsText("en")).allSatisfy(line -> assertThat(line)
                    .doesNotContainIgnoringCase("come in", "come on in", "saved you a bite", "seat by the fire",
                            "hear my new tune", "got a story for you"));
            assertThat(slots.size()).isEqualTo(3);
            for (String key : List.of("tier_1", "tier_2", "tier_3")) checkLines(slots.required(key), 3);
        }
        assertThat(rest.exchange(PATH, HttpMethod.POST, HttpEntity.EMPTY, String.class).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);
    }

    private void checkLines(JsonNode lines, int count) {
        assertThat(lines.isArray()).isTrue();
        assertThat(lines.size()).isEqualTo(count);
        for (var line : lines) {
            assertThat(line.size()).isEqualTo(2);
            for (String language : List.of("en", "ko")) {
                assertDialogue(line.required(language).textValue());
            }
        }
    }

    private void assertDialogue(String text) {
        assertThat(text).isNotBlank().hasSizeLessThanOrEqualTo(60).doesNotContainPattern(META);
    }

    @Test
    void smalltalkCatalogAndSessionColumnsAreDropped() {
        assertThat(jdbc.queryForObject("""
                SELECT COUNT(*) FROM information_schema.tables
                WHERE table_schema = DATABASE() AND table_name = 'npc_smalltalk_catalog'
                """, Integer.class)).isZero();
        assertThat(jdbc.queryForObject("""
                SELECT COUNT(*) FROM information_schema.columns
                WHERE table_schema = DATABASE() AND table_name = 'npc_mission_sessions' AND column_name LIKE 'smalltalk%'
                """, Integer.class)).isZero();
    }

    @Test
    void packHonorsBothDateBoundsAndSortsTiesById() {
        String prefix = UUID.randomUUID().toString();
        var day = LocalDate.of(2031, 3, 5);
        var service = new VillageDialoguePackService(jdbc, Clock.fixed(day.atStartOfDay().toInstant(ZoneOffset.UTC),
                ZoneOffset.UTC));
        try {
            insertLine(prefix, "first", -1, true, day, day);
            insertLine(prefix, "second", -1, true, day, null);
            insertLine(prefix, "earlier", -2, true, null, day);
            insertLine(prefix, "future", -3, true, day.plusDays(1), null);
            insertLine(prefix, "expired", -3, true, null, day.minusDays(1));
            insertLine(prefix, "inactive", -3, false, null, null);
            var pack = service.current();
            assertThat(pack.version()).isEqualTo(day.toString());
            assertThat(pack.shopChatter().get("arthur").get("default")).extracting(line -> line.en())
                    .containsExactly("earlier", "first", "second", "Welcome! Please take a closer look at the details.");
        } finally {
            jdbc.update("DELETE FROM village_dialogue_lines WHERE line_key LIKE ?", prefix + "%");
        }
    }

    private void insertLine(String prefix, String text, int order, boolean active, LocalDate start, LocalDate end) {
        jdbc.update("""
                INSERT INTO village_dialogue_lines (line_key, scope, speaker_id, slot, text_en, text_ko,
                                                     sort_order, active, starts_at, ends_at)
                VALUES (?, 'shop_chatter', 'arthur', 'default', ?, '테스트', ?, ?, ?, ?)
                """, prefix + text, text, order, active, start, end);
    }
}
