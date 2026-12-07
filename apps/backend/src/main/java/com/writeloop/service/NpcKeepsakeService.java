package com.writeloop.service;

import com.writeloop.dto.NpcMissionDto.Keepsake;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.Map;

@Service
@RequiredArgsConstructor
class NpcKeepsakeService {
    private final JdbcTemplate jdbc;

    Keepsake grant(long userId, NpcMissionCatalog npc, LocalDate date, int points) {
        if (npc.isShop() || points < NpcFriendship.BEST_FRIEND.threshold) return null;
        var gift = NpcKeepsakeCatalog.valueOf(npc.name());
        int inserted = jdbc.update("""
                insert ignore into npc_keepsakes (user_id, npc_id, keepsake_key, received_date, future_furniture_item_id)
                values (?, ?, ?, ?, ?)
                """, userId, gift.npcId, gift.key, date, gift.futureFurnitureItemId);
        return inserted == 1 ? gift.received(date, gift.futureFurnitureItemId) : null;
    }

    Map<String, Keepsake> received(long userId) {
        var result = new HashMap<String, Keepsake>();
        jdbc.query("""
                select npc_id, keepsake_key, received_date, future_furniture_item_id
                from npc_keepsakes where user_id = ?
                """, rs -> {
            var npc = NpcMissionCatalog.fromId(rs.getString("npc_id"));
            var gift = NpcKeepsakeCatalog.valueOf(npc.name());
            if (gift.key.equals(rs.getString("keepsake_key"))) {
                result.put(npc.id, gift.received(rs.getObject("received_date", LocalDate.class),
                        rs.getString("future_furniture_item_id")));
            }
        }, userId);
        return result;
    }
}
