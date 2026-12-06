CREATE TABLE user_house_upgrades (
    user_id BIGINT NOT NULL PRIMARY KEY,
    current_level INT NOT NULL DEFAULT 1,
    pending_level INT NULL,
    pending_complete_date DATE NULL,
    debt_remaining INT NOT NULL DEFAULT 0,
    debt_total INT NOT NULL DEFAULT 0,
    debt_target_level INT NULL,
    roof VARCHAR(40) NOT NULL DEFAULT 'roof-basic',
    wall VARCHAR(40) NOT NULL DEFAULT 'wall-basic',
    door VARCHAR(40) NOT NULL DEFAULT 'door-basic',
    wallpaper VARCHAR(40) NOT NULL DEFAULT 'wallpaper-basic',
    floor VARCHAR(40) NOT NULL DEFAULT 'floor-basic',
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CHECK (current_level BETWEEN 1 AND 4),
    CHECK ((pending_level IS NULL AND pending_complete_date IS NULL) OR
           (pending_level IS NOT NULL AND pending_level = current_level + 1 AND pending_level <= 4
            AND pending_complete_date IS NOT NULL)),
    CHECK ((debt_remaining = 0 AND debt_total = 0 AND debt_target_level IS NULL) OR
           (debt_remaining > 0 AND debt_remaining <= debt_total AND debt_target_level IS NOT NULL
            AND debt_target_level BETWEEN 2 AND 4))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE user_house_styles (
    user_id BIGINT NOT NULL,
    style_id VARCHAR(40) NOT NULL,
    PRIMARY KEY (user_id, style_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
