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

@TestPropertySource(properties = "app.admin.emails=ops-test@example.com,ops-legacy@example.com")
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
