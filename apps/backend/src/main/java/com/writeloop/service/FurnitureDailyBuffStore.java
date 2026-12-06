package com.writeloop.service;

import com.writeloop.dto.FurnitureInteractionDto.Buff;
import com.writeloop.dto.FurnitureInteractionDto.Status;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.EnumMap;

@Repository
@RequiredArgsConstructor
class FurnitureDailyBuffStore {
    private final JdbcTemplate jdbc;

    EnumMap<FurnitureBuffCategory, Buff> today(long userId, LocalDate date) {
        var buffs = new EnumMap<FurnitureBuffCategory, Buff>(FurnitureBuffCategory.class);
        for (var category : FurnitureBuffCategory.values()) {
            buffs.put(category, new Buff(category, Status.NONE, null, null, 0, category.label, category.targetLabel, null, null));
        }
        jdbc.query("""
                SELECT category, status, furniture_type, furniture_item_id, bonus_amount, activated_at, consumed_at
                FROM room_furniture_daily_buffs WHERE user_id = ? AND buff_date = ?
                """, rs -> {
            var category = FurnitureBuffCategory.valueOf(rs.getString("category"));
            var consumedAt = rs.getTimestamp("consumed_at");
            buffs.put(category, new Buff(category, Status.valueOf(rs.getString("status")), rs.getString("furniture_type"),
                    rs.getString("furniture_item_id"), rs.getInt("bonus_amount"), category.label, category.targetLabel,
                    rs.getTimestamp("activated_at").toInstant(), consumedAt == null ? null : consumedAt.toInstant()));
        }, userId, date);
        return buffs;
    }

    // 모든 변경은 호출자의 계정 잔액 행 잠금 아래에서 일어난다.
    void activate(long userId, LocalDate date, Buff buff) {
        var now = Timestamp.from(buff.activatedAt());
        jdbc.update("""
                INSERT INTO room_furniture_daily_buffs
                    (user_id, buff_date, category, furniture_type, furniture_item_id, bonus_amount, status, activated_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)
                ON DUPLICATE KEY UPDATE furniture_type = ?, furniture_item_id = ?, bonus_amount = ?, activated_at = ?, updated_at = ?
                """, userId, date, buff.category().name(), buff.furnitureType(), buff.furnitureItemId(), buff.bonusAmount(), now, now,
                buff.furnitureType(), buff.furnitureItemId(), buff.bonusAmount(), now, now);
    }

    Integer consume(long userId, LocalDate date, FurnitureBuffCategory category, LoopPointService.Activity activity,
                    String sourceId, Instant instant) {
        var now = Timestamp.from(instant);
        int changed = jdbc.update("""
                UPDATE room_furniture_daily_buffs SET status = 'CONSUMED', consumed_at = ?, consumed_activity = ?,
                    consumed_source_id = ?, updated_at = ?
                WHERE user_id = ? AND buff_date = ? AND category = ? AND status = 'ACTIVE'
                """, now, activity.name(), sourceId, now, userId, date, category.name());
        if (changed == 0) return null;
        return jdbc.queryForObject("""
                SELECT bonus_amount FROM room_furniture_daily_buffs WHERE user_id = ? AND buff_date = ? AND category = ?
                """, Integer.class, userId, date, category.name());
    }
}
