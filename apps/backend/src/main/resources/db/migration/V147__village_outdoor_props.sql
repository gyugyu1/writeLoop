-- 배치 중인 소품도 보유 수량에 포함한다. 소지품 수는 조회할 때 계산한다.
CREATE TABLE user_outdoor_prop_inventory (
    user_id BIGINT NOT NULL,
    prop_id VARCHAR(64) NOT NULL,
    owned_count INT NOT NULL,
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (user_id, prop_id),
    CONSTRAINT fk_outdoor_inventory_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT chk_outdoor_owned_count CHECK (owned_count BETWEEN 0 AND 40)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE user_village_outdoor_props (
    user_id BIGINT NOT NULL,
    prop_client_id VARCHAR(64) COLLATE utf8mb4_0900_bin NOT NULL,
    prop_id VARCHAR(64) NOT NULL,
    x DOUBLE NOT NULL,
    z DOUBLE NOT NULL,
    rotation_y DOUBLE NOT NULL,
    sort_order INT NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (user_id, prop_client_id),
    KEY idx_village_outdoor_user_order (user_id, sort_order),
    CONSTRAINT fk_village_outdoor_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
