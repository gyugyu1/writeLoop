package com.writeloop.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.persistence.UserFeedbackRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.sql.Timestamp;
import java.time.LocalDate;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class AdminReviewService {
    private final AdminMetricsExclusionService exclusions;
    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final UserFeedbackRepository feedback;
    private final AdminReviewCoachSupport coach;

    public enum ReviewStatus { NEW, IN_REVIEW, RESOLVED, ARCHIVED }
    public enum Choice { ALL, YES, NO }
    public enum SessionStatus { ALL, COMPLETED, IN_PROGRESS }
    public enum Platform { ALL, IOS_APP, ANDROID_APP, WEB_MOBILE, WEB_DESKTOP, UNKNOWN, UNRECORDED }
    public enum Mission { ALL, RESOLVED, PARTIAL, UNRESOLVED, NONE }
    public record Update(ReviewStatus status, String adminNote) {}
    public record Filter(LocalDate from, LocalDate to, Choice rewritten, Choice polished, SessionStatus status,
                         Mission missionStatus, Boolean hasIssue, Platform platform, String promptId, String query, Integer page, Integer size) {}
    public record Inbox(String status, String category, String platform, String query, Integer page, Integer size) {}
    public record Page(LocalDate from, LocalDate to, Map<String,Object> summary, List<Map<String,Object>> items,
                       int page, int size, long totalCount, boolean hasNext) {}

    private static Map<String,Object> params(String query, Integer page, Integer size) {
        var p = new HashMap<String,Object>();
        int index = page == null ? 0 : page;
        int limit = size == null ? 20 : size;
        if (index < 0 || limit < 1 || limit > 100) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        p.put("page", index);
        p.put("size", limit);
        p.put("offset", (long) index * limit);
        p.put("q", query == null ? "" : query.trim());
        return p;
    }

    private static Object selected(Object value) {
        if (value == null || value.toString().isBlank() || "ALL".equals(value.toString())) return null;
        return value.toString();
    }

    private Map<String,Object> params(Filter filter) {
        var period = new AdminPeriod(filter.from(), filter.to());
        var p = params(filter.query(), filter.page(), filter.size());
        p.put("start", period.from());
        p.put("excludedUserIds", exclusions.idsForNotIn());
        p.put("until", period.until());
        p.put("rewrite", selected(filter.rewritten()));
        p.put("polish", selected(filter.polished()));
        p.put("status", selected(filter.status()));
        p.put("mission", selected(filter.missionStatus()));
        p.put("issue", filter.hasIssue());
        p.put("platform", selected(filter.platform()));
        p.put("prompt", selected(filter.promptId()));
        return p;
    }

    private static final String SESSION_FIELDS = """
            s.id sessionId, s.client_platform clientPlatform, s.status, s.completion_type completionType, s.prompt_id promptId,
            p.difficulty promptDifficulty, IF(c.name=t.name,t.name,CONCAT(c.name,' - ',t.name)) promptTopic,
            p.question_en promptQuestionEn, p.question_ko promptQuestionKo, s.user_id userId,
            u.display_name userDisplayName, u.email userEmail, s.guest_id guestId,
            s.created_at createdAt, s.updated_at updatedAt
            """;
    private static final String SESSION_TABLES = """
            FROM answer_sessions s JOIN prompts p ON p.id=s.prompt_id
            JOIN prompt_topic_details t ON t.id=p.topic_detail_id JOIN prompt_topic_categories c ON c.id=t.category_id
            LEFT JOIN users u ON u.id=s.user_id
            """;

    public Page sessions(Filter filter) {
        var params = params(filter);
        String source = " FROM (SELECT " + SESSION_FIELDS + """
                , COALESCE(a.attempt_no,0) attemptCount, f.answer_text firstAnswer, a.answer_text latestAnswer,
                NULLIF(JSON_UNQUOTE(JSON_EXTRACT(f.visible_feedback_snapshot_json,'$.coachMove.focusType')),'null') firstMissionFocusType,
                NULLIF(JSON_UNQUOTE(JSON_EXTRACT(f.visible_feedback_snapshot_json,'$.coachMove.focus')),'null') firstMissionFocus,
                NULLIF(JSON_UNQUOTE(JSON_EXTRACT(a.visible_feedback_snapshot_json,'$.previousMissionResult.status')),'null') latestMissionStatus,
                CAST(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(a.visible_feedback_snapshot_json,'$.previousMissionResult.appliedCount')),'null') AS SIGNED) latestMissionAppliedCount,
                CAST(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(a.visible_feedback_snapshot_json,'$.previousMissionResult.totalCount')),'null') AS SIGNED) latestMissionTotalCount,
                NULLIF(JSON_UNQUOTE(JSON_EXTRACT(a.visible_feedback_snapshot_json,'$.previousMissionResult.message')),'null') latestMissionMessage,
                EXISTS(SELECT 1 FROM feedback_diagnosis_logs d WHERE d.session_id=s.id AND d.contract_violation_detected=1) hasContractViolation,
                EXISTS(SELECT 1 FROM feedback_diagnosis_logs d WHERE d.session_id=s.id AND d.execution_status='FAILED') hasDiagnosisFailure
                """ + SESSION_TABLES + """
                LEFT JOIN answer_attempts f ON f.session_id=s.id AND f.attempt_no=1
                LEFT JOIN answer_attempts a ON a.id=(SELECT x.id FROM answer_attempts x WHERE x.session_id=s.id
                                                      ORDER BY x.attempt_no DESC LIMIT 1)
                WHERE s.created_at>=:start AND s.created_at<:until AND (:status IS NULL OR s.status=:status)
                  AND (s.user_id IS NULL OR s.user_id NOT IN (:excludedUserIds))
                  AND (:platform IS NULL OR (:platform='UNRECORDED' AND s.client_platform IS NULL)
                       OR s.client_platform=:platform)
                  AND (:prompt IS NULL OR s.prompt_id=:prompt)
                  AND (:q='' OR LOCATE(:q,CONCAT_WS(' ',s.id,s.guest_id,u.display_name,u.email,p.id,p.question_en,
                                                       p.question_ko,c.name,t.name))>0
                       OR EXISTS(SELECT 1 FROM answer_attempts x WHERE x.session_id=s.id AND LOCATE(:q,x.answer_text)>0))
                ) reviews WHERE (:rewrite IS NULL OR (attemptCount>=2)=(:rewrite='YES'))
                  AND (:mission IS NULL OR COALESCE(latestMissionStatus,'NONE')=:mission)
                  AND (:issue IS NULL OR (hasContractViolation OR hasDiagnosisFailure)=:issue)
                """;
        var summary = jdbc.queryForMap("""
                SELECT COUNT(*) totalSessions, COUNT(IF(status='COMPLETED' AND attemptCount=1,1,NULL)) firstPassCompleted,
                       COUNT(IF(attemptCount>=2,1,NULL)) rewrittenSessions, COUNT(IF(status='COMPLETED',1,NULL)) completedSessions,
                       COUNT(IF(completionType='SOFT_COMPLETED',1,NULL)) softCompletedSessions,
                       COUNT(IF(latestMissionStatus='RESOLVED',1,NULL)) missionResolvedCount,
                       COUNT(IF(latestMissionStatus='PARTIAL',1,NULL)) missionPartialCount,
                       COUNT(IF(latestMissionStatus='UNRESOLVED',1,NULL)) missionUnresolvedCount,
                       COUNT(IF(hasContractViolation,1,NULL)) contractViolationSessions,
                       COUNT(IF(hasDiagnosisFailure,1,NULL)) failedDiagnosisSessions
                """ + source, params);
        summary.put("rewriteEligible", count(summary,"totalSessions") - count(summary,"firstPassCompleted"));
        summary.put("missionEvaluatedCount", count(summary,"missionResolvedCount") + count(summary,"missionPartialCount")
                + count(summary,"missionUnresolvedCount"));
        rate(summary, "rewriteRate", "rewrittenSessions", "rewriteEligible");
        rate(summary, "completionRate", "completedSessions", "totalSessions");
        rate(summary, "missionComplianceRate", "missionResolvedCount", "missionEvaluatedCount");
        var items = rows("SELECT *" + source + " ORDER BY createdAt DESC,sessionId DESC LIMIT :size OFFSET :offset", params);
        for (var item : items) {
            item.put("hasContractViolation", count(item,"hasContractViolation") != 0);
            item.put("hasDiagnosisFailure", count(item,"hasDiagnosisFailure") != 0);
        }
        coach.attachSessionCounts(items);
        return page(params, summary, items, "totalSessions");
    }

    public Map<String,Object> session(String id) {
        var p = Map.of("id", id);
        var session = rows("SELECT " + SESSION_FIELDS + SESSION_TABLES + " WHERE s.id=:id", p)
                .stream().findFirst().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        var logs = rows("""
                SELECT attempt_no attemptNo, id, execution_status executionStatus, llm_provider llmProvider,
                       llm_model llmModel, reasoning_effort reasoningEffort, elapsed_ms elapsedMs,
                       llm_input_tokens llmInputTokens, llm_cached_input_tokens llmCachedInputTokens,
                       llm_output_tokens llmOutputTokens, llm_reasoning_tokens llmReasoningTokens,
                       diagnosis_topic_relevance diagnosisTopicRelevance, diagnosis_utterance_form diagnosisUtteranceForm,
                       diagnosis_grammar_issue_count diagnosisGrammarIssueCount, contract_violation_detected contractViolationDetected,
                       retry_attempted retryAttempted, contract_retry_succeeded contractRetrySucceeded,
                       contract_original_error_reason contractOriginalErrorReason, contract_final_error_reason contractFinalErrorReason,
                       provider_retry_attempted providerRetryAttempted, provider_retry_succeeded providerRetrySucceeded,
                       diagnosis_payload_json diagnosisPayload, created_at createdAt
                FROM feedback_diagnosis_logs WHERE session_id=:id ORDER BY created_at DESC,id DESC
                """, p, "diagnosisPayload");
        var latest = new HashMap<Object,Map<String,Object>>();
        for (var log : logs) latest.putIfAbsent(log.remove("attemptNo"), log);
        var attempts = rows("""
                SELECT id attemptId, attempt_no attemptNo, attempt_type attemptType, answer_text answerText,
                       feedback_summary feedbackSummary, visible_feedback_snapshot_json visibleFeedback,
                       feedback_payload_json feedbackPayload, used_coach_expressions_json usedCoachExpressions,
                       created_at createdAt FROM answer_attempts WHERE session_id=:id ORDER BY attempt_no
                """, p, "visibleFeedback", "feedbackPayload", "usedCoachExpressions");
        for (var attempt : attempts) {
            // 과거 버전의 상태와 알 수 없는 필드까지 원본 그대로 보여 준다.
            JsonNode snapshot = attempt.get("visibleFeedback") instanceof JsonNode n ? n : null;
            attempt.put("answerKo", snapshot == null ? null : snapshot.get("answerKo"));
            attempt.put("previousMissionResult", snapshot == null ? null : snapshot.get("previousMissionResult"));
            attempt.put("diagnosisLog", latest.get(attempt.get("attemptNo")));
        }
        session.put("attempts", attempts);
        session.put("coachInteractions", coach.sessionInteractions((String) session.get("sessionId")));
        return session;
    }

    public Page diaries(Filter filter) {
        var p = params(filter);
        String source = """
                FROM diary_entries e JOIN users u ON u.id=e.user_id
                LEFT JOIN diary_attempts f ON f.entry_id=e.id AND f.attempt_no=1
                LEFT JOIN diary_attempts a ON a.id=(SELECT x.id FROM diary_attempts x WHERE x.entry_id=e.id
                                                     ORDER BY x.attempt_no DESC LIMIT 1)
                WHERE (NOT e.is_draft OR a.id IS NOT NULL) AND COALESCE(f.created_at,e.created_at)>=:start
                  AND e.user_id NOT IN (:excludedUserIds)
                  AND COALESCE(f.created_at,e.created_at)<:until
                  AND (:rewrite IS NULL OR (COALESCE(a.attempt_no,0)>=2)=(:rewrite='YES'))
                  AND (:q='' OR LOCATE(:q,CONCAT_WS(' ',e.title,e.entry_text,u.display_name,u.email))>0
                       OR EXISTS(SELECT 1 FROM diary_attempts x WHERE x.entry_id=e.id AND LOCATE(:q,x.diary_text)>0))
                """;
        var summary = jdbc.queryForMap("""
                SELECT COUNT(*) totalEntries, COUNT(IF(a.attempt_no>=2,1,NULL)) rewrittenEntries, AVG(a.score) avgScore
                """ + source, p);
        rate(summary, "rewriteRate", "rewrittenEntries", "totalEntries");
        var items = rows("""
                SELECT e.id entryId, e.user_id userId, u.display_name userDisplayName, u.email userEmail,
                       e.title,e.language,e.entry_date entryDate,e.mood,e.is_draft draft,COALESCE(a.attempt_no,0) attemptCount,
                       f.score firstScore,a.score latestScore,a.answer_band latestAnswerBand,
                       e.client_platform clientPlatform,e.created_at createdAt,e.updated_at updatedAt
                """ + source + " ORDER BY COALESCE(f.created_at,e.created_at) DESC,e.id DESC LIMIT :size OFFSET :offset", p);
        if (!items.isEmpty()) {
            var attempts = rows("""
                    SELECT entry_id entryId,id,attempt_no attemptNo,diary_text diaryText,score,answer_band answerBand,
                           feedback_model feedbackModel,feedback_summary feedbackSummary,strengths_json strengths,
                           corrections_json corrections,model_answer modelAnswer,rewrite_challenge rewriteChallenge,
                           feedback_payload_json feedbackPayload, created_at createdAt
                    FROM diary_attempts WHERE entry_id IN (:ids) ORDER BY entry_id,attempt_no
                    """, Map.of("ids", items.stream().map(item -> item.get("entryId")).toList()),
                    "strengths", "corrections", "feedbackPayload")
                    .stream().collect(Collectors.groupingBy(row -> row.remove("entryId")));
            for (var item : items) {
                item.put("rewritten", count(item,"attemptCount") >= 2);
                item.put("draft", count(item,"draft") != 0);
                item.put("attempts", attempts.getOrDefault(item.get("entryId"), List.of()));
            }
            coach.attachDiaries(items);
        }
        return page(p, summary, items, "totalEntries");
    }

    public Page now(Filter filter) {
        var p = params(filter);
        String source = """
                FROM now_in_english_entries n JOIN users u ON u.id=n.user_id
                WHERE n.created_at>=:start AND n.created_at<:until
                  AND n.user_id NOT IN (:excludedUserIds)
                  AND (:polish IS NULL OR (n.polished_from_entry_id IS NOT NULL)=(:polish='YES'))
                  AND (:q='' OR LOCATE(:q,CONCAT_WS(' ',n.entry_text,n.polished_from_text,u.email,u.display_name))>0)
                """;
        var summary = jdbc.queryForMap("""
                SELECT COUNT(*) totalEntries, COUNT(n.polished_from_entry_id) polishedEntries,
                       COUNT(NULLIF(JSON_UNQUOTE(n.coach_feedback_json),'null')) withCoachFeedbackCount
                """ + source, p);
        rate(summary, "polishRate", "polishedEntries", "totalEntries");
        var items = rows("""
                SELECT n.id,n.entry_id entryId,n.user_id userId,u.display_name userDisplayName,u.email userEmail,
                       n.entry_text text,n.polished_from_entry_id polishedFromEntryId,n.polished_from_text polishedFromText,
                       n.client_platform clientPlatform,n.coach_feedback_json coachFeedback,n.entry_date entryDate,n.created_at createdAt
                """ + source + " ORDER BY n.created_at DESC,n.id DESC LIMIT :size OFFSET :offset", p, "coachFeedback");
        coach.attachNow(items);
        return page(p, summary, items, "totalEntries");
    }

    public Page reflections(Filter filter) {
        var p = params(filter);
        String source = """
                FROM now_in_english_reflections r JOIN users u ON u.id=r.user_id
                WHERE r.reflection_date>=:start AND r.reflection_date<:until
                  AND r.user_id NOT IN (:excludedUserIds)
                  AND (:q='' OR LOCATE(:q,CONCAT_WS(' ',u.display_name,u.email,r.headline_ko,r.summary_ko,
                      r.pattern_ko,r.gentle_correction_ko,r.next_action_ko))>0)
                """;
        var summary = jdbc.queryForMap("""
                SELECT COUNT(*) totalReflections, COALESCE(SUM(r.entry_count),0) totalCoveredEntries,
                       AVG(r.entry_count) avgEntriesPerReflection
                """ + source, p);
        var items = rows("""
                SELECT r.id,r.user_id userId,u.display_name userDisplayName,u.email userEmail,
                       r.reflection_date reflectionDate,r.entry_count entryCount,r.headline_ko headlineKo,
                       r.summary_ko summaryKo,r.highlights_json highlightsKo,r.pattern_ko patternKo,
                       r.gentle_correction_ko gentleCorrectionKo,r.next_action_ko nextActionKo,
                       r.next_action_example_en nextActionExampleEn,r.expressions_json expressions,
                       r.closing_ko closingKo,r.created_at createdAt,r.updated_at updatedAt
                """ + source + " ORDER BY r.reflection_date DESC,r.id DESC LIMIT :size OFFSET :offset",
                p, "highlightsKo", "expressions");
        if (!items.isEmpty()) {
            var entries = rows("""
                    SELECT r.id reflectionId,n.id,n.entry_id entryId,n.entry_text text,
                           n.polished_from_text polishedFromText,n.created_at createdAt
                    FROM now_in_english_reflections r JOIN now_in_english_entries n
                      ON n.user_id=r.user_id AND n.entry_date=r.reflection_date
                    WHERE r.id IN (:ids) ORDER BY n.created_at,n.id
                    """, Map.of("ids", items.stream().map(item -> item.get("id")).toList()))
                    .stream().collect(Collectors.groupingBy(row -> row.remove("reflectionId")));
            items.forEach(item -> item.put("entries", entries.getOrDefault(item.get("id"), List.of())));
        }
        return page(p, summary, items, "totalReflections");
    }

    private static final String REPORT = """
            SELECT f.id, f.user_id userId, u.display_name userDisplayName, u.email userEmail, f.category, f.message,
                   f.contact_email contactEmail, f.source_screen sourceScreen, f.app_version appVersion, f.platform,
                   f.os_version osVersion, f.device_model deviceModel, f.error_code errorCode, f.status,
                   f.admin_note adminNote, f.created_at createdAt, f.updated_at updatedAt
            """;
    private static final String REPORT_TABLES = " FROM user_feedback f LEFT JOIN users u ON u.id=f.user_id ";

    public Map<String,Object> inbox(Inbox filter) {
        var p = params(filter.query(), filter.page(), filter.size());
        p.put("status", selected(filter.status()));
        p.put("category", selected(filter.category()));
        p.put("platform", selected(filter.platform()));
        String source = REPORT_TABLES + """
                WHERE (:category IS NULL OR f.category=:category) AND (:platform IS NULL OR f.platform=:platform)
                  AND (:q='' OR LOCATE(:q,CONCAT_WS(' ',u.display_name,u.email,f.message,f.contact_email,
                                                   f.admin_note,f.error_code,f.source_screen))>0)
                """;
        var counts = jdbc.queryForMap("""
                SELECT COUNT(*) total, COUNT(IF(f.status='NEW',1,NULL)) newCount,
                       COUNT(IF(f.status='IN_REVIEW',1,NULL)) inReviewCount,
                       COUNT(IF(f.status='RESOLVED',1,NULL)) resolvedCount, COUNT(IF(f.status='ARCHIVED',1,NULL)) archivedCount,
                       COUNT(IF(:status IS NULL OR f.status=:status,1,NULL)) filtered
                """ + source, p);
        long total = ((Number) counts.remove("filtered")).longValue();
        var items = rows(REPORT + source + """
                AND (:status IS NULL OR f.status=:status) ORDER BY f.created_at DESC,f.id DESC LIMIT :size OFFSET :offset
                """, p);
        return Map.of("counts", counts, "items", items, "page", p.get("page"), "size", p.get("size"),
                "totalCount", total, "hasNext", (long) p.get("offset") + items.size() < total);
    }

    @Transactional
    public Map<String,Object> update(long id, Update update) {
        if (update.status() == null || (update.adminNote() != null && update.adminNote().length() > 16000)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        var entity = feedback.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        entity.review(update.status().name(), update.adminNote());
        feedback.saveAndFlush(entity);
        return rows(REPORT + REPORT_TABLES + " WHERE f.id=:id", Map.of("id", id)).getFirst();
    }

    private List<Map<String,Object>> rows(String sql, Map<String,?> params, String... jsonFields) {
        var rows = jdbc.queryForList(sql, params);
        for (var row : rows) {
            row.replaceAll((key, value) -> value instanceof Timestamp ts ? ts.toInstant() : value);
            for (String field : jsonFields) {
                if (row.get(field) == null) continue;
                try {
                    row.put(field, mapper.readTree(row.get(field).toString()));
                } catch (JsonProcessingException e) {
                    throw new IllegalStateException("저장된 JSON을 읽을 수 없습니다.", e);
                }
            }
        }
        return rows;
    }

    private static long count(Map<String,Object> row, String field) {
        Object value = row.get(field);
        if (value instanceof Boolean b) return b ? 1 : 0;
        return ((Number) value).longValue();
    }

    private static void rate(Map<String,Object> summary, String key, String numerator, String denominator) {
        long total = count(summary, denominator);
        summary.put(key, total == 0 ? null : (double) count(summary, numerator) / total);
    }

    private static Page page(Map<String,Object> p, Map<String,Object> summary, List<Map<String,Object>> items, String key) {
        long total = count(summary,key);
        return new Page((LocalDate) p.get("start"), ((LocalDate) p.get("until")).minusDays(1), summary, items,
                (int) p.get("page"), (int) p.get("size"), total, (long) p.get("offset") + items.size() < total);
    }
}
