package com.writeloop.service;

import com.writeloop.persistence.HomeShoppingOrderEntity;
import com.writeloop.persistence.HomeShoppingOrderRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 계정이 가진 로비 가구 개수(치울 수 있는 종류만). 처음 배치 몫과 라룹 홈쇼핑에서 산 개수를 더한다.
 * 장소가 딸린 가구(책상·책장·게시판·창문)는 세지 않는다. 배치 검사가 종류마다 정확히 하나를 따로 본다.
 */
@Service
@RequiredArgsConstructor
public class FurnitureOwnershipService {

    /** 처음 배치에 있는 치울 수 있는 가구(아이템 목록 파일의 starter). 모든 계정이 처음부터 가진 것으로 친다. */
    static final Map<String, Integer> STARTER_COUNTS = Map.copyOf(ItemCatalog.DEFAULT.starterCounts());

    private final HomeShoppingOrderRepository orderRepository;
    private final JdbcTemplate jdbc;

    /** 종류마다 가진 개수. 없는 종류는 0이다(맵에 없을 수 있다). */
    public Map<String, Integer> ownedCounts(Long userId) {
        Map<String, Integer> owned = new HashMap<>(STARTER_COUNTS);
        for (HomeShoppingOrderRepository.TypeCount bought : orderRepository.countByType(userId)) {
            owned.merge(bought.getType(), Math.toIntExact(bought.getCount()), Integer::sum);
        }
        jdbc.query("""
                select item_type, count(*) from npc_neighbor_item_grants
                where user_id = ? and item_kind = 'furniture' group by item_type
                """, rs -> {
            owned.merge(rs.getString(1), rs.getInt(2), Integer::sum);
        }, userId);
        jdbc.query("""
                select item_type, count(*) from npc_gifts
                where user_id = ? and item_kind = 'furniture' group by item_type
                """, rs -> {
            String type = rs.getString(1);
            owned.put(type, Math.max(0, owned.getOrDefault(type, 0) - rs.getInt(2)));
        }, userId);
        return owned;
    }

    /** 종류마다 산 가구의 id(산 차례, 주문 때 보관함에 더한 id). 가구가 아닌 종류(옷)도 들어 있으니 부르는 쪽이 가린다. */
    public Map<String, List<String>> boughtItemIds(Long userId) {
        Map<String, List<String>> ids = new LinkedHashMap<>();
        var consumed = consumedItemIds(userId);
        Set<String> deducted = new HashSet<>();
        for (HomeShoppingOrderEntity order : orderRepository.findAllByUserIdOrderByIdAsc(userId)) {
            String id = order.getItemId();
            if (consumed.contains(id)) {
                if (deducted.add(id)) continue;
                // 예전 중복 ID 주문 중 한 개만 소모됐다. 나머지는 ID 없는 구매분으로 복구한다.
                id = null;
            }
            ids.computeIfAbsent(order.getFurnitureType(), type -> new ArrayList<>()).add(id);
        }
        jdbc.query("""
                select item_type, item_id from npc_neighbor_item_grants
                where user_id = ? and item_kind = 'furniture' order by id
                """, rs -> {
            String id = rs.getString(2);
            if (!consumed.contains(id)) ids.computeIfAbsent(rs.getString(1), type -> new ArrayList<>()).add(id);
        }, userId);
        return ids;
    }

    Set<String> consumedItemIds(Long userId) {
        return new HashSet<>(jdbc.queryForList("""
                select consumed_item_id from npc_gifts where user_id = ? and item_kind = 'furniture'
                """, String.class, userId));
    }
}
