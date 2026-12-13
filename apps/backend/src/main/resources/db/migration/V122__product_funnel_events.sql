CREATE TABLE product_funnel_events (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    event_type VARCHAR(32) NOT NULL,
    mode VARCHAR(16) NOT NULL,
    user_id BIGINT NULL,
    guest_id VARCHAR(64) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_product_funnel_events_created_type (created_at, event_type),
    INDEX idx_product_funnel_events_user (user_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
