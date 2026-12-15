package com.writeloop.service;

import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.TestPropertySource;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

@Transactional
@TestPropertySource(properties = {
        "app.admin.emails=ADMIN-METRICS@test.local , ,",
        "app.admin.metrics-excluded-emails=admin-metrics@test.local, Extra-Metrics@test.local ,"
})
class AdminMetricsExclusionIntegrationTest extends IntegrationTestSupport {
    private static final LocalDate DAY = LocalDate.of(2007, 5, 16);
    private static final AdminPeriod PERIOD = new AdminPeriod(DAY, DAY);

    @Autowired AdminMetricsExclusionService exclusions;
    @Autowired AdminDailyKpiService kpi;
    @Autowired AdminLearningFunnelService funnel;
    @Autowired AdminFeedbackMetricsService feedback;
    @Autowired AdminPromptRecommendationMetricsService recommendations;
    @Autowired AdminReviewService reviews;

    @Test
    void excludesBothListsButKeepsLearnersGuestsAndDirectLookups() {
        long before = kpi.daily(PERIOD).summary().totalUsers();
        long admin = member("admin-metrics@test.local");
        long extra = member(" EXTRA-metrics@test.local ");
        long learner = member("learner-metrics@test.local");
        assertThat(exclusions.findExcludedUserIds()).containsExactlyInAnyOrder(admin, extra);

        String adminSession = activity(admin);
        activity(extra);
        String learnerSession = activity(learner);
        String guestSession = activity(null);

        jdbc.update("UPDATE answer_sessions SET client_platform='IOS_APP' WHERE id=?", learnerSession);
        jdbc.update("UPDATE diary_entries SET client_platform='IOS_APP' WHERE user_id=?", learner);
        jdbc.update("UPDATE now_in_english_entries SET client_platform='UNKNOWN' WHERE user_id=?", learner);
        jdbc.update("INSERT INTO diary_entries(id,user_id,entry_text,is_draft,created_at) VALUES (?,?,'',1,?)",
                UUID.randomUUID().toString(), learner, DAY);
        var daily = kpi.daily(PERIOD);
        assertThat(daily.summary().totalUsers()).isEqualTo(before + 1);
        assertThat(daily.summary().wau()).isOne();
        assertThat(daily.summary().periodActiveUsers()).isOne();
        assertThat(daily.items()).containsExactly(new AdminDailyKpiService.Day(
                DAY, 1, 1, 2, 2, 2, 1, 1, 2, 2, 2, 20, 4, 6));

        assertThat(daily.platformBreakdown()).containsExactly(
                new AdminDailyKpiService.PlatformBreakdown("IOS_APP", 2, 1, 0.5),
                new AdminDailyKpiService.PlatformBreakdown("UNKNOWN", 1, 1, 0.25),
                new AdminDailyKpiService.PlatformBreakdown("UNRECORDED", 1, 0, 0.25));

        var learning = funnel.summarize(DAY, DAY);
        assertThat(learning.practice().startedSessions()).isEqualTo(2);
        assertThat(learning.practice().firstAttemptCompletedSessions()).isEqualTo(2);
        assertThat(learning.diary().submittedEntries()).isOne();
        assertThat(learning.nowInEnglish().savedEntries()).isOne();
        assertThat(learning.savedExpressions().savedCount()).isOne();
        assertThat(learning.retention().activeUsers()).isOne();
        assertThat(learning.events().writingStarted()).isEqualTo(2);

        var calls = feedback.summarize(DAY, DAY);
        assertThat(calls.totalCalls()).isEqualTo(2);
        assertThat(calls.answerContractRetries()).isEqualTo(2);
        assertThat(calls.answerProviderRetries()).isEqualTo(2);
        assertThat(recommendations.summarize(DAY, DAY, null).totalShownCount()).isEqualTo(2);

        var filter = new AdminReviewService.Filter(DAY, DAY, null, null, null, null, null, null, null, null, null, null);
        var sessions = reviews.sessions(filter);
        assertThat(sessions.totalCount()).isEqualTo(2);
        assertThat(sessions.items()).extracting(row -> row.get("sessionId"))
                .containsExactlyInAnyOrder(learnerSession, guestSession);
        for (var page : List.of(reviews.diaries(filter), reviews.now(filter))) {
            assertThat(page.totalCount()).isOne();
            assertThat(page.items()).extracting(row -> row.get("userId")).containsExactly(learner);
        }
        assertThat(reviews.session(adminSession)).containsEntry("sessionId", adminSession);
        var inbox = reviews.inbox(new AdminReviewService.Inbox(null, null, null, adminSession, null, null));
        assertThat(inbox).containsEntry("totalCount", 1L);
    }

    private long member(String email) {
        jdbc.update("INSERT INTO users(email,password_hash,display_name,created_at) VALUES (?,'unused',?,?)",
                email, email.trim(), DAY);
        long user = jdbc.queryForObject("SELECT id FROM users WHERE email=?", Long.class, email);
        String entry = UUID.randomUUID().toString();
        jdbc.update("""
                INSERT INTO learning_observations(user_id,source,source_attempt_id,writing_id,attempt_no,taxonomy_version,observed_at)
                VALUES (?,'ANSWER',?,?,1,1,?)
                """, user, user, entry, DAY);
        jdbc.update("INSERT INTO diary_entries(id,user_id,entry_text,is_draft,created_at) VALUES (?,?,'',0,?)",
                entry, user, DAY);
        jdbc.update("""
                INSERT INTO diary_attempts(entry_id,attempt_no,diary_text,score,feedback_summary,
                    strengths_json,corrections_json,model_answer,rewrite_challenge,created_at)
                VALUES (?,1,'',75,'','[]','[]','','',?)
                """, entry, DAY);
        jdbc.update("""
                INSERT INTO now_in_english_entries(entry_id,user_id,entry_text,entry_date,created_at)
                VALUES (?,?,'test',?,?)
                """, entry, user, DAY, DAY);
        jdbc.update("""
                INSERT INTO saved_expressions(user_id,expression,normalized_expression,source_type,last_saved_at,created_at,updated_at)
                VALUES (?,'test','test','DIARY_EXPRESSION',?,?,?)
                """, user, DAY, DAY, DAY);
        return user;
    }

    private String activity(Long user) {
        String session = UUID.randomUUID().toString();
        String guest = user == null ? "guest-" + session : null;
        jdbc.update("""
                INSERT INTO answer_sessions(id,prompt_id,user_id,guest_id,status,created_at)
                SELECT ?,id,?,?,'COMPLETED',? FROM prompts LIMIT 1
                """, session, user, guest, DAY);
        jdbc.update("""
                INSERT INTO answer_attempts(session_id,attempt_no,attempt_type,answer_text,feedback_summary,created_at)
                VALUES (?,1,'ANSWER','','',?)
                """, session, DAY);
        jdbc.update("INSERT INTO user_feedback(user_id,category,message,created_at) VALUES (?,'BUG',?,?)",
                user, session, DAY);
        jdbc.update("""
                INSERT INTO product_funnel_events(user_id,event_type,mode,created_at)
                VALUES (?,'WRITING_STARTED','DIARY',?)
                """, user, DAY);
        jdbc.update("""
                INSERT INTO feedback_timing_logs(user_id,trace_id,feedback_type,phase_scope,phase,elapsed_ms,success,
                    created_at,llm_input_tokens,llm_cached_input_tokens,llm_output_tokens)
                VALUES (?,?,'ANSWER','LLM','test',10,0,?,10,2,3)
                """, user, session, DAY);
        jdbc.update("""
                INSERT INTO feedback_diagnosis_logs(user_id,prompt_id,prompt_topic,prompt_difficulty,prompt_question_en,
                    prompt_question_ko,learner_answer,llm_provider,execution_status,input_fingerprint,
                    retry_attempted,provider_retry_attempted,created_at)
                VALUES (?,'test','a','A','q','q','a','test','OK',?,1,1,?)
                """, user, session, DAY);
        jdbc.update("""
                INSERT INTO prompt_recommendation_exposures(recommended_date,user_id,guest_id,prompt_id,difficulty,
                    slot_type,reason_code,score,shown_at)
                SELECT ?,?,?,prompt_id,'A','FEATURED','QUICK_START',84,? FROM answer_sessions WHERE id=?
                """, DAY, user, guest, DAY, session);
        return session;
    }
}
