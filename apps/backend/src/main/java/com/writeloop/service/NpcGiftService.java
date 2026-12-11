package com.writeloop.service;

import com.writeloop.persistence.NpcMissionSessionRepository;
import com.writeloop.dto.LobbyLayoutDto;
import com.writeloop.dto.NpcMissionDto.GiftCandidate;
import com.writeloop.dto.NpcMissionDto.GiftCandidates;
import com.writeloop.dto.NpcMissionDto.GiftRequest;
import com.writeloop.dto.WardrobeDto;
import com.writeloop.persistence.WardrobeItemRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

@Service
@Slf4j
@RequiredArgsConstructor
public class NpcGiftService {
    private final JdbcTemplate jdbc;
    private final LoopPointService points;
    private final NpcMissionSessionRepository sessions;
    private final WardrobeService wardrobe;
    private final WardrobeItemRepository items;
    private final LobbyLayoutService layouts;
    private final FurnitureOwnershipService furniture;

    @Transactional(readOnly = true)
    public GiftCandidates candidates(long userId, String npcId) {
        var npc = NpcMissionCatalog.fromId(npcId, HttpStatus.BAD_REQUEST);
        boolean given = givenOn(userId, points.seoulToday()).contains(npc.id);
        if (sessions.friendshipPoints(userId, npc.id) < NpcFriendship.ACQUAINTANCE.threshold) {
            return new GiftCandidates(given, List.of());
        }
        var fromRecipient = grantedIds(userId, npc.id);
        var available = inventory(userId).stream().filter(item -> !fromRecipient.contains(item.itemId())).toList();
        return new GiftCandidates(given, available);
    }

    Set<String> givenOn(long userId, LocalDate date) {
        return new HashSet<>(jdbc.queryForList("select npc_id from npc_gifts where user_id = ? and gift_date = ?",
                String.class, userId, date));
    }

    /** 오늘 이 이웃에게 건넨 선물을 답장 프롬프트용 한 줄로 만든다. 없거나 조회에 실패하면 빈 문자열. */
    String todayGiftKo(long userId, NpcMissionCatalog npc, LocalDate date) {
        List<String[]> rows;
        try {
            rows = jdbc.query("""
                    select item_type, reaction_tier from npc_gifts where user_id = ? and npc_id = ? and gift_date = ?
                    order by id limit 1
                    """, (rs, n) -> new String[]{rs.getString(1), rs.getString(2)}, userId, npc.id, date);
        } catch (DataAccessException failure) {
            // 선물 맥락은 답장을 꾸미는 보조 정보라, 읽지 못해도 답장은 그대로 만든다.
            log.warn("NPC gift context unavailable ({})", failure.getClass().getSimpleName());
            return "";
        }
        if (rows.isEmpty()) return "";
        var item = ItemCatalog.DEFAULT.find(rows.getFirst()[0]);
        if (item == null) return "";
        String feeling = switch (rows.getFirst()[1]) {
            case "FAVORITE" -> "아주 기뻐했음";
            case "LIKED" -> "반가워했음";
            default -> "고마워했음";
        };
        return "오늘 플레이어가 건넨 " + item.name() + " 선물을 받고 " + feeling;
    }

    private List<GiftCandidate> inventory(long userId) {
        var candidates = new ArrayList<GiftCandidate>();
        var clothes = wardrobe.getWardrobe(userId);
        var worn = WardrobeService.asMap(clothes.equipped()).values();
        for (var owned : clothes.items()) {
            var item = ItemCatalog.DEFAULT.find(owned.type());
            if (!Boolean.TRUE.equals(item.alwaysOwned()) && !worn.contains(item.id())) {
                candidates.add(new GiftCandidate(item.kind(), item.id(), item.id(), item.name()));
            }
        }
        var layout = layouts.getLayout(userId);
        if (layout != null && layout.stored() != null) {
            var bought = furniture.boughtItemIds(userId);
            for (var stored : layout.stored()) {
                var item = ItemCatalog.DEFAULT.find(stored.type());
                if (item == null || !item.isFurniture() || !item.draw().path("removable").asBoolean()) continue;
                var kind = ItemCatalog.furnitureOf(item);
                if (!kind.place() && !kind.fixed() && bought.getOrDefault(item.id(), List.of()).contains(stored.id())) {
                    candidates.add(new GiftCandidate(item.kind(), item.id(), stored.id(), item.name()));
                }
            }
        }
        return candidates;
    }

    private Set<String> grantedIds(long userId, String npcId) {
        return new HashSet<>(jdbc.queryForList(
                "select item_id from npc_neighbor_item_grants where user_id = ? and npc_id = ?",
                String.class, userId, npcId));
    }

    GiftCandidate requireGift(long userId, NpcMissionCatalog npc, LocalDate date, GiftRequest request, boolean negative) {
        if (request == null || grantedIds(userId, npc.id).contains(request.itemId())) throw invalid();
        if (!negative && givenOn(userId, date).contains(npc.id)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "오늘은 이 이웃에게 이미 선물을 건넸어요.");
        }
        return inventory(userId).stream()
                .filter(item -> item.kind().equals(request.kind()) && item.itemId().equals(request.itemId()))
                .findFirst().orElseThrow(NpcGiftService::invalid);
    }

    void record(long userId, NpcMissionCatalog npc, LocalDate date, GiftCandidate gift, NpcGiftCatalog.Tier tier) {
        jdbc.update("""
                insert into npc_gifts (user_id, npc_id, gift_date, item_kind, item_type, consumed_item_id,
                                       reaction_tier, friendship_gained) values (?, ?, ?, ?, ?, ?, ?, ?)
                """, userId, npc.id, date, gift.kind(), gift.itemType(), gift.kind().equals("furniture") ? gift.itemId() : null,
                tier.name(), tier.points);
    }

    WardrobeDto consumeWearable(long userId, String type) {
        if (items.deleteByUserIdAndItemType(userId, type) != 1) throw invalid();
        return wardrobe.getWardrobe(userId);
    }

    LobbyLayoutDto consumeFurniture(long userId, String id) {
        return layouts.removeStoredGift(userId, layouts.getLayout(userId), id);
    }

    private static ResponseStatusException invalid() {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, "지금 선물할 수 있는 보관품을 골라 주세요.");
    }
}
