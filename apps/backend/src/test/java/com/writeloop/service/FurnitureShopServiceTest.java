package com.writeloop.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.writeloop.dto.FurnitureShopDto;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class FurnitureShopServiceTest {

    private static FurnitureShopService.Stock stock(List<List<String>> slots) {
        return FurnitureShopService.validate(new FurnitureShopService.StockFile(
                List.of(
                        new FurnitureShopService.StockRow("rainbootPlanter", 60),
                        new FurnitureShopService.StockRow("catPostDesk", 220),
                        new FurnitureShopService.StockRow("cloudDesk", 220)),
                slots));
    }

    private static List<String> types(List<FurnitureShopDto.Slot> slots) {
        List<String> list = new ArrayList<>();
        slots.forEach(s -> list.add(s == null ? null : s.type() + ":" + s.price()));
        return list;
    }

    @Test
    void firstCandidateNotOwnedIsShown() {
        FurnitureShopService.Stock stock = stock(List.of(List.of("catPostDesk", "cloudDesk"), List.of("rainbootPlanter")));
        assertThat(types(FurnitureShopService.displayFor(stock, Map.of()))).containsExactly("catPostDesk:220", "rainbootPlanter:60");
        assertThat(types(FurnitureShopService.displayFor(stock, Map.of("catPostDesk", 1)))).containsExactly("cloudDesk:220", "rainbootPlanter:60");
        // 개수 0은 가진 것이 아니다
        assertThat(types(FurnitureShopService.displayFor(stock, Map.of("catPostDesk", 0)))).containsExactly("catPostDesk:220", "rainbootPlanter:60");
    }

    @Test
    void slotIsEmptyWhenAllCandidatesOwned() {
        FurnitureShopService.Stock stock = stock(List.of(List.of("catPostDesk", "cloudDesk"), List.of("rainbootPlanter")));
        assertThat(types(FurnitureShopService.displayFor(stock, Map.of("catPostDesk", 2, "cloudDesk", 1)))).containsExactly(null, "rainbootPlanter:60");
    }

    @Test
    void sameFurnitureIsNotShownOnTwoSlots() {
        FurnitureShopService.Stock stock = stock(List.of(List.of("cloudDesk"), List.of("cloudDesk", "catPostDesk"), List.of("cloudDesk")));
        assertThat(types(FurnitureShopService.displayFor(stock, Map.of()))).containsExactly("cloudDesk:220", "catPostDesk:220", null);
    }

    @Test
    void stockFileOfAppIsValid() {
        assertThat(types(FurnitureShopService.displayFor(FurnitureShopService.STOCK, Map.of()))).containsExactly(
                "rainbootPlanter:60", "catPostDesk:220", "stargazerBed:320", "walnutBed:320", "grandmasFloorBedding:200", "cloudDesk:220");
    }

    @Test
    void invalidStockFilesAreRejected() {
        // 후보가 상품에 없다
        assertThatThrownBy(() -> stock(List.of(List.of("walnutBed")))).isInstanceOf(IllegalStateException.class);
        // 아이템 목록에 없는 가구
        assertThatThrownBy(() -> FurnitureShopService.validate(new FurnitureShopService.StockFile(
                List.of(new FurnitureShopService.StockRow("nope", 10)), List.of(List.of("nope")))))
                .isInstanceOf(IllegalStateException.class);
        // 장소가 딸린 가구(책상)는 팔 수 없다
        assertThatThrownBy(() -> FurnitureShopService.validate(new FurnitureShopService.StockFile(
                List.of(new FurnitureShopService.StockRow("desk", 10)), List.of(List.of("desk")))))
                .isInstanceOf(IllegalStateException.class);
        // 가격이 없다
        assertThatThrownBy(() -> FurnitureShopService.validate(new FurnitureShopService.StockFile(
                List.of(new FurnitureShopService.StockRow("cloudDesk", null)), List.of(List.of("cloudDesk")))))
                .isInstanceOf(IllegalStateException.class);
        // 옷은 가구점 상품이 아니다
        assertThatThrownBy(() -> FurnitureShopService.validate(new FurnitureShopService.StockFile(
                List.of(new FurnitureShopService.StockRow("capOrange", 60)), List.of(List.of("capOrange")))))
                .isInstanceOf(IllegalStateException.class);
    }
}
