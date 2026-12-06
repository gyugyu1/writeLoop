package com.writeloop.service;

import com.writeloop.dto.LobbyLayoutDto;
import com.writeloop.dto.NpcMissionDto.NeighborGift;
import com.writeloop.dto.WardrobeDto;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
@RequiredArgsConstructor
class NpcNeighborGiftService {
    private final JdbcTemplate jdbc;
    private final ObjectProvider<Clock> clocks;
    private final WardrobeService wardrobe;
    private final FurnitureOwnershipService furniture;
    private final LobbyLayoutService layouts;

    record Grant(NeighborGift item, WardrobeDto wardrobe, LobbyLayoutDto layout) {
        static final Grant NONE = new Grant(null, null, null);
    }

    record Candidate(String type, String nameEn) {
        ItemCatalog.Item item() {
            return ItemCatalog.DEFAULT.find(type);
        }
    }

    static List<Candidate> pool(NpcMissionCatalog npc) {
        return switch (npc) {
            case OLIVER -> List.of(new Candidate("mufflerRed", "red scarf"), new Candidate("books", "stack of books"));
            case HAZEL -> List.of(new Candidate("smallPlant", "small potted plant"), new Candidate("capGreen", "green baseball cap"));
            case MILO -> List.of(new Candidate("wear-hat-bramble-beret", "berry beret"), new Candidate("rug", "rug"));
            case LUNA -> List.of(new Candidate("floorLamp", "floor lamp"), new Candidate("necklaceGold", "gold necklace"));
            case KYLE -> List.of(new Candidate("backpackRed", "red backpack"), new Candidate("frame", "picture frame"));
        };
    }

    static Candidate choose(NpcMissionCatalog npc, Set<String> clothes, Map<String, Integer> owned) {
        var candidates = pool(npc);
        for (var c : candidates) {
            if (c.item().isWearable() ? !clothes.contains(c.type()) : owned.getOrDefault(c.type(), 0) == 0) return c;
        }
        return candidates.stream().filter(c -> c.item().isFurniture()).findFirst().orElseThrow();
    }

    /** 호출자는 답장 완료 트랜잭션에서 계정 잠금을 먼저 획득한다. */
    Grant grant(long userId, NpcMissionCatalog npc, int level) {
        if (level < NpcFriendship.ACQUAINTANCE.level()) return Grant.NONE;
        var now = clocks.getIfAvailable(Clock::systemUTC).instant();
        boolean recent = Boolean.TRUE.equals(jdbc.queryForObject("""
                select exists(select 1 from npc_neighbor_item_grants
                    where user_id = ? and npc_id = ? and granted_at > ?)
                """, Boolean.class, userId, npc.id, Timestamp.from(now.minus(Duration.ofDays(7)))));
        if (recent) return Grant.NONE;
        var candidate = choose(npc, wardrobe.ownedTypes(userId), furniture.ownedCounts(userId));
        var item = candidate.item();
        String id = item.id();
        WardrobeDto clothes = null;
        LobbyLayoutDto layout = null;
        if (item.isWearable()) {
            wardrobe.addItem(userId, item.id(), now);
            clothes = wardrobe.getWardrobe(userId);
        } else {
            var added = layouts.storeNeighborGift(userId, item.id());
            layout = added.layout();
            id = added.itemId();
        }
        jdbc.update("""
                insert into npc_neighbor_item_grants (user_id, npc_id, granted_at, item_kind, item_type, item_id)
                values (?, ?, ?, ?, ?, ?)
                """, userId, npc.id, Timestamp.from(now), item.kind(), item.id(), id);
        return new Grant(new NeighborGift(item.kind(), item.id(), id, item.shopName(), candidate.nameEn()), clothes, layout);
    }
}
