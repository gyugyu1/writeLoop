package com.writeloop.dto;

/** 특별 외모 하나를 룹으로 사는 요청: 부위와 그 부위의 part. price는 앱이 보여 준 가격이다(서버 가격과 다르면 PRICE_CHANGED). */
public record AppearancePurchaseRequestDto(String slot, String id, Integer price) {
}
