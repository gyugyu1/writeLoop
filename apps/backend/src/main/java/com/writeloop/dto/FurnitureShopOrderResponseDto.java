package com.writeloop.dto;

import java.util.List;

/** 가구점 계산대 주문 결과: 산 가구와 값·보관함에 더한 가구 id, 합계, 주문 뒤 잔액, 주문 뒤 저장된 배치, 주문 뒤 진열. */
public record FurnitureShopOrderResponseDto(
        List<Item> items,
        int total,
        int balance,
        LobbyLayoutDto layout,
        FurnitureShopDto shop
) {
    public record Item(
            String type,
            int price,
            String itemId
    ) {
    }
}
