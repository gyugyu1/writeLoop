package com.writeloop.service;

import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.FurnitureShopDto;
import com.writeloop.dto.FurnitureShopOrderRequestDto;
import com.writeloop.dto.FurnitureShopOrderResponseDto;
import com.writeloop.exception.ApiException;
import com.writeloop.persistence.HomeShoppingOrderEntity;
import com.writeloop.persistence.HomeShoppingOrderRepository;
import com.writeloop.persistence.LoopPointBalanceEntity;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 마을 가구점: 진열대마다 그 계정에 보일 가구를 고르고(이미 가진 가구는 뺀다), 계산대에서 장바구니를 한 번에 룹으로 산다(전부 사거나 전부 안 산다).
 * 진열 후보와 가구점 가격은 catalog/furniture-shop-stock.json에서 읽는다. 가구점 가격은 아이템 목록의 price와 따로라 홈쇼핑 상품이 아니다.
 * 산 가구는 배치 보관함에 더하고, 산 기록과 룹 사용 기록은 홈쇼핑 가구 주문과 같은 방식으로 가구마다 남긴다(가진 개수도 그 기록으로 센다).
 */
@Service
@RequiredArgsConstructor
public class FurnitureShopService {

    static final String STOCK_PATH = "catalog/furniture-shop-stock.json";

    /** 진열 파일: 가구점 가격(파일 순서)과 진열대마다의 후보(앞에 적은 것부터). */
    static final Stock STOCK = loadStock(STOCK_PATH);

    private final LoopPointService loopPointService;
    private final FurnitureOwnershipService furnitureOwnershipService;
    private final LobbyLayoutService lobbyLayoutService;
    private final HomeShoppingOrderRepository orderRepository;

    record Stock(Map<String, Integer> prices, List<List<String>> slots) {
    }

    record StockRow(String id, Integer price) {
    }

    record StockFile(List<StockRow> products, List<List<String>> slots) {
    }

    static Stock loadStock(String path) {
        try (InputStream in = FurnitureShopService.class.getClassLoader().getResourceAsStream(path)) {
            if (in == null) {
                throw new IllegalStateException("가구점 진열 파일이 없다: " + path);
            }
            ObjectMapper mapper = new ObjectMapper().configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false);
            return validate(mapper.readValue(in, StockFile.class));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** 진열 파일을 검사한다: 상품은 보관함에 넣을 수 있는 가구이고 가격이 있으며, 진열대 후보는 모두 상품에 있다. */
    static Stock validate(StockFile file) {
        if (file.products() == null || file.slots() == null || file.slots().isEmpty()) {
            throw new IllegalStateException("가구점 진열 파일에 products·slots가 없다");
        }
        Map<String, Integer> prices = new LinkedHashMap<>();
        for (StockRow row : file.products()) {
            ItemCatalog.Item item = row == null ? null : ItemCatalog.DEFAULT.find(row.id());
            if (item == null || !item.isFurniture()) {
                throw new IllegalStateException("가구점 상품이 아이템 목록의 가구가 아니다: " + (row == null ? null : row.id()));
            }
            ItemCatalog.Furniture kind = ItemCatalog.furnitureOf(item);
            // 보관함에 넣었다 꺼내 놓을 수 있는 가구만 판다(장소가 딸린 가구·붙박이는 종류마다 하나라 팔 수 없다)
            if (!item.draw().path("removable").asBoolean(false) || kind.place() || kind.fixed()) {
                throw new IllegalStateException("가구점에서 팔 수 없는 가구다: " + row.id());
            }
            if (row.price() == null || row.price() <= 0) {
                throw new IllegalStateException("가구점 가격이 없다: " + row.id());
            }
            if (prices.put(row.id(), row.price()) != null) {
                throw new IllegalStateException("가구점 상품이 두 번 있다: " + row.id());
            }
        }
        List<List<String>> slots = new ArrayList<>();
        for (List<String> candidates : file.slots()) {
            if (candidates == null) {
                throw new IllegalStateException("가구점 진열대 후보가 없다");
            }
            for (String id : candidates) {
                if (!prices.containsKey(id)) {
                    throw new IllegalStateException("가구점 진열대 후보가 상품에 없다: " + id);
                }
            }
            slots.add(List.copyOf(candidates));
        }
        return new Stock(Collections.unmodifiableMap(prices), List.copyOf(slots));
    }

    /**
     * 진열대마다 놓을 가구: 후보를 앞에서부터 보고, 그 계정이 가진(개수 1 이상) 가구와 앞 진열대에 이미 놓은 가구는 건너뛴다.
     * 남는 후보가 없으면 null(빈 진열대)이다.
     */
    static List<FurnitureShopDto.Slot> displayFor(Stock stock, Map<String, Integer> owned) {
        List<FurnitureShopDto.Slot> slots = new ArrayList<>();
        Set<String> shown = new HashSet<>();
        for (List<String> candidates : stock.slots()) {
            FurnitureShopDto.Slot slot = null;
            for (String id : candidates) {
                if (owned.getOrDefault(id, 0) > 0 || shown.contains(id)) {
                    continue;
                }
                slot = new FurnitureShopDto.Slot(id, stock.prices().get(id));
                shown.add(id);
                break;
            }
            slots.add(slot);
        }
        return Collections.unmodifiableList(slots);
    }

    /** 그 계정의 진열. 로그인하지 않았으면(userId null) 모든 계정이 처음부터 가진 가구만 가진 것으로 본다. */
    @Transactional(readOnly = true)
    public FurnitureShopDto getShop(Long userId) {
        Map<String, Integer> owned = userId == null
                ? FurnitureOwnershipService.STARTER_COUNTS
                : furnitureOwnershipService.ownedCounts(userId);
        return new FurnitureShopDto(displayFor(STOCK, owned));
    }

    /**
     * 장바구니를 산다. 한 트랜잭션에서 잔액 행을 잠그고, 그 뒤의 진열(가진 가구를 뺀 것)에 있는지와 가격을 상품마다 본 뒤,
     * 합계만큼 룹이 있으면 보관함에 더하고 룹을 쓴다. 하나라도 맞지 않거나 보관함이 차면(LAYOUT_FULL) 아무것도 바뀌지 않는다.
     * 같은 계정의 주문은 잔액 행 잠금으로 하나씩 처리된다.
     */
    @Transactional
    public FurnitureShopOrderResponseDto order(Long userId, FurnitureShopOrderRequestDto request) {
        // 시작 선물(처음이면)은 주문과 따로 먼저 넣는다(홈쇼핑·옷집과 같다)
        loopPointService.ensureAccount(userId);
        List<FurnitureShopOrderRequestDto.Item> items = request == null ? null : request.items();
        if (items == null || items.isEmpty()) {
            throw invalid();
        }
        Set<String> seen = new HashSet<>();
        for (FurnitureShopOrderRequestDto.Item item : items) {
            if (item == null || item.type() == null || item.price() == null || !seen.add(item.type())) {
                throw invalid();
            }
        }
        // 이 트랜잭션의 첫 문장은 잔액 행 잠금이다(그 뒤의 읽기가 최신 값이다)
        LoopPointBalanceEntity balance = loopPointService.lockAccount(userId);
        Map<String, Integer> shown = new LinkedHashMap<>();
        for (FurnitureShopDto.Slot slot : displayFor(STOCK, furnitureOwnershipService.ownedCounts(userId))) {
            if (slot != null) {
                shown.put(slot.type(), slot.price());
            }
        }
        int total = 0;
        for (FurnitureShopOrderRequestDto.Item item : items) {
            Integer price = shown.get(item.type());
            if (price == null) {
                throw new ApiException(HttpStatus.CONFLICT, "NOT_ON_DISPLAY", "지금 진열하지 않은 가구예요.");
            }
            if (!item.price().equals(price)) {
                throw new ApiException(HttpStatus.CONFLICT, "PRICE_CHANGED", "가격이 바뀌었어요. 다시 확인해 주세요.");
            }
            total += price;
        }
        if (balance.getBalance() < total) {
            throw new ApiException(HttpStatus.CONFLICT, "NOT_ENOUGH_LOOP_POINTS", "룹이 모자라요.");
        }
        // 보관함에는 한 번에 더한다(저장 문장이 영속성 컨텍스트를 비우므로 가구마다 저장하지 않는다)
        List<String> types = items.stream().map(FurnitureShopOrderRequestDto.Item::type).toList();
        LobbyLayoutService.AddedAllToStorage added = lobbyLayoutService.addAllToStorage(userId, types);
        List<FurnitureShopOrderResponseDto.Item> bought = new ArrayList<>();
        Instant now = Instant.now();
        for (int i = 0; i < types.size(); i++) {
            String type = types.get(i);
            int price = shown.get(type);
            String itemId = added.itemIds().get(i);
            HomeShoppingOrderEntity order = orderRepository.save(new HomeShoppingOrderEntity(userId, type, price, itemId, now));
            loopPointService.spend(balance, price, HomeShoppingService.PURCHASE_REASON, "order-" + order.getId());
            bought.add(new FurnitureShopOrderResponseDto.Item(type, price, itemId));
        }
        FurnitureShopDto shop = new FurnitureShopDto(displayFor(STOCK, furnitureOwnershipService.ownedCounts(userId)));
        return new FurnitureShopOrderResponseDto(List.copyOf(bought), total, balance.getBalance(), added.layout(), shop);
    }

    private static ApiException invalid() {
        return new ApiException(HttpStatus.BAD_REQUEST, "INVALID_ORDER", "주문 내용이 맞지 않아요.");
    }
}
