package com.writeloop.service;

import com.writeloop.dto.VillageOutdoorDto;
import com.writeloop.dto.VillageOutdoorDto.Layout;
import com.writeloop.dto.VillageOutdoorDto.Placed;
import com.writeloop.dto.VillageOutdoorDto.Product;
import com.writeloop.dto.VillageOutdoorDto.Purchase;
import com.writeloop.exception.ApiException;
import com.writeloop.persistence.LoopPointBalanceEntity;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Transactional
public class VillageOutdoorService {
    private static final int MAX_PLACED = 80;
    private final LoopPointService points;
    private final JdbcTemplate jdbc;

    public VillageOutdoorDto state(long userId) {
        var balance = lockAccount(userId);
        return response(balance, inventory(userId), placements(userId));
    }

    public VillageOutdoorDto purchase(long userId, Purchase purchase) {
        if (purchase == null || purchase.quantity() < 1 || purchase.quantity() > 10) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_OUTDOOR_QUANTITY",
                    "한 번에 1개부터 10개까지 정수로 입력해 주세요.");
        }
        Product product = OutdoorPropCatalog.require(purchase.propId());
        var balance = lockAccount(userId);
        var owned = inventory(userId);
        int total = owned.get(product.propId()) + purchase.quantity();
        if (total > product.maxOwned()) {
            throw new ApiException(HttpStatus.CONFLICT, "OUTDOOR_OWNED_LIMIT",
                    "이 소품은 최대 " + product.maxOwned() + "개까지 가질 수 있어요.");
        }
        int price = product.price() * purchase.quantity();
        if (balance.getBalance() < price) {
            throw new ApiException(HttpStatus.CONFLICT, "NOT_ENOUGH_LOOP_POINTS", "룹이 모자라요.");
        }

        // 줍기와 배치는 보유량을 바꾸지 않으므로 구매 후 누적 수량은 품목별로 고유하다.
        points.spend(balance, price, "OUTDOOR_PROP_PURCHASE", product.propId() + ":" + total);
        jdbc.update("""
                INSERT INTO user_outdoor_prop_inventory (user_id, prop_id, owned_count)
                VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE owned_count = ?
                """, userId, product.propId(), total, total);
        owned.put(product.propId(), total);
        return response(balance, owned, placements(userId));
    }

    public VillageOutdoorDto replace(long userId, Layout layout) {
        if (layout == null || layout.placed() == null || layout.placed().size() > MAX_PLACED) {
            throw invalidLayout("배치할 소품 목록을 확인해 주세요. 최대 " + MAX_PLACED + "개까지 놓을 수 있어요.");
        }
        var balance = lockAccount(userId);
        var owned = inventory(userId);
        validatePlacement(layout.placed(), owned);

        List<Object[]> rows = new ArrayList<>();
        for (Placed p : layout.placed()) {
            rows.add(new Object[] {userId, p.id(), p.propId(), p.x(), p.z(), p.rotationY(), rows.size()});
        }
        jdbc.update("DELETE FROM user_village_outdoor_props WHERE user_id = ?", userId);
        jdbc.batchUpdate("""
                INSERT INTO user_village_outdoor_props (user_id, prop_client_id, prop_id, x, z, rotation_y, sort_order)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """, rows);
        return response(balance, owned, layout.placed());
    }

    // 배치 교체도 구매와 같은 행을 먼저 잠가 새로 산 소품과 다른 기기의 저장을 순서대로 처리한다.
    private LoopPointBalanceEntity lockAccount(long userId) {
        points.ensureAccount(userId);
        return points.lockAccount(userId);
    }

    private Map<String, Integer> inventory(long userId) {
        Map<String, Integer> owned = new LinkedHashMap<>();
        for (Product product : OutdoorPropCatalog.PRODUCTS) owned.put(product.propId(), 0);
        jdbc.query("SELECT prop_id, owned_count FROM user_outdoor_prop_inventory WHERE user_id = ?",
                rs -> { owned.put(rs.getString("prop_id"), rs.getInt("owned_count")); }, userId);
        return owned;
    }

    private List<Placed> placements(long userId) {
        return jdbc.query("""
                SELECT prop_client_id, prop_id, x, z, rotation_y
                FROM user_village_outdoor_props WHERE user_id = ? ORDER BY sort_order
                """, (rs, row) -> new Placed(rs.getString("prop_client_id"), rs.getString("prop_id"),
                rs.getDouble("x"), rs.getDouble("z"), rs.getDouble("rotation_y")), userId);
    }

    private static void validatePlacement(List<Placed> placed, Map<String, Integer> owned) {
        var ids = new HashSet<String>();
        var counts = new LinkedHashMap<String, Integer>();
        for (Placed p : placed) {
            if (p == null || p.id() == null || p.id().isBlank() || p.id().codePointCount(0, p.id().length()) > 64
                    || !ids.add(p.id())) {
                throw invalidLayout("배치 ID는 1~64자로 서로 다르게 입력해 주세요.");
            }
            OutdoorPropCatalog.require(p.propId());
            if (!Double.isFinite(p.x()) || !Double.isFinite(p.z()) || Math.abs(p.x()) > 1000
                    || Math.abs(p.z()) > 1000 || !Double.isFinite(p.rotationY())) {
                throw invalidLayout("야외 소품의 위치와 방향을 확인해 주세요.");
            }
            if (counts.merge(p.propId(), 1, Integer::sum) > owned.get(p.propId())) {
                throw new ApiException(HttpStatus.CONFLICT, "OUTDOOR_NOT_OWNED", "가진 수량보다 많이 놓을 수 없어요.");
            }
        }
    }

    private static ApiException invalidLayout(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, "INVALID_OUTDOOR_LAYOUT", message);
    }

    private static VillageOutdoorDto response(LoopPointBalanceEntity balance, Map<String, Integer> owned,
                                              List<Placed> placed) {
        var pocket = new LinkedHashMap<>(owned);
        for (Placed p : placed) {
            pocket.computeIfPresent(p.propId(), (id, count) -> Math.max(0, count - 1));
        }
        return new VillageOutdoorDto(balance.getBalance(), OutdoorPropCatalog.PRODUCTS, owned, pocket, placed, MAX_PLACED);
    }
}
