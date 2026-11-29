package com.writeloop.dto;

import java.util.List;

/** POST /api/furniture-shop/orders: 장바구니에 담은 가구마다 종류와 화면에 보인 가격. */
public record FurnitureShopOrderRequestDto(
        List<Item> items
) {
    public record Item(
            String type,
            Integer price
    ) {
    }
}
