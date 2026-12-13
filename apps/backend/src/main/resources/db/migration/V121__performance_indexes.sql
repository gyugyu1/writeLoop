-- 같은 이름 또는 동일한 선두 열의 인덱스가 있으면 건너뛴다.
-- InnoDB 보조 인덱스에는 PK가 포함되므로 일기(user_id, updated_at)와
-- 지금 영어로(user_id, created_at)는 기존 인덱스로 충분하다.
-- 주간 리포트도 사용자별 (user_id, week_start_date)를 그대로 쓴다.
DELIMITER $$

DROP PROCEDURE IF EXISTS sp_writeloop_add_index_if_missing $$
CREATE PROCEDURE sp_writeloop_add_index_if_missing(
    IN p_table_name VARCHAR(64),
    IN p_index_name VARCHAR(64),
    IN p_index_columns VARCHAR(255)
)
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.STATISTICS s
        WHERE s.TABLE_SCHEMA = DATABASE()
          AND s.TABLE_NAME = p_table_name
        GROUP BY s.INDEX_NAME
        HAVING MAX(s.INDEX_NAME) = p_index_name
            OR LOCATE(CONCAT(p_index_columns, ','),
                      CONCAT(GROUP_CONCAT(s.COLUMN_NAME ORDER BY s.SEQ_IN_INDEX), ',')) = 1
    ) THEN
        SET @writeloop_add_index_sql = CONCAT(
            'ALTER TABLE `', p_table_name, '` ADD INDEX `', p_index_name, '` (', p_index_columns, ')'
        );
        PREPARE writeloop_add_index_stmt FROM @writeloop_add_index_sql;
        EXECUTE writeloop_add_index_stmt;
        DEALLOCATE PREPARE writeloop_add_index_stmt;
    END IF;
END $$

CALL sp_writeloop_add_index_if_missing('feedback_timing_logs', 'idx_feedback_timing_scope_created', 'phase_scope,created_at') $$
CALL sp_writeloop_add_index_if_missing('feedback_diagnosis_logs', 'idx_feedback_diag_created_retries', 'created_at,retry_attempted,provider_retry_attempted') $$
CALL sp_writeloop_add_index_if_missing('saved_expressions', 'idx_saved_expressions_user_id', 'user_id,id') $$

DROP PROCEDURE IF EXISTS sp_writeloop_add_index_if_missing $$

DELIMITER ;
