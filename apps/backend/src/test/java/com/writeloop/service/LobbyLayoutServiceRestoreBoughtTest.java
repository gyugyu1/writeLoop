package com.writeloop.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.writeloop.dto.LobbyLayoutDto;
import com.writeloop.exception.ApiException;
import com.writeloop.persistence.LobbyLayoutRepository;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

/**
 * 배치를 저장할 때 산 가구(구매 기록의 가구 id)가 빠져 있으면 보관함에 되돌린다(2026-11-29 사용자 결정 "저장 때 서버가 되돌림").
 * 처음 배치 몫은 되돌리지 않고, 다 되돌리면 40개를 넘으면 저장하지 않고 409 LAYOUT_STALE이다.
 */
class LobbyLayoutServiceRestoreBoughtTest {

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final long USER = 7L;

    private final LobbyLayoutRepository repository = mock(LobbyLayoutRepository.class);
    private final FurnitureOwnershipService ownership = mock(FurnitureOwnershipService.class);
    private final LobbyLayoutService service = new LobbyLayoutService(repository, JSON);

    LobbyLayoutServiceRestoreBoughtTest() {
        HouseUpgradeService houses = mock(HouseUpgradeService.class);
        when(houses.completedLevel(USER)).thenReturn(HouseUpgradeCatalog.DEFAULT.level(1));
        ReflectionTestUtils.setField(service, "houseUpgradeService", houses);
        ReflectionTestUtils.setField(service, "furnitureOwnershipService", ownership);
    }

    /** 처음 배치 몫에 산 가구를 더한 가진 개수와 산 가구 id를 준다. */
    private void owns(Map<String, List<String>> bought) {
        Map<String, Integer> owned = new HashMap<>(FurnitureOwnershipService.STARTER_COUNTS);
        bought.forEach((type, ids) -> owned.merge(type, ids.size(), Integer::sum));
        when(ownership.ownedCounts(USER)).thenReturn(owned);
        when(ownership.boughtItemIds(USER)).thenReturn(bought);
    }

    @Test
    void boughtFurnitureMissingFromOlderLayoutGoesBackToStorage() {
        Map<String, List<String>> bought = new LinkedHashMap<>();
        bought.put("rainbootPlanter", List.of("rainbootPlanter-1"));
        bought.put("cloudDesk", List.of("cloudDesk-1"));
        owns(bought);

        LobbyLayoutDto saved = service.saveLayout(USER, p0(true, List.of()));

        assertThat(storedIds(saved)).containsExactly("cloudDesk-1", "rainbootPlanter-1");
        verify(repository).upsert(eq(USER), anyInt(), anyString(), any());
    }

    @Test
    void layoutThatAlreadyHasBoughtFurnitureIsSavedAsIs() {
        owns(Map.of("cloudDesk", List.of("cloudDesk-1")));

        LobbyLayoutDto saved = service.saveLayout(USER, p0(true, List.of("cloudDesk-1:cloudDesk")));

        assertThat(storedIds(saved)).containsExactly("cloudDesk-1");
    }

    @Test
    void starterLampIsNotRestoredWhenTheBoughtLampIsThere() {
        // 처음 받은 스탠드(lamp)를 뺀 배치에 산 스탠드(lamp-1)가 있다: 가진 2개, 배치 1개지만 산 스탠드는 이미 있어 되돌리지 않는다
        owns(Map.of("lamp", List.of("lamp-1")));

        LobbyLayoutDto saved = service.saveLayout(USER, p0(false, List.of("lamp-1:lamp")));

        assertThat(storedIds(saved)).containsExactly("lamp-1");
    }

    @Test
    void twoPurchaseRecordsWithTheSameIdRestoreTwoPieces() {
        // 예전 서버가 오래된 배치 저장 뒤 같은 id를 다시 준 구매 기록 둘(books-1, books-1): 빈 보관함으로 저장하면 책 두 권을 되돌린다
        owns(Map.of("books", List.of("books-1", "books-1")));

        LobbyLayoutDto saved = service.saveLayout(USER, p0(true, List.of()));
        assertThat(storedIds(saved)).containsExactly("books-1", "books-2");

        // 되돌린 배치를 다시 저장해도 두 권 그대로다
        List<String> again = new ArrayList<>();
        for (LobbyLayoutDto.StoredItem item : saved.stored()) {
            again.add(item.id() + ":" + item.type());
        }
        assertThat(storedIds(service.saveLayout(USER, p0(true, again)))).containsExactly("books-1", "books-2");
    }

    @Test
    void restoringPastFortyRejectsTheSaveAndKeepsTheStoredLayout() {
        // 가진 책 33권(산 것)과 산 구름 책상: 처음 배치 7개 + 책 33권 = 40개인 오래된 배치에는 구름 책상이 없다
        List<String> books = new ArrayList<>();
        List<String> storedBooks = new ArrayList<>();
        for (int i = 1; i <= 33; i++) {
            books.add("books-" + i);
            storedBooks.add("books-" + i + ":books");
        }
        Map<String, List<String>> bought = new LinkedHashMap<>();
        bought.put("books", books);
        bought.put("cloudDesk", List.of("cloudDesk-1"));
        owns(bought);

        assertThatThrownBy(() -> service.saveLayout(USER, p0(true, storedBooks)))
                .isInstanceOf(ApiException.class)
                .extracting("code")
                .isEqualTo("LAYOUT_STALE");
        verify(repository, never()).upsert(any(), anyInt(), anyString(), any());
    }

    private static List<String> storedIds(LobbyLayoutDto layout) {
        return layout.stored() == null ? List.of() : layout.stored().stream().map(LobbyLayoutDto.StoredItem::id).toList();
    }

    /** 처음 배치 P0(스탠드는 withLamp일 때만) + 보관함("id:type"). */
    private static ObjectNode p0(boolean withLamp, List<String> stored) {
        ObjectNode layout = JSON.createObjectNode();
        layout.put("version", 2);
        ArrayNode items = layout.putArray("items");
        items.add(floorItem("desk", "desk", 1.5, 5.5, 0));
        items.add(floorItem("bookcase", "bookcase", 0.5, 2.5, 1));
        items.add(floorItem("wardrobe", "wardrobe", 7.5, 3.5, 3));
        items.add(floorItem("rug", "rug", 4.6, 7.2, 0));
        items.add(wallItem("board", "board", 1.8));
        items.add(wallItem("window", "window", 4.8));
        if (withLamp) {
            ObjectNode lamp = items.addObject();
            lamp.put("id", "lamp");
            lamp.put("type", "lamp");
            lamp.putObject("on").put("parent", "desk").put("slot", 0).put("facing", 0);
        }
        if (!stored.isEmpty()) {
            ArrayNode list = layout.putArray("stored");
            for (String entry : stored) {
                String[] parts = entry.split(":");
                list.addObject().put("id", parts[0]).put("type", parts[1]);
            }
        }
        return layout;
    }

    private static ObjectNode floorItem(String id, String type, double x, double z, int facing) {
        ObjectNode node = JSON.createObjectNode();
        node.put("id", id);
        node.put("type", type);
        node.putObject("floor").put("x", x).put("z", z).put("facing", facing);
        return node;
    }

    private static ObjectNode wallItem(String id, String type, double along) {
        ObjectNode node = JSON.createObjectNode();
        node.put("id", id);
        node.put("type", type);
        node.putObject("wall").put("wall", "back").put("along", along);
        return node;
    }
}
