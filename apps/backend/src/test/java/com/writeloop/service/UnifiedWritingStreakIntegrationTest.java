package com.writeloop.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class UnifiedWritingStreakIntegrationTest extends IntegrationTestSupport {
    @Autowired private AccessTokenService tokens;
    @Autowired private ObjectMapper mapper;

    @Test
    void historyAndHomeShareTheSignedInUsersSubmissionDays() throws Exception {
        LocalDate today = LocalDate.now(ZoneId.of("Asia/Seoul"));
        long user = newUser();
        question(user, today.minusDays(2), "COMPLETED");
        question(user, today, "IN_PROGRESS");
        diary(user, today.minusDays(5), today.minusDays(1));
        diary(user, today, null);
        now(user, today);
        now(user, today);
        question(newUser(), today, "COMPLETED");

        JsonNode status = get(user, "/api/history/today-status");
        assertThat(status).isEqualTo(mapper.readTree("""
                {"date":"%s","completed":false,"completedSessions":0,"startedSessions":1,
                 "streakDays":3,"totalAnswerSessions":0,"totalWrittenSentences":0,
                 "unifiedCompletedToday":true,"unifiedStreakDays":3,"questionStreakDays":0,
                 "diaryStreakDays":1,"nowStreakDays":1,"todayCompletedModes":["NOW"]}
                """.formatted(today)));
        assertThat(get(user, "/api/mobile/home").required("todayStatus")).isEqualTo(status);
    }

    @Test
    void allThreeModesCountOnceInFixedOrderEvenWithABackdatedDiary() throws Exception {
        LocalDate today = LocalDate.now(ZoneId.of("Asia/Seoul"));
        long user = newUser();
        now(user, today);
        diary(user, today.minusDays(1), today);
        question(user, today, "COMPLETED");

        JsonNode status = get(user, "/api/history/today-status");
        assertThat(status.required("completed").booleanValue()).isTrue();
        assertThat(status.required("completedSessions").intValue()).isOne();
        assertThat(status.required("unifiedStreakDays").intValue()).isOne();
        assertThat(status.required("todayCompletedModes"))
                .isEqualTo(mapper.readTree("[\"QUESTION\",\"DIARY\",\"NOW\"]"));
        assertThat(get(user, "/api/mobile/home").required("todayStatus")).isEqualTo(status);
    }

    private JsonNode get(long user, String path) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(tokens.issueAccessToken(user));
        var response = rest.exchange(path, HttpMethod.GET, new HttpEntity<>(headers), JsonNode.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        return response.getBody();
    }

    private long newUser() {
        String name = "streak-" + UUID.randomUUID();
        jdbc.update("insert into users (email, password_hash, display_name) values (?, 'unused', ?)",
                name + "@example.com", name);
        return jdbc.queryForObject("select id from users where display_name = ?", Long.class, name);
    }

    private void question(long user, LocalDate date, String status) {
        jdbc.update("""
                insert into answer_sessions (id, prompt_id, user_id, status, created_at, updated_at)
                select ?, id, ?, ?, ?, ? from prompts limit 1
                """, UUID.randomUUID().toString(), user, status, date.atStartOfDay(), date.atStartOfDay());
    }

    private void diary(long user, LocalDate entryDate, LocalDate submitted) {
        String id = UUID.randomUUID().toString();
        jdbc.update("""
                insert into diary_entries (id, user_id, entry_text, entry_date, is_draft)
                values (?, ?, 'I walked.', ?, ?)
                """, id, user, entryDate, submitted == null);
        if (submitted != null) {
            jdbc.update("""
                    insert into diary_attempts (entry_id, attempt_no, diary_text, score, feedback_summary,
                        strengths_json, corrections_json, model_answer, rewrite_challenge, created_at)
                    values (?, 1, 'I walked.', 75, '', '[]', '[]', '', '', ?)
                    """, id, submitted.atStartOfDay());
        }
    }

    private void now(long user, LocalDate date) {
        jdbc.update("""
                insert into now_in_english_entries (entry_id, user_id, entry_text, entry_date, created_at)
                values (?, ?, 'I walked.', ?, now())
                """, UUID.randomUUID().toString(), user, date);
    }
}
