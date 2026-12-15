package com.writeloop.persistence;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

public interface PromptRecommendationExposureRepository extends JpaRepository<PromptRecommendationExposureEntity, Long> {

    List<PromptRecommendationExposureEntity> findByUserIdAndRecommendedDateOrderByShownAtAsc(
            Long userId,
            LocalDate recommendedDate
    );

    List<PromptRecommendationExposureEntity> findByUserIdAndPromptIdAndRecommendedDateOrderByShownAtAsc(
            Long userId,
            String promptId,
            LocalDate recommendedDate
    );

    List<PromptRecommendationExposureEntity> findByGuestIdAndRecommendedDateOrderByShownAtAsc(
            String guestId,
            LocalDate recommendedDate
    );

    List<PromptRecommendationExposureEntity> findByGuestIdAndPromptIdAndRecommendedDateOrderByShownAtAsc(
            String guestId,
            String promptId,
            LocalDate recommendedDate
    );

    List<PromptRecommendationExposureEntity> findByUserIdAndRecommendedDateGreaterThanEqualOrderByShownAtDesc(
            Long userId,
            LocalDate recommendedDate
    );

    List<PromptRecommendationExposureEntity> findByGuestIdAndRecommendedDateGreaterThanEqualOrderByShownAtDesc(
            String guestId,
            LocalDate recommendedDate
    );

    interface RecommendationTotals {
        String getPromptId();
        String getTopicCategory();
        String getTopicDetail();
        String getQuestionEn();
        String getDifficulty();
        String getSlotType();
        String getReasonCode();
        long getShownCount();
        long getClickedCount();
        long getStartedCount();
        long getCompletedCount();
    }

    // (recommended_date, viewer_key, prompt_id)는 고유하므로 viewer_key가 NULL일 때만 중복을 병합한다.
    // 행동은 모든 행에서 합치고, 추천 정보는 슬롯 우선순위와 노출 시각으로 결정한다.
    @Query(value = """
            with exposures as (
                select id, recommended_date, viewer_key, guest_id, prompt_id, difficulty, slot_type, reason_code,
                       shown_at, concat(recommended_date, shown_at, lpad(id, 20, '0')) as seen,
                       clicked_at is not null as clicked,
                       coalesce(started_session_id regexp '[^[:space:]]', 0) as started,
                       coalesce(completed_session_id regexp '[^[:space:]]', 0) as completed
                from prompt_recommendation_exposures
                where recommended_date between :start and :end and (:difficulty is null or difficulty = :difficulty)
                  and (user_id is null or user_id not in (:excludedUserIds))
            ), anonymous as (
                select id, recommended_date, guest_id, prompt_id, difficulty, slot_type, reason_code, shown_at,
                       min(shown_at) over viewer as first_shown, min(seen) over viewer as seen,
                       max(clicked) over viewer as clicked, max(started) over viewer as started,
                       max(completed) over viewer as completed
                from exposures where viewer_key is null
                window viewer as (partition by recommended_date, guest_id, prompt_id)
            ), ranked as (
                select *, row_number() over (
                    partition by recommended_date, guest_id, prompt_id
                    order by case
                        when slot_type = 'FEATURED' then 400
                        when slot_type = 'PREPICK_FEATURED' then 350
                        when slot_type = 'FRESH_ALTERNATIVE' then 230
                        when slot_type = 'GROWTH_ALTERNATIVE' then 220
                        when slot_type like 'ALTERNATIVE%' then 200
                        when trim(slot_type) = '' then 0
                        else 100 end desc,
                        shown_at desc, case when shown_at = first_shown then id else -id end
                ) as rn
                from anonymous
            ), canonical as (
                select prompt_id, difficulty, slot_type, reason_code, clicked, started, completed, seen
                from exposures where viewer_key is not null
                union all
                select prompt_id, difficulty, slot_type, reason_code, clicked, started, completed, seen
                from ranked where rn = 1
            ), totals as (
                select prompt_id, difficulty, slot_type, reason_code, count(*) as shown,
                       sum(clicked) as clicked, sum(started) as started, sum(completed) as completed,
                       min(seen) as first_seen
                from canonical
                group by prompt_id, difficulty, slot_type, reason_code
            )
            select t.prompt_id as promptId, t.difficulty as difficulty, t.slot_type as slotType,
                   t.reason_code as reasonCode, t.shown as shownCount, t.clicked as clickedCount,
                   t.started as startedCount, t.completed as completedCount,
                   c.name as topicCategory, d.name as topicDetail, p.question_en as questionEn
            from totals t
            left join prompts p on p.id = t.prompt_id
            left join prompt_topic_details d on d.id = p.topic_detail_id
            left join prompt_topic_categories c on c.id = d.category_id
            order by t.first_seen
            """, nativeQuery = true)
    List<RecommendationTotals> summarizeExposures(@Param("start") LocalDate start, @Param("end") LocalDate end,
                                                  @Param("difficulty") String difficulty,
                                                  @Param("excludedUserIds") List<Long> excludedUserIds);

    /**
     * 같은 날·같은 사용자·같은 질문의 노출 행을 원자적으로 하나만 만든다. 이미 있으면 아무것도 바꾸지 않는다.
     * 동시 요청이 엔티티 save로 같은 행을 넣으면 유니크 키 위반으로 영속성 컨텍스트가 깨지므로 이 쿼리를 쓴다.
     */
    @Modifying
    @Query(value = """
            insert into prompt_recommendation_exposures
                (recommended_date, user_id, guest_id, difficulty, prompt_id, slot_type, reason_code, score, shown_at)
            values
                (:recommendedDate, :userId, :guestId, :difficulty, :promptId, :slotType, :reasonCode, :score, :shownAt)
            on duplicate key update id = id
            """, nativeQuery = true)
    int insertIfAbsent(
            @Param("recommendedDate") LocalDate recommendedDate,
            @Param("userId") Long userId,
            @Param("guestId") String guestId,
            @Param("difficulty") String difficulty,
            @Param("promptId") String promptId,
            @Param("slotType") String slotType,
            @Param("reasonCode") String reasonCode,
            @Param("score") Integer score,
            @Param("shownAt") Instant shownAt
    );

    // 같은 사용자의 노출 기록 쓰기를 직렬화하는 MySQL 이름 잠금. 연결(세션) 단위라 같은 트랜잭션 안에서 풀어야 한다.
    @Query(value = "select get_lock(:name, :timeoutSeconds)", nativeQuery = true)
    Long acquireWriteLock(@Param("name") String name, @Param("timeoutSeconds") int timeoutSeconds);

    @Query(value = "select release_lock(:name)", nativeQuery = true)
    Long releaseWriteLock(@Param("name") String name);

    @Modifying
    @Query("delete from PromptRecommendationExposureEntity e where e.userId = :userId")
    int purgeByUserId(@Param("userId") Long userId);
}
