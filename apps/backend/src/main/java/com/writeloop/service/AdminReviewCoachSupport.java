package com.writeloop.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Component
@RequiredArgsConstructor
class AdminReviewCoachSupport {
    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectMapper mapper;

    record CoachInteractionItem(long id, String requestId, String answerSessionId, Integer answerAttemptNo,
                                String attemptContextType, String userQuestion, String answerSnapshot,
                                String queryMode, String meaningFamily, String coachReply, JsonNode expressions,
                                JsonNode usedExpressions, String responseSource, String responseModel,
                                String matchType, Instant createdAt) {}

    // 페이지 밖의 작문까지 순위를 매긴 후 현재 페이지에 귀속된 질문만 남긴다.
    private static final String RANK = """
            , ranked AS (
                SELECT ownerId, questionId, matchType,
                       ROW_NUMBER() OVER (PARTITION BY questionId ORDER BY
                           matchType='SNAPSHOT' DESC, distanceUs, startDistanceUs, ownerId) AS rn
                FROM candidates
            ), matched AS (
                SELECT ownerId, questionId, matchType FROM ranked WHERE rn=1 AND ownerId IN (:ids)
            )
            """;

    // 세션 기간 안은 거리 0, 겹친 기간에서는 시작 시각이 가까운 세션 우선.
    private static final String SESSIONS = """
            WITH questions AS (
                SELECT DISTINCT c.id,c.user_id,c.prompt_id,c.created_at
                FROM answer_sessions p JOIN coach_interactions c
                  ON c.user_id=p.user_id AND c.prompt_id=p.prompt_id AND c.answer_session_id IS NULL
                 AND c.created_at BETWEEN p.created_at - INTERVAL 30 MINUTE AND p.updated_at + INTERVAL 10 MINUTE
                WHERE p.id IN (:ids)
            ), candidates AS (
                SELECT s.id ownerId,q.id questionId,'TIME_WINDOW' matchType,
                       GREATEST(0,TIMESTAMPDIFF(MICROSECOND,q.created_at,s.created_at),
                                  TIMESTAMPDIFF(MICROSECOND,s.updated_at,q.created_at)) distanceUs,
                       ABS(TIMESTAMPDIFF(MICROSECOND,q.created_at,s.created_at)) startDistanceUs
                FROM questions q JOIN answer_sessions s ON s.user_id=q.user_id AND s.prompt_id=q.prompt_id
                WHERE q.created_at BETWEEN s.created_at - INTERVAL 30 MINUTE AND s.updated_at + INTERVAL 10 MINUTE
                UNION ALL
                SELECT s.id,c.id,'EXACT',0,0 FROM answer_sessions s
                JOIN coach_interactions c ON c.answer_session_id=s.id WHERE s.id IN (:ids)
            )
            """ + RANK;

    private static String normalized(String column) {
        return "NULLIF(TRIM(REGEXP_REPLACE(LOWER(" + column + "), '[[:space:]]+', ' ')), '') COLLATE utf8mb4_bin";
    }

    private static final String NOW = """
            WITH questions AS (
                SELECT DISTINCT c.id,c.user_id,c.created_at,%s snapshotText
                FROM now_in_english_entries p JOIN coach_interactions c ON c.user_id=p.user_id
                 AND c.created_at BETWEEN p.created_at - INTERVAL 2 HOUR AND p.created_at + INTERVAL 2 HOUR
                WHERE p.id IN (:ids) AND c.prompt_id='now-in-english-free-writing'
            ), nearby AS (
                SELECT n.id ownerId,q.id questionId,
                       IF(q.snapshotText IN (%s,%s),'SNAPSHOT','TIME_WINDOW') matchType,
                       q.created_at BETWEEN n.created_at - INTERVAL 30 MINUTE
                                        AND n.created_at + INTERVAL 15 MINUTE AS inWindow,
                       ABS(TIMESTAMPDIFF(MICROSECOND,n.created_at,q.created_at)) distanceUs
                FROM questions q JOIN now_in_english_entries n ON n.user_id=q.user_id
                 AND q.created_at BETWEEN n.created_at - INTERVAL 2 HOUR AND n.created_at + INTERVAL 2 HOUR
            ), candidates AS (
                SELECT ownerId,questionId,matchType,distanceUs,distanceUs startDistanceUs
                FROM nearby WHERE matchType='SNAPSHOT' OR inWindow
            )
            """.formatted(normalized("c.answer_snapshot"), normalized("n.entry_text"),
                    normalized("n.polished_from_text")) + RANK;

    private static final String DIARIES = """
            WITH entries AS (
                SELECT e.id,e.user_id,e.entry_text,
                       LEAST(e.created_at,COALESCE(MIN(a.created_at),e.created_at)) started,
                       GREATEST(e.updated_at,COALESCE(MAX(a.created_at),e.updated_at)) ended
                FROM diary_entries e LEFT JOIN diary_attempts a ON a.entry_id=e.id
                WHERE e.user_id IN (:users)
                GROUP BY e.id
            ), bodies AS (
                SELECT e.id,e.user_id,%s body FROM entries e
                UNION ALL
                SELECT e.id,e.user_id,%s FROM entries e JOIN diary_attempts a ON a.entry_id=e.id
            ), questions AS (
                SELECT c.id,c.user_id,c.created_at,%s snapshotText FROM coach_interactions c
                WHERE c.prompt_id='diary-free-writing' AND c.user_id IN (:users)
            ), pairs AS (
                SELECT b.id ownerId,q.id questionId,q.created_at,'SNAPSHOT' matchType
                FROM bodies b JOIN questions q ON q.user_id=b.user_id AND q.snapshotText=b.body
                UNION ALL
                SELECT e.id,q.id,q.created_at,'TIME_WINDOW' FROM entries e JOIN questions q ON q.user_id=e.user_id
                 AND q.created_at BETWEEN e.started - INTERVAL 30 MINUTE AND e.ended + INTERVAL 15 MINUTE
            ), candidates AS (
                SELECT p.ownerId,p.questionId,p.matchType,
                       GREATEST(0,TIMESTAMPDIFF(MICROSECOND,p.created_at,e.started),
                                  TIMESTAMPDIFF(MICROSECOND,e.ended,p.created_at)) distanceUs,
                       ABS(TIMESTAMPDIFF(MICROSECOND,p.created_at,e.started)) startDistanceUs
                FROM pairs p JOIN entries e ON e.id=p.ownerId
            )
            """.formatted(normalized("e.entry_text"), normalized("a.diary_text"),
                    normalized("c.answer_snapshot")) + RANK;

    private static final String DETAILS = """
            SELECT m.ownerId,m.matchType,c.id,c.request_id,c.answer_session_id,c.answer_attempt_no,
                   c.attempt_context_type,c.user_question,c.answer_snapshot,c.query_mode,c.meaning_family,
                   c.coach_reply,c.expressions_json,c.used_expressions_json,c.response_source,c.response_model,c.created_at
            FROM matched m JOIN coach_interactions c ON c.id=m.questionId ORDER BY c.created_at,c.id
            """;

    void attachSessionCounts(List<Map<String,Object>> items) {
        if (items.isEmpty()) return;
        var ids = items.stream().map(item -> item.get("sessionId")).toList();
        var counts = new HashMap<String,Long>();
        jdbc.query(SESSIONS + "SELECT ownerId,COUNT(*) FROM matched GROUP BY ownerId", Map.of("ids", ids),
                rs -> { counts.put(rs.getString(1), rs.getLong(2)); });
        items.forEach(item -> item.put("coachQuestionCount", counts.getOrDefault(item.get("sessionId"), 0L)));
    }

    List<CoachInteractionItem> sessionInteractions(String id) {
        return jdbc.query(SESSIONS + DETAILS, Map.of("ids", List.of(id)), (rs, i) -> interaction(rs));
    }

    void attachDiaries(List<Map<String,Object>> items) {
        if (items.isEmpty()) return;
        var users = items.stream().map(item -> item.get("userId")).distinct().toList();
        attach(items, "entryId", DIARIES, Map.of("users", users));
    }

    void attachNow(List<Map<String,Object>> items) {
        if (items.isEmpty()) return;
        attach(items, "id", NOW, Map.of());
    }

    private void attach(List<Map<String,Object>> items, String key, String sql, Map<String,Object> extra) {
        var params = new HashMap<>(extra);
        params.put("ids", items.stream().map(item -> item.get(key)).toList());
        var grouped = new HashMap<Object,List<CoachInteractionItem>>();
        jdbc.query(sql + DETAILS, params, rs -> {
            grouped.computeIfAbsent(rs.getObject("ownerId"), ignored -> new ArrayList<>()).add(interaction(rs));
        });
        for (var item : items) {
            var interactions = grouped.getOrDefault(item.get(key), List.of());
            item.put("coachQuestionCount", interactions.size());
            item.put("coachInteractions", interactions);
        }
    }

    private CoachInteractionItem interaction(ResultSet rs) throws SQLException {
        return new CoachInteractionItem(rs.getLong("id"), rs.getString("request_id"), rs.getString("answer_session_id"),
                rs.getObject("answer_attempt_no", Integer.class), rs.getString("attempt_context_type"),
                rs.getString("user_question"), rs.getString("answer_snapshot"), rs.getString("query_mode"),
                rs.getString("meaning_family"), rs.getString("coach_reply"), array(rs.getString("expressions_json")),
                array(rs.getString("used_expressions_json")), rs.getString("response_source"),
                rs.getString("response_model"), rs.getString("matchType"), rs.getTimestamp("created_at").toInstant());
    }

    private JsonNode array(String json) {
        try {
            JsonNode value = json == null ? null : mapper.readTree(json);
            return value == null || value.isNull() ? mapper.createArrayNode() : value;
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("저장된 코치 표현을 읽을 수 없습니다.", e);
        }
    }
}
