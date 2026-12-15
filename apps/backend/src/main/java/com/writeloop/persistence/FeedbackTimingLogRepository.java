package com.writeloop.persistence;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;

public interface FeedbackTimingLogRepository extends JpaRepository<FeedbackTimingLogEntity, Long> {

    @Modifying
    @Query("delete from FeedbackTimingLogEntity e where e.userId = :userId")
    int purgeByUserId(@Param("userId") Long userId);

    interface FeatureTotals {
        String getFeedbackType();
        long getCalls();
        long getFailedCalls();
        Long getP50ElapsedMs();
        Long getP95ElapsedMs();
        long getCallsWithTokens();
        long getInputTokens();
        long getCachedInputTokens();
        long getOutputTokens();
    }

    // elapsed_ms는 NOT NULL이다. nearest-rank 순위까지 DB에서 계산해 기능당 한 행만 반환한다.
    @Query(value = """
            with ranked as (
                select feedback_type, success, elapsed_ms, llm_input_tokens, llm_cached_input_tokens,
                       llm_output_tokens, (llm_input_tokens is not null or llm_output_tokens is not null) has_tokens,
                       row_number() over (partition by feedback_type order by elapsed_ms) rn,
                       count(*) over (partition by feedback_type) n
                from feedback_timing_logs
                where phase_scope = 'LLM' and created_at >= :start and created_at < :end
                  and (:feature is null or feedback_type = :feature)
                  and (user_id is null or user_id not in (:excludedUserIds))
            )
            select feedback_type as feedbackType, count(*) as calls,
                   sum(case when success = 1 then 0 else 1 end) as failedCalls,
                   max(case when rn = ceil(0.50 * n) then elapsed_ms end) as p50ElapsedMs,
                   max(case when rn = ceil(0.95 * n) then elapsed_ms end) as p95ElapsedMs,
                   sum(has_tokens) as callsWithTokens,
                   coalesce(sum(llm_input_tokens), 0) as inputTokens,
                   coalesce(sum(case when has_tokens then llm_cached_input_tokens end), 0) as cachedInputTokens,
                   coalesce(sum(llm_output_tokens), 0) as outputTokens
            from ranked group by feedback_type
            """, nativeQuery = true)
    List<FeatureTotals> summarizeLlmCalls(@Param("start") Instant start, @Param("end") Instant end,
                                          @Param("feature") String feature,
                                          @Param("excludedUserIds") List<Long> excludedUserIds);
}
