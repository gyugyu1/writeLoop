-- 플레이어 캐릭터 외모: 계정마다 가진 특별 모양과 부위별로 고른 모양.
-- 외모 항목(기본·특별, 가격)은 아이템 목록 파일(catalog/items.json)의 kind appearance다. 기본 모양은 모두가 가져 행을 두지 않는다.
-- 회원 탈퇴 때 AccountDataPurgeService가 함께 지운다(사용자 행을 지울 때 외래 키로도 지워진다).

-- 룹으로 산 특별 모양. 모양마다 하나만 가진다.
CREATE TABLE `appearance_items` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `user_id` bigint NOT NULL,
  `item_id` varchar(40) NOT NULL,
  `acquired_at` datetime(6) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_appearance_items_user_item` (`user_id`, `item_id`),
  CONSTRAINT `fk_appearance_items_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 부위별로 고른 모양. 계정마다 한 줄이고, 줄이 있으면 처음 고르기를 마친 것이다(chosen_at은 처음 고른 때).
CREATE TABLE `appearance_looks` (
  `user_id` bigint NOT NULL,
  `hair_item` varchar(40) NOT NULL,
  `eyes_item` varchar(40) NOT NULL,
  `nose_item` varchar(40) NOT NULL,
  `mouth_item` varchar(40) NOT NULL,
  `skin_item` varchar(40) NOT NULL,
  `hair_color_item` varchar(40) NOT NULL,
  `chosen_at` datetime(6) NOT NULL,
  `updated_at` datetime(6) NOT NULL,
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_appearance_looks_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
