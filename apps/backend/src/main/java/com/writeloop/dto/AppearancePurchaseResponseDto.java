package com.writeloop.dto;

/** 특별 외모 구매 결과: 산 모양과 가격, 남은 룹, 산 뒤의 외모(고른 모양은 바뀌지 않는다). */
public record AppearancePurchaseResponseDto(String slot, String id, int price, int balance, AppearanceDto appearance) {
}
