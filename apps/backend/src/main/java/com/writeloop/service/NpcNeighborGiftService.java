package com.writeloop.service;

import com.writeloop.dto.LobbyLayoutDto;
import com.writeloop.dto.NpcMissionDto.NeighborGift;
import com.writeloop.dto.WardrobeDto;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
@RequiredArgsConstructor
class NpcNeighborGiftService {
    private final JdbcTemplate jdbc;
    private final NamedParameterJdbcTemplate namedJdbc;
    private final ObjectProvider<Clock> clocks;
    private final NeighborGiftChance chance;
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

    /**
     * 이웃이 건네는 선물 후보. 앞의 것부터 아직 없는 것을 준다. 모두 상점에서 파는(모델·아이콘이 있는) 실제 아이템이고,
     * 이웃마다 성격에 맞는 것을 골라 서로 겹치지 않게 늘렸다(앞의 두 개는 예전 순서 그대로).
     */
    static List<Candidate> pool(NpcMissionCatalog npc) {
        return switch (npc) {
            case ARTHUR -> List.of(new Candidate("books", "stack of books"), new Candidate("frame", "picture frame"),
                    new Candidate("nightstand", "nightstand"), new Candidate("lamp", "desk lamp"));
            case CHLOE -> List.of(new Candidate("mufflerRed", "red scarf"), new Candidate("rug", "rug"),
                    new Candidate("wear-top-tide-sailor", "striped sailor knit"),
                    new Candidate("wear-bottom-jetty-denim", "indigo denim shorts"), new Candidate("tshirtYellow", "yellow T-shirt"));
            case LEO -> List.of(new Candidate("capGreen", "green baseball cap"), new Candidate("frame", "picture frame"),
                    new Candidate("wear-hat-breakwater-bucket", "marine bucket hat"), new Candidate("capBlue", "blue baseball cap"));
            case CELINE -> List.of(new Candidate("necklaceGold", "gold necklace"), new Candidate("floorLamp", "floor lamp"),
                    new Candidate("wear-face-honey-panto", "honey panto sunglasses"), new Candidate("sunglassesBlack", "black sunglasses"));
            case BRUNO -> List.of(new Candidate("frame", "picture frame"), new Candidate("rug", "rug"),
                    new Candidate("wear-top-kiln-jacket", "coral work jacket"), new Candidate("shoesBrown", "brown sneakers"));
            case OLIVER -> List.of(new Candidate("mufflerRed", "red scarf"), new Candidate("books", "stack of books"),
                    new Candidate("wear-hat-peddler-straw", "straw peddler hat"), new Candidate("shoesWhite", "white sneakers"));
            case HAZEL -> List.of(new Candidate("smallPlant", "small potted plant"), new Candidate("capGreen", "green baseball cap"),
                    new Candidate("plant", "potted plant"), new Candidate("wear-bottom-sage-cargo", "sage cargo shorts"));
            case MILO -> List.of(new Candidate("wear-hat-bramble-beret", "berry beret"), new Candidate("rug", "rug"),
                    new Candidate("tshirtOrange", "orange T-shirt"), new Candidate("shortsBrown", "brown shorts"));
            case LUNA -> List.of(new Candidate("floorLamp", "floor lamp"), new Candidate("necklaceGold", "gold necklace"),
                    new Candidate("tshirtWhite", "white T-shirt"), new Candidate("shortsNavy", "navy shorts"));
            case KYLE -> List.of(new Candidate("backpackRed", "red backpack"), new Candidate("frame", "picture frame"),
                    new Candidate("wear-hat-field-cap", "field cap"), new Candidate("shoesRed", "red sneakers"));
        };
    }

    /** 아직 없는 것을 먼저 고른다. 모두 가졌으면 가구 중 가장 적게 가진 것을 준다(옷은 한 벌만 가질 수 있다). */
    static Candidate choose(NpcMissionCatalog npc, Set<String> clothes, Map<String, Integer> owned) {
        var candidates = pool(npc);
        for (var c : candidates) {
            if (c.item().isWearable() ? !clothes.contains(c.type()) : owned.getOrDefault(c.type(), 0) == 0) return c;
        }
        return candidates.stream().filter(c -> c.item().isFurniture())
                .min(java.util.Comparator.comparingInt(c -> owned.getOrDefault(c.type(), 0))).orElseThrow();
    }

    /** 호출자는 답장 완료 트랜잭션에서 계정 잠금을 먼저 획득한다. */
    Grant grant(long userId, NpcMissionCatalog npc, int level, long turnId) {
        if (level < NpcFriendship.REGULAR.level()) return Grant.NONE;
        var now = clocks.getIfAvailable(Clock::systemUTC).instant();
        boolean recent = Boolean.TRUE.equals(jdbc.queryForObject("""
                select exists(select 1 from npc_neighbor_item_grants
                    where user_id = ? and npc_id = ? and granted_at > ?)
                """, Boolean.class, userId, npc.id, Timestamp.from(now.minus(Duration.ofDays(7)))));
        if (recent) return Grant.NONE;
        int misses = jdbc.queryForObject("""
                select coalesce(max(misses), 0) from npc_neighbor_gift_misses where user_id = ? and npc_id = ?
                """, Integer.class, userId, npc.id);
        if (misses < 3 && !chance.draw()) {
            jdbc.update("""
                    insert into npc_neighbor_gift_misses (user_id, npc_id, misses) values (?, ?, 1)
                    on duplicate key update misses = misses + 1
                    """, userId, npc.id);
            return Grant.NONE;
        }
        jdbc.update("delete from npc_neighbor_gift_misses where user_id = ? and npc_id = ?", userId, npc.id);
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
        var itemGift = new NeighborGift(item.kind(), item.id(), id, item.shopName(), candidate.nameEn(), null, null);
        var line = npc.giftLine(itemGift);
        var gift = itemGift.withMessage(line.en(), line.ko());
        jdbc.update("""
                insert into npc_neighbor_item_grants (user_id, npc_id, granted_at, item_kind, item_type, item_id,
                    turn_id, name_ko, name_en, message_en, message_ko) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, userId, npc.id, Timestamp.from(now), item.kind(), item.id(), id, turnId,
                gift.nameKo(), gift.nameEn(), gift.messageEn(), gift.messageKo());
        return new Grant(gift, clothes, layout);
    }

    boolean updateLine(long sessionId, int turnNo, String en, String ko) {
        return jdbc.update("""
                update npc_neighbor_item_grants g join npc_mission_turns t on g.turn_id = t.id
                set g.message_en = ?, g.message_ko = ? where t.session_id = ? and t.turn_no = ?
                """, en, ko, sessionId, turnNo) == 1;
    }

    Map<Long, NeighborGift> bySessionIds(List<Long> sessionIds) {
        var gifts = new HashMap<Long, NeighborGift>();
        namedJdbc.query("""
                select g.turn_id, g.item_kind, g.item_type, g.item_id, g.name_ko, g.name_en, g.message_en, g.message_ko
                from npc_mission_turns t join npc_neighbor_item_grants g on g.turn_id = t.id
                where t.session_id in (:ids)
                """, Map.of("ids", sessionIds), rs -> {
            gifts.put(rs.getLong("turn_id"), new NeighborGift(rs.getString("item_kind"), rs.getString("item_type"),
                    rs.getString("item_id"), rs.getString("name_ko"), rs.getString("name_en"),
                    rs.getString("message_en"), rs.getString("message_ko")));
        });
        return gifts;
    }
}
