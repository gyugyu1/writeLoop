CREATE TABLE village_postcards (
    user_id BIGINT NOT NULL,
    postcard_date DATE NOT NULL,
    sender_id VARCHAR(16) NOT NULL,
    message_en TEXT NOT NULL,
    message_ko TEXT NOT NULL,
    expression VARCHAR(255) NOT NULL,
    meaning_ko VARCHAR(255) NOT NULL,
    example_en TEXT NOT NULL,
    opened BOOLEAN NOT NULL DEFAULT FALSE,
    PRIMARY KEY (user_id, postcard_date),
    CONSTRAINT fk_village_postcards_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
