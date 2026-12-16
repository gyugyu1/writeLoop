package com.writeloop.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.writeloop.persistence.UserFeedbackEntity;
import com.writeloop.persistence.UserFeedbackRepository;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.*;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

@TestPropertySource(properties = {"app.admin.emails=ops-test@example.com,ops-legacy@example.com,retention-admin@example.com,retention-query-admin@example.com,review-admin@example.com",
        "app.admin.metrics-excluded-emails=retention-hidden@example.com"})
class AdminOperationsIntegrationTest extends IntegrationTestSupport {
    @Autowired AccessTokenService tokens;
    @Autowired AdminReviewService reviews;
    @Autowired UserFeedbackRepository feedback;
    @Autowired AdminWebhookService hooks;
    @MockitoBean AdminWebhookClient client;
    private static final String PERIOD = "?from=2004-06-01&to=2004-06-02";

    private long user(String email) {
        jdbc.update("INSERT INTO users(email,password_hash,display_name) VALUES (?,'unused',?)", email,email);
        return jdbc.queryForObject("SELECT id FROM users WHERE email=?", Long.class, email);
    }

    private ResponseEntity<JsonNode> call(long user, HttpMethod method, String endpoint, Object body) {
        var headers = new HttpHeaders();
        headers.setBearerAuth(tokens.issueAccessToken(user));
        return rest.exchange("/api/admin/" + endpoint, method, new HttpEntity<>(body, headers), JsonNode.class);
    }

    private JsonNode get(long user, String endpoint) {
        var response = call(user, HttpMethod.GET, endpoint, null);
        assertThat(response.getStatusCode()).as(endpoint).isEqualTo(HttpStatus.OK);
        return response.getBody();
    }

    private void question(Long userId, String prompt, String session, String snapshot, String time) {
        jdbc.update("""
                INSERT INTO coach_interactions(request_id,user_id,prompt_id,answer_session_id,answer_snapshot,
                    prompt_topic,prompt_difficulty,prompt_question_en,prompt_question_ko,prompt_tip,user_question,
                    normalized_question,query_mode,analysis_payload_json,coach_reply,expressions_json,response_source,created_at)
                VALUES (?,?,?,?,?,'topic','EASY','','','','ask','ask','FREE','{}','reply','["phrase"]','mock',?)
                """, UUID.randomUUID().toString(), userId, prompt, session, snapshot, "2007-07-01 " + time);
    }

    @Test
    void reviewQuestionsAndReflections() {
        long admin = user("review-admin@example.com");
        long writer = user(UUID.randomUUID() + "@example.com");
        String period = "?from=2007-07-01&to=2007-07-01";
        checkSessionQuestions(admin, writer, period);
        checkDiaryQuestions(admin, writer, period);
        checkNowQuestions(admin, writer, period);
        checkReflections(admin, writer, period);
    }

    private void checkSessionQuestions(long admin, long writer, String period) {
        String prompt = jdbc.queryForObject("SELECT id FROM prompts LIMIT 1", String.class);
        String first = UUID.randomUUID().toString();
        String second = UUID.randomUUID().toString();
        String guest = UUID.randomUUID().toString();
        jdbc.update("""
                INSERT INTO answer_sessions(id,prompt_id,user_id,guest_id,created_at,updated_at) VALUES
                (?,?,?,NULL,'2007-07-01 12:00','2007-07-01 12:01'),
                (?,?,?,NULL,'2007-07-01 12:10','2007-07-01 12:12'),
                (?,?,NULL,?,'2007-07-01 12:10','2007-07-01 12:12')
                """, first,prompt,writer,second,prompt,writer,guest,prompt,guest);
        question(writer, prompt, second, null, "10:00");
        question(writer, prompt, null, null, "12:09");
        question(null, prompt, guest, null, "12:09");
        question(null, prompt, null, null, "12:09");
        String path = "feedback-reviews/sessions";
        for (String id : new String[]{first,second,guest}) {
            var item = get(admin, path + period + "&query=" + id).at("/items/0");
            var questions = get(admin, path + "/" + id).required("coachInteractions");
            int expected = id.equals(first) ? 0 : id.equals(second) ? 2 : 1;
            assertThat(item.required("coachQuestionCount").asInt()).isEqualTo(expected);
            assertThat(questions.size()).isEqualTo(expected);
            if (expected > 0) {
                assertThat(questions.at("/0/matchType").asText()).isEqualTo("EXACT");
                assertThat(questions.at("/0/expressions/0").asText()).isEqualTo("phrase");
                assertThat(questions.at("/0/usedExpressions").isArray()).isTrue();
            }
            if (expected == 2) assertThat(questions.at("/1/matchType").asText()).isEqualTo("TIME_WINDOW");
        }
    }

    private void checkDiaryQuestions(long admin, long writer, String period) {
        String diary = UUID.randomUUID().toString();
        jdbc.update("""
                INSERT INTO diary_entries(id,user_id,entry_text,is_draft,created_at,updated_at)
                VALUES (?,?,'draft body',1,'2007-07-01 12:00','2007-07-01 12:01')
                """, diary,writer);
        jdbc.update("""
                INSERT INTO diary_attempts(entry_id,attempt_no,diary_text,score,feedback_summary,
                    strengths_json,corrections_json,model_answer,rewrite_challenge,created_at)
                VALUES (?,1,'first try',70,'','[]','[]','','','2007-07-01 13:00')
                """, diary);
        question(writer, "diary-free-writing", null, " First   TRY ", "08:00");
        question(writer, "diary-free-writing", null, "draft body", "08:00");
        question(writer, "diary-free-writing", null, null, "13:15");
        question(writer, "diary-free-writing", null, null, "13:16");
        var item = get(admin, "feedback-reviews/diaries" + period).at("/items/0");
        assertThat(item.required("draft").booleanValue()).isTrue();
        assertThat(item.required("coachQuestionCount").asInt()).isEqualTo(3);
        assertThat(item.at("/coachInteractions/0/answerSnapshot").asText()).isEqualTo(" First   TRY ");
        assertThat(item.at("/coachInteractions/0/matchType").asText()).isEqualTo("SNAPSHOT");
        assertThat(item.at("/coachInteractions/1/matchType").asText()).isEqualTo("SNAPSHOT");
        assertThat(item.at("/coachInteractions/2/matchType").asText()).isEqualTo("TIME_WINDOW");
    }

    private void checkNowQuestions(long admin, long writer, String period) {
        jdbc.update("""
                INSERT INTO now_in_english_entries(entry_id,user_id,entry_text,entry_date,created_at,polished_from_text)
                VALUES ('later',?,'polished','2007-07-01','2007-07-01 12:10','old text'),
                       ('earlier',?,'original','2007-07-01','2007-07-01 12:00',NULL),
                       ('other',?,'unrelated','2007-07-02','2007-07-02 12:00',NULL)
                """, writer,writer,writer);
        String prompt = "now-in-english-free-writing";
        question(writer, prompt, null, "old text", "10:09");
        question(writer, prompt, null, " OLD  text ", "12:00");
        question(writer, prompt, null, null, "12:09");
        String path = "feedback-reviews/now-in-english" + period + "&size=1";
        var item = get(admin, path).at("/items/0");
        assertThat(item.required("coachQuestionCount").asInt()).isEqualTo(2);
        assertThat(item.at("/coachInteractions/0/matchType").asText()).isEqualTo("SNAPSHOT");
        assertThat(item.at("/coachInteractions/1/matchType").asText()).isEqualTo("TIME_WINDOW");
        assertThat(get(admin, path + "&page=1").at("/items/0").required("coachQuestionCount").asInt()).isZero();
    }

    private void checkReflections(long admin, long writer, String period) {
        for (long id : new long[]{admin,writer}) {
            jdbc.update("""
                    INSERT INTO now_in_english_reflections(user_id,reflection_date,entry_count,entry_signature,
                        headline_ko,summary_ko,highlights_json,pattern_ko,gentle_correction_ko,next_action_ko,
                        next_action_example_en,expressions_json,closing_ko)
                    VALUES (?,'2007-07-01',2,'sig','title','summary','["highlight"]','pattern','needle',
                            'next','example','[{"en":"sample"}]','closing')
                    """, id);
        }
        String path = "feedback-reviews/now-reflections" + period;
        var page = get(admin, path + "&query=needle");
        assertThat(page.required("totalCount").asInt()).isOne();
        assertThat(page.at("/summary/totalReflections").asInt()).isOne();
        assertThat(page.at("/summary/totalCoveredEntries").asInt()).isEqualTo(2);
        assertThat(page.at("/summary/avgEntriesPerReflection").asDouble()).isEqualTo(2);
        var item = page.at("/items/0");
        assertThat(item.required("userId").asLong()).isEqualTo(writer);
        assertThat(item.at("/highlightsKo/0").asText()).isEqualTo("highlight");
        assertThat(item.at("/expressions/0/en").asText()).isEqualTo("sample");
        assertThat(item.required("entries").size()).isEqualTo(2);
        assertThat(item.at("/entries/0/text").asText()).isEqualTo("original");
        assertThat(item.at("/entries/1/polishedFromText").asText()).isEqualTo("old text");
        var empty = get(admin, path + "&query=missing");
        assertThat(empty.required("totalCount").asInt()).isZero();
        assertThat(empty.at("/summary/avgEntriesPerReflection").isNull()).isTrue();
    }

    @Test
    void retentionChecksAdminAndValidatesQuery() {
        long other = user("ops-queries@example.com");
        String path = "metrics/retention";
        assertThat(call(other, HttpMethod.GET, path, null).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        long authorized = user("retention-query-admin@example.com");
        for (String query : new String[]{"from=2025-02-29", "to=", "from=2025-01-02&to=2025-01-01",
                "from=2025-01-01&to=2025-06-30", "platform=WEB", "provider=GITHUB", "granularity=MONTHLY"}) {
            assertThat(call(authorized, HttpMethod.GET, path + "?" + query, null).getStatusCode())
                    .as(query).isEqualTo(HttpStatus.BAD_REQUEST);
        }
        var today = java.time.LocalDate.now(java.time.ZoneId.of("Asia/Seoul"));
        var defaults = get(authorized, path);
        assertThat(defaults.required("from").asText()).isEqualTo(today.minusDays(29).toString());
        assertThat(defaults.required("to").asText()).isEqualTo(today.toString());
        assertThat(defaults.required("days").asInt()).isEqualTo(30);
        assertThat(defaults.required("granularity").asText()).isEqualTo("WEEKLY");
        assertThat(get(authorized, path + "?to=" + today.plusDays(3)).at("/segments/asOf").asText())
                .isEqualTo(today.toString());
        assertThat(get(authorized, path + "?from=2025-01-01&to=2025-06-29").required("days").asInt()).isEqualTo(180);
    }

    private void answer(Long user, String guest, String status, int attempt, String at) {
        String id = UUID.randomUUID().toString();
        jdbc.update("""
                INSERT INTO answer_sessions(id,prompt_id,user_id,guest_id,status,created_at,updated_at,client_platform)
                SELECT ?,id,?,?,?,?,?, 'IOS_APP' FROM prompts LIMIT 1
                """, id, user, guest, status, at, at);
        jdbc.update("""
                INSERT INTO answer_attempts(session_id,attempt_no,attempt_type,answer_text,feedback_summary,created_at)
                VALUES (?,?,'ANSWER','test','',?)
                """, id, attempt, at);
    }

    private void tap(Long user, String guest, String at) {
        jdbc.update("""
                INSERT INTO product_funnel_events(event_type,mode,user_id,guest_id,created_at)
                VALUES ('NOTIFICATION_TAPPED','QUESTION',?,?,?)
                """, user, guest, at);
    }

    @Test
    void retentionCombinesWritingModesFiltersMembersAndKeepsGuests() {
        long admin = user("retention-admin@example.com");
        long hidden = user("retention-hidden@example.com");
        long[] ids = new long[7];
        for (int i = 0; i < ids.length; i++) ids[i] = user(UUID.randomUUID() + "@example.com");
        String guest = String.valueOf(ids[0]);
        try {
            checkRetention(admin, hidden, ids, guest);
        } finally {
            // 공유 컨테이너의 로그 정리 테스트가 이 과거 탭을 먼저 삭제하지 않도록 정리한다.
            jdbc.update("DELETE FROM product_funnel_events WHERE user_id IN (?,?,?) OR (user_id IS NULL AND guest_id=?)",
                    admin, hidden, ids[0], guest);
            jdbc.update("DELETE FROM answer_sessions WHERE user_id IS NULL AND guest_id=?", guest);
            for (long id : ids) jdbc.update("DELETE FROM users WHERE id=?", id);
            jdbc.update("DELETE FROM users WHERE id IN (?,?)", admin, hidden);
        }
    }

    private void checkRetention(long admin, long hidden, long[] ids, String guest) {
        for (long id : new long[]{admin, hidden}) {
            jdbc.update("UPDATE users SET created_at='1998-06-01' WHERE id=?", id);
            answer(id, null, "COMPLETED", 1, "1998-06-01 09:10");
            tap(id, null, "1998-06-01 09:00");
        }
        for (int i = 0; i < ids.length; i++) {
            jdbc.update("UPDATE users SET created_at=?, social_provider=?, last_client_platform=? WHERE id=?",
                    i == 6 ? "1998-06-08" : "1998-06-01", i == 0 ? "google" : i == 1 ? " " : null,
                    i < 2 ? "IOS_APP" : null, ids[i]);
        }
        answer(ids[0], null, "COMPLETED", 1, "1998-06-01 09:30");
        answer(ids[0], null, "IN_PROGRESS", 1, "1998-06-02");
        answer(ids[1], null, "IN_PROGRESS", 2, "1998-06-01");
        answer(ids[1], null, "IN_PROGRESS", 1, "1998-06-04");
        answer(ids[4], null, "COMPLETED", 1, "1998-06-01");
        jdbc.update("UPDATE answer_sessions SET updated_at='1998-06-04' WHERE user_id=?", ids[4]);
        String diary = UUID.randomUUID().toString();
        jdbc.update("""
                INSERT INTO diary_entries(id,user_id,entry_text,is_draft,created_at)
                VALUES (?,?,'',0,'1998-06-03'),(?,?,'',0,'1998-06-01'),(?,?,'',1,'1998-06-01')
                """, diary, ids[2], UUID.randomUUID().toString(), ids[4], UUID.randomUUID().toString(), ids[5]);
        jdbc.update("""
                INSERT INTO diary_attempts(entry_id,attempt_no,diary_text,score,feedback_summary,
                    strengths_json,corrections_json,model_answer,rewrite_challenge,created_at)
                VALUES (?,2,'test',70,'','[]','[]','','','1998-06-01')
                """, diary);
        jdbc.update("""
                INSERT INTO now_in_english_entries(entry_id,user_id,entry_text,entry_date,created_at,polished_from_entry_id)
                VALUES (?,?,'test','1998-06-01','1998-06-01 23:59:59.999999','origin')
                """, UUID.randomUUID().toString(), ids[3]);
        for (int i : new int[]{0, 2, 4, 5}) answer(ids[i], null, "IN_PROGRESS", 1, "1998-06-08");
        answer(null, guest, "COMPLETED", 1, "1998-06-01 11:00");
        answer(null, guest, "IN_PROGRESS", 1, "1998-06-02 00:05");
        tap(ids[0], null, "1998-06-01 09:00");
        tap(ids[0], null, "1998-06-01 12:00");
        tap(null, guest, "1998-06-01 10:00");
        tap(null, guest, "1998-06-01 23:55");

        String path = "metrics/retention?from=1998-06-01&to=1998-06-08";
        var result = get(admin, path);
        assertThat(result.at("/segments/totalUsers").asInt()).isEqualTo(7);
        assertThat(result.at("/cohorts/0/cohortStart").asText()).isEqualTo("1998-06-01");
        assertThat(result.at("/cohorts/0/cohortEnd").asText()).isEqualTo("1998-06-07");
        assertThat(result.at("/cohorts/0/size").asInt()).isEqualTo(6);
        assertThat(result.at("/cohorts/1/weeks/w1/eligible").intValue()).isZero();
        assertThat(result.at("/cohorts/1/weeks/w1/rate").isNull()).isTrue();
        var summary = result.required("cohortSummary");
        assertThat(summary.required("totalCohortUsers").asInt()).isEqualTo(7);
        assertThat(summary.at("/exactDays/d7/eligible").asInt()).isEqualTo(6);
        assertThat(summary.at("/exactDays/d7/retained").asInt()).isEqualTo(4);
        assertThat(summary.at("/windows/d1To3/retained").asInt()).isEqualTo(2);
        assertThat(summary.at("/weeks/w1/retained").asInt()).isEqualTo(5);
        var activation = result.required("activation");
        assertThat(activation.required("firstDayWritten").asInt()).isEqualTo(5);
        assertThat(activation.required("firstDayLoopCompleted").asInt()).isEqualTo(4);
        assertThat(activation.required("returnedWithin7dRate").asDouble()).isEqualTo(5.0 / 6);
        var groups = activation.required("d7ReturnByFirstDayLoop");
        assertThat(activation.required("returnedWithin7d").asInt()).isEqualTo(5);
        assertThat(groups.at("/loopCompleted/retained").asInt() + groups.at("/firstAttemptOnly/retained").asInt()
                + groups.at("/noWritingOnDay0/retained").asInt()).isEqualTo(activation.required("returnedWithin7d").asInt());
        assertThat(groups.at("/loopCompleted/rate").asDouble()).isEqualTo(0.75);
        assertThat(groups.at("/firstAttemptOnly/rate").asDouble()).isEqualTo(1);
        assertThat(groups.at("/noWritingOnDay0/rate").asDouble()).isEqualTo(1);
        var conversions = result.required("notificationConversion");
        assertThat(conversions.required("tappedEvents").asInt()).isEqualTo(4);
        assertThat(conversions.required("tappedUsers").asInt()).isEqualTo(2);
        assertThat(conversions.required("convertedWithin30mRate").asDouble()).isEqualTo(0.5);
        assertThat(conversions.required("convertedSameDayRate").asDouble()).isEqualTo(0.5);
        assertThat(result.at("/guests/multiDayRate").asDouble()).isEqualTo(1);
        assertThat(result.at("/guests/completionRate").asDouble()).isEqualTo(0.5);
        var daily = get(admin, path + "&granularity=DAILY&provider=GOOGLE&platform=IOS_APP");
        assertThat(daily.at("/cohorts/0/cohortEnd").asText()).isEqualTo("1998-06-01");
        assertThat(daily.at("/segments/totalUsers").asInt()).isEqualTo(1);
        assertThat(daily.at("/guests/uniqueGuests").asInt()).isEqualTo(1);
        var email = get(admin, path + "&provider=EMAIL&platform=IOS_APP");
        assertThat(email.at("/segments/totalUsers").asInt()).isEqualTo(1);
        assertThat(email.at("/notificationConversion/tappedEvents").asInt()).isEqualTo(2);
        var noMembers = get(admin, path + "&provider=APPLE&platform=IOS_APP");
        assertThat(noMembers.at("/segments/totalUsers").intValue()).isZero();
        assertThat(noMembers.at("/guests/uniqueGuests").asInt()).isEqualTo(1);
        assertThat(noMembers.at("/notificationConversion/convertedWithin30m").asInt()).isEqualTo(1);
        var missing = get(admin, path + "&platform=UNRECORDED");
        assertThat(missing.at("/segments/totalUsers").asInt()).isEqualTo(5);
        assertThat(missing.at("/guests/uniqueGuests").intValue()).isZero();
        assertThat(missing.at("/notificationConversion/tappedEvents").intValue()).isZero();
    }

    @Test
    void sessionHandlesMissingSnapshotsWithAndWithoutLegacyPayload() {
        String id = UUID.randomUUID().toString();
        long admin = user("ops-legacy@example.com");
        jdbc.update("""
                INSERT INTO answer_sessions(id,prompt_id,user_id,status,created_at)
                SELECT ?,id,?,'COMPLETED','2003-06-01' FROM prompts LIMIT 1
                """, id, admin);
        jdbc.update("""
                INSERT INTO answer_attempts(session_id,attempt_no,attempt_type,answer_text,feedback_summary,
                    visible_feedback_snapshot_json,feedback_payload_json,created_at) VALUES
                (?,1,'ANSWER','one','',NULL,NULL,'2003-06-01'),
                (?,2,'REWRITE','two','',NULL,'{"answerKo":"둘","previousMissionResult":{"status":"RESOLVED"}}','2003-06-01')
                """, id, id);

        var attempts = get(admin, "feedback-reviews/sessions/" + id).required("attempts");
        assertThat(attempts.size()).isEqualTo(2);
        for (var attempt : attempts) {
            assertThat(attempt.required("visibleFeedback").isNull()).isTrue();
            assertThat(attempt.required("answerKo").isNull()).isTrue();
            assertThat(attempt.required("previousMissionResult").isNull()).isTrue();
        }
        assertThat(attempts.at("/0/feedbackPayload").isNull()).isTrue();
        var payload = attempts.at("/1/feedbackPayload");
        assertThat(payload.path("answerKo").asText()).isEqualTo("둘");
        assertThat(payload.at("/previousMissionResult/status").asText()).isEqualTo("RESOLVED");
    }

    @Test
    @Transactional
    void webhookNormalizesChatIdOnCreateAndUpdate() {
        var telegram = AdminWebhookService.Provider.TELEGRAM;
        String url = "https://8.8.8.8/hook";
        var created = hooks.save(null, new AdminWebhookService.Input("test", telegram,
                url, " 123 ", false, false, false, 0.0, 1, 15));
        assertThat(created.getTelegramChatId()).isEqualTo("123");
        var updated = hooks.save(created.getId(), new AdminWebhookService.Input("test", telegram,
                url, " -456 ", false, false, false, 0.0, 1, 15));
        assertThat(updated.getTelegramChatId()).isEqualTo("-456");
        var generic = hooks.save(created.getId(), new AdminWebhookService.Input("test", AdminWebhookService.Provider.GENERIC,
                url, " -456 ", false, false, false, 0.0, 1, 15));
        assertThat(generic.getTelegramChatId()).isNull();
    }

    @Test
    void adminViewsAndAlerts() {
        long admin = user("ops-test@example.com");
        long other = user(UUID.randomUUID() + "@example.com");
        for (String path : new String[]{"metrics/daily-kpi","feedback-reviews/sessions","user-feedback","webhooks"}) {
            assertThat(call(other, HttpMethod.GET, path, null).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        }
        assertThat(call(admin, HttpMethod.GET, "metrics/daily-kpi?from=2001-01-01&to=2001-04-03", null)
                .getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(get(admin,"metrics/daily-kpi").path("days").asInt()).isEqualTo(14);
        String id = UUID.randomUUID().toString();
        jdbc.update("""
                INSERT INTO answer_sessions(id,prompt_id,user_id,status,created_at)
                SELECT ?,id,?,'COMPLETED','2004-06-01' FROM prompts LIMIT 1
                """, id, other);
        jdbc.update("""
                INSERT INTO answer_attempts(session_id,attempt_no,attempt_type,answer_text,feedback_summary,
                    visible_feedback_snapshot_json,created_at) VALUES
                (?,1,'ANSWER','one','','{"state":"NEEDS_REWRITE","coachMove":{"focus":null}}','2004-06-01'),
                (?,2,'REWRITE','two','','{"state":"READY_TO_FINISH","answerKo":"둘",
                  "previousMissionResult":{"status":"RESOLVED","appliedCount":1}}','2004-06-01')
                """, id,id);
        for (String status : new String[]{"FAILED","SUCCESS"}) {
            jdbc.update("""
                    INSERT INTO feedback_diagnosis_logs(session_id,attempt_no,prompt_id,prompt_topic,prompt_difficulty,
                        prompt_question_en,prompt_question_ko,learner_answer,llm_provider,retry_attempted,
                        execution_status,input_fingerprint,contract_violation_detected,provider_retry_attempted)
                    VALUES (?,2,'p','t','EASY','','','','mock',0,?,'x',1,0)
                    """, id,status);
        }
        String sessions = "feedback-reviews/sessions" + PERIOD + "&query=" + id;
        var legacy = get(admin, sessions + "&platform=UNRECORDED");
        assertThat(legacy.at("/items/0").required("clientPlatform").isNull()).isTrue();
        jdbc.update("UPDATE answer_sessions SET client_platform='IOS_APP' WHERE id=?", id);
        for (String platform : new String[]{"UNRECORDED", "UNKNOWN", "ANDROID_APP"}) {
            assertThat(get(admin, sessions + "&platform=" + platform).required("totalCount").asInt()).isZero();
        }
        var list = get(admin,"feedback-reviews/sessions" + PERIOD + "&platform=IOS_APP"
                + "&missionStatus=RESOLVED&rewritten=YES&query=two&hasIssue=true&status=COMPLETED");
        assertThat(list.at("/items/0/clientPlatform").asText()).isEqualTo("IOS_APP");
        assertThat(list.at("/summary/missionComplianceRate").asDouble()).isEqualTo(1);
        assertThat(list.at("/summary/failedDiagnosisSessions").asInt()).isEqualTo(1);
        assertThat(list.at("/items/0/firstMissionFocus").isNull()).isTrue();
        assertThat(list.at("/items/0/hasContractViolation").isBoolean()).isTrue();
        var detail = get(admin,"feedback-reviews/sessions/" + id);
        assertThat(detail.required("clientPlatform").asText()).isEqualTo("IOS_APP");
        assertThat(detail.at("/attempts/1/answerKo").asText()).isEqualTo("둘");
        assertThat(detail.at("/attempts/1/diagnosisLog/executionStatus").asText()).isEqualTo("SUCCESS");
        jdbc.update("INSERT INTO diary_entries(id,user_id,entry_text,is_draft,client_platform) VALUES (?,?,'',0,'WEB_MOBILE')",id,other);
        for (int i=1; i<=2; i++) {
            jdbc.update("""
                    INSERT INTO diary_attempts(entry_id,attempt_no,diary_text,score,feedback_summary,
                        strengths_json,corrections_json,model_answer,rewrite_challenge,created_at)
                    VALUES (?,?,'test',?,'','[]','[]','','','2004-06-01')
                    """,id,i,70+i);
        }
        jdbc.update("""
                UPDATE diary_attempts SET feedback_payload_json=
                    '{"rewriteIdeas":[{"english":"idea"}],"nextDiaryMission":{"title":"mission"}}'
                WHERE entry_id=? AND attempt_no=2
                """, id);
        var diaries = get(admin,"feedback-reviews/diaries" + PERIOD + "&rewritten=YES");
        assertThat(diaries.at("/items/0/clientPlatform").asText()).isEqualTo("WEB_MOBILE");
        assertThat(diaries.at("/items/0/attempts").size()).isEqualTo(2);
        assertThat(diaries.at("/summary/avgScore").asInt()).isEqualTo(72);
        assertThat(diaries.at("/items/0/attempts/0").required("feedbackPayload").isNull()).isTrue();
        var diaryPayload = diaries.at("/items/0/attempts/1/feedbackPayload");
        assertThat(diaryPayload.at("/rewriteIdeas/0/english").asText()).isEqualTo("idea");
        assertThat(diaryPayload.at("/nextDiaryMission/title").asText()).isEqualTo("mission");
        jdbc.update("""
                INSERT INTO now_in_english_entries(entry_id,user_id,entry_text,entry_date,created_at,
                    polished_from_entry_id,coach_feedback_json,client_platform)
                VALUES (?,?,'hello','2004-06-01','2004-06-01 23:59:59.999999','before','{}','IOS_APP')
                """,id,other);
        var now = get(admin,"feedback-reviews/now-in-english" + PERIOD + "&polished=YES");
        assertThat(now.at("/items/0/clientPlatform").asText()).isEqualTo("IOS_APP");
        assertThat(now.at("/summary/withCoachFeedbackCount").asInt()).isEqualTo(1);
        jdbc.update("""
                INSERT INTO feedback_timing_logs(trace_id,feedback_type,phase_scope,phase,elapsed_ms,success,created_at,llm_input_tokens)
                VALUES (?,'ANSWER','LLM','test',1,0,'2004-06-01',45)
                """,id);
        var kpi = get(admin,"metrics/daily-kpi" + PERIOD);
        var platforms = kpi.required("platformBreakdown");
        assertThat(platforms.size()).isEqualTo(2);
        assertThat(platforms.at("/0/platform").asText()).isEqualTo("IOS_APP");
        assertThat(platforms.at("/0/writings").asInt()).isEqualTo(2);
        assertThat(platforms.at("/0/activeUsers").asInt()).isOne();
        assertThat(platforms.at("/0/share").asDouble()).isEqualTo(2.0 / 3);
        assertThat(platforms.at("/1/platform").asText()).isEqualTo("WEB_MOBILE");
        assertThat(kpi.at("/summary/periodInputTokens").asInt()).isEqualTo(45);
        assertThat(kpi.at("/items/0/answerAttempts").asInt()).isEqualTo(2);
        assertThat(kpi.at("/items/0/nowEntries").asInt()).isEqualTo(1);
        assertThat(kpi.at("/items/1/nowEntries").intValue()).isZero();
        jdbc.update("INSERT INTO user_feedback(user_id,category,message) VALUES (?,'BUG',?)",admin,id);
        assertThat(get(admin,"user-feedback?query="+id+"&status=NEW").at("/items/0/userEmail").asText())
                .isEqualTo("ops-test@example.com");

        var input = new AdminWebhookService.Input("test", AdminWebhookService.Provider.GENERIC,
                "https://8.8.8.8/hook", null,true,false,true,0.0,1,15);
        var created = call(admin,HttpMethod.POST,"webhooks",input);
        assertThat(created.getStatusCode()).isEqualTo(HttpStatus.OK);
        String path = "webhooks/" + created.getBody().required("id").asLong();
        try {
            when(client.send(any(),anyString())).thenReturn(new AdminWebhookClient.Result(true,204,"OK"));
            assertThat(call(admin,HttpMethod.PUT,path,input).getStatusCode()).isEqualTo(HttpStatus.OK);
            assertThat(call(admin,HttpMethod.POST,path+"/test",null).getBody().path("success").asBoolean()).isTrue();
            jdbc.update("""
                    INSERT INTO feedback_timing_logs(trace_id,feedback_type,phase_scope,phase,elapsed_ms,success)
                    VALUES (?,'ANSWER','LLM','test',1,0)
                    """,id);
            hooks.checkFailures();
            hooks.checkFailures();
            verify(client,times(1)).send(any(),contains("LLM"));
        } finally {
            assertThat(call(admin,HttpMethod.DELETE,path,null).getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        }
    }

    @Test
    @Transactional
    void inboxFlushesBeforeJdbcRead() {
        var report = feedback.saveAndFlush(new UserFeedbackEntity(null,"BUG","test message",null,null,null,
                "ios",null,null,null));
        var item = reviews.update(report.getId(), new AdminReviewService.Update(AdminReviewService.ReviewStatus.RESOLVED,"done"));
        assertThat(item).containsEntry("status","RESOLVED").containsEntry("adminNote","done");
    }
}
