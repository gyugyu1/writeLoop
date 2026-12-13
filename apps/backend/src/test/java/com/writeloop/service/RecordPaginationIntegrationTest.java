package com.writeloop.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.writeloop.dto.NowInEnglishEntryDto;
import com.writeloop.dto.NowInEnglishEntryRequestDto;
import com.writeloop.dto.NowInEnglishEntrySyncRequestDto;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;

class RecordPaginationIntegrationTest extends IntegrationTestSupport {
    private static final String DIARY = "/api/diary/entries";
    private static final String SAVED = "/api/saved-expressions";
    private static final String NOW = "/api/now-in-english/entries";

    @Autowired AccessTokenService tokens;
    @Autowired NowInEnglishEntryService now;

    @Test
    void diaryUsesBothCursorFieldsAndSkipsAttemptsOnlyForSummary() {
        long user = user();
        String prefix = UUID.randomUUID().toString();
        for (int i = 0; i < 3; i++) {
            jdbc.update("""
                    insert into diary_entries (id,user_id,entry_text,tags_json,created_at,updated_at)
                    values (?,?,'Search me',json_array('tag'),?,?)
                    """, prefix + i, user, "2025-01-0" + (3 - i), i == 0 ? "2025-01-04" : "2025-01-05");
        }
        jdbc.update("""
                insert into diary_attempts (entry_id,attempt_no,diary_text,score,feedback_summary,
                    strengths_json,corrections_json,model_answer,rewrite_challenge)
                values (?,1,'draft',85,'good',json_array(),json_array(),'answer','retry')
                """, prefix + 2);

        var legacy = get(DIARY, user);
        assertThat(legacy).hasSize(3);
        assertThat(legacy.at("/0/entryId").asText()).isEqualTo(prefix + 0);
        assertThat(legacy.at("/2/attempts/0/feedback").isObject()).isTrue();
        assertThat(get(DIARY + "/" + prefix + 2, user)).isEqualTo(legacy.get(2));

        var first = get(DIARY + "?summaryOnly=true&limit=0", user);
        assertThat(first).hasSize(1);
        var item = first.get(0);
        assertThat(item.has("attempts")).isFalse();
        assertThat(item.required("entryId").asText()).isEqualTo(prefix + 2);
        assertThat(item.required("content").asText()).isEqualTo("Search me");
        assertThat(item.at("/tags/0").asText()).isEqualTo("tag");
        String cursor = item.required("updatedAt").asText() + "," + item.required("entryId").asText();
        var next = get(DIARY + "?limit=2&before=" + cursor, user);
        assertThat(next).extracting(e -> e.required("entryId").asText()).containsExactly(prefix + 1, prefix + 0);
        assertThat(next.get(0).has("attempts")).isTrue();
        assertThat(request(DIARY + "?before=invalid", user).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    void diaryClampsLargePagesWithoutCappingLegacyList() {
        long user = user();
        jdbc.update("""
                insert into diary_entries (id,user_id,entry_text)
                with recursive seq(n) as (select 1 union all select n+1 from seq where n<101)
                select concat(?, '-', n), ?, 'test' from seq
                """, UUID.randomUUID().toString(), user);
        assertThat(get(DIARY + "?limit=101&summaryOnly=true", user)).hasSize(100);
        assertThat(get(DIARY, user)).hasSize(101);
    }

    @Test
    void savedPagesUseExclusiveIdWithoutRestrictingDailyReviewToFirstPage() {
        long user = user();
        jdbc.update("""
                insert into saved_expressions(user_id,expression,normalized_expression,source_type,
                    last_saved_at,created_at,updated_at)
                with recursive seq(n) as (select 1 union all select n+1 from seq where n<101)
                select ?,concat('word',n),concat('word',n),'DIARY_EXPRESSION',
                       now() - interval n minute, '2025-01-01',now() from seq order by n
                """, user);
        var first = get(SAVED + "?limit=0", user);
        assertThat(first).hasSize(1);
        assertThat(first.at("/0/expression").asText()).isEqualTo("word101");
        assertThat(first.at("/0/reviewCandidate").booleanValue()).isFalse();
        var second = get(SAVED + "?limit=200&beforeId=" + first.at("/0/id").asLong(), user);
        assertThat(second).hasSize(100);
        assertThat(second.at("/0/expression").asText()).isEqualTo("word100");
        assertThat(second.at("/99/reviewCandidate").booleanValue()).isTrue();
        assertThat(get(SAVED + "?limit=200", user)).hasSize(100);
        var legacy = get(SAVED, user);
        assertThat(legacy).hasSize(101);
        assertThat(legacy.get(0)).isEqualTo(second.get(99));
    }

    @Test
    void nowRetains120DefaultAndPagesByExclusiveInstant() {
        long user = user();
        Instant start = Instant.parse("2025-01-01T00:00:00.123456Z");
        var entries = IntStream.range(0, 121).mapToObj(i -> new NowInEnglishEntryRequestDto(
                "entry" + i, "text", null, null, null, start.plusSeconds(i))).toList();
        now.syncEntries(user, new NowInEnglishEntrySyncRequestDto(entries));
        assertThat(get(NOW, user)).hasSize(120);
        now.syncEntries(user, new NowInEnglishEntrySyncRequestDto(List.of(entries.getLast())));
        var legacy = get(NOW, user);
        assertThat(legacy).hasSize(120);
        assertThat(get(NOW + "?limit=200", user)).isEqualTo(legacy);
        var page = get(NOW + "?limit=-1", user);
        assertThat(page).hasSize(1);
        assertThat(page.at("/0/id").asText()).isEqualTo("entry120");
        var next = get(NOW + "?limit=2&before=" + page.at("/0/createdAt").asText(), user);
        assertThat(next).extracting(e -> e.required("id").asText()).containsExactly("entry119", "entry118");
        assertThat(get(NOW + "?before=" + legacy.at("/119/createdAt").asText(), user)).hasSize(1);
    }

    @Test
    void batchSyncUpdatesOnlyOwnedEntriesAndKeepsOriginalTimeAndFirstDuplicate() {
        long owner = user();
        long other = user();
        Instant original = Instant.parse("2025-01-01T00:00:00Z");
        var seed = new NowInEnglishEntrySyncRequestDto(List.of(
                new NowInEnglishEntryRequestDto("shared", "old", null, null, null, original)));
        now.syncEntries(owner, seed);
        now.syncEntries(other, seed);
        var result = now.syncEntries(owner, new NowInEnglishEntrySyncRequestDto(List.of(
                new NowInEnglishEntryRequestDto("SHARED", "new", null, null, null, original.plusSeconds(1)),
                new NowInEnglishEntryRequestDto("second", " first   value ", "shared", "old", null, original.plusSeconds(2)),
                new NowInEnglishEntryRequestDto("second", "ignored", null, null, null, original))));
        assertThat(result).extracting(NowInEnglishEntryDto::text).containsExactly("first value", "new");
        assertThat(result.getFirst().polishedFromEntryId()).isEqualTo("shared");
        assertThat(result.getLast().createdAt()).isEqualTo(original);
        assertThat(get(NOW, other).at("/0/text").asText()).isEqualTo("old");
    }

    private long user() {
        String email = UUID.randomUUID() + "@example.com";
        jdbc.update("insert into users(email,password_hash,display_name) values (?,'unused',?)", email, email);
        return jdbc.queryForObject("select id from users where email=?", Long.class, email);
    }

    private JsonNode get(String path, long user) {
        var response = request(path, user);
        assertThat(response.getStatusCode()).as(path + " " + response.getBody()).isEqualTo(HttpStatus.OK);
        return response.getBody();
    }

    private ResponseEntity<JsonNode> request(String path, long user) {
        var headers = new HttpHeaders();
        headers.setBearerAuth(tokens.issueAccessToken(user));
        return rest.exchange(path, HttpMethod.GET, new HttpEntity<>(headers), JsonNode.class);
    }
}
