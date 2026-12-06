CREATE TABLE room_furniture_daily_buffs (
    user_id BIGINT NOT NULL,
    buff_date DATE NOT NULL,
    category VARCHAR(16) NOT NULL,
    furniture_type VARCHAR(40) NOT NULL,
    furniture_item_id VARCHAR(40) NOT NULL,
    bonus_amount INT NOT NULL,
    status VARCHAR(16) NOT NULL,
    activated_at TIMESTAMP(6) NOT NULL,
    consumed_at TIMESTAMP(6) NULL,
    consumed_activity VARCHAR(32) NULL,
    consumed_source_id VARCHAR(100) NULL,
    updated_at TIMESTAMP(6) NOT NULL,
    PRIMARY KEY (user_id, buff_date, category),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CHECK (bonus_amount > 0),
    CHECK ((status = 'ACTIVE' AND consumed_at IS NULL AND consumed_activity IS NULL AND consumed_source_id IS NULL)
        OR (status = 'CONSUMED' AND consumed_at IS NOT NULL AND consumed_activity IS NOT NULL AND consumed_source_id IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
