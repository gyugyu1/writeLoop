-- 기존 복합 인덱스는 선두 열 조건 없이 만료 범위를 찾을 수 없다.
ALTER TABLE feedback_timing_logs
    ADD INDEX idx_feedback_timing_created (created_at), ALGORITHM=INPLACE, LOCK=NONE;

ALTER TABLE prompt_recommendation_exposures
    ADD INDEX idx_prompt_reco_shown (shown_at), ALGORITHM=INPLACE, LOCK=NONE;
