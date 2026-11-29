package com.writeloop.dto;

import java.util.List;

/**
 * GET /api/furniture-shop: 진열대마다(앱 가구점 슬롯 순서) 그 계정에 보이는 가구와 가구점 가격.
 * 놓을 가구가 없는 진열대(후보를 모두 가짐)는 null이다.
 */
public record FurnitureShopDto(
        List<Slot> slots
) {
    public record Slot(
            String type,
            int price
    ) {
    }
}
