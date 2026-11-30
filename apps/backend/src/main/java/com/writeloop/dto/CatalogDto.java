package com.writeloop.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.databind.JsonNode;
import com.writeloop.service.ItemCatalog;

import java.util.List;

/**
 * GET /api/catalog: 아이템 목록(가구·옷·외모)과 그 판(version, 목록 파일이나 모델·아이콘 파일 내용이 바뀌면 바뀐다).
 * 값이 없는 칸은 null이다. price는 정가(오늘의 방송 할인은 홈쇼핑 API가 준다).
 * part·tier·isDefault는 외모(kind appearance)에만 있고 다른 아이템에는 칸이 없다(옛 앱·가구·옷의 응답 모양은 그대로다).
 * 외모의 part는 앱의 부품·색 id(부위 안에서만 하나, 외모 API가 주고받는 값), tier는 basic(무료 기본, price null)·special(룹으로 사는 모양),
 * isDefault는 그 부위의 처음 값이면 true, 아니면 false다.
 * draw는 가구의 그리기 정보(옷은 null), assets는 내려받을 모델·아이콘·명패 그림 파일(파일이 없는 아이템은 null, 아이콘·명패 그림은 없으면 null)이다.
 */
public record CatalogDto(String version, List<Item> items) {

    public record Item(
            String id,
            String kind,
            String name,
            String shopName,
            String description,
            String category,
            String slot,
            Integer price,
            ItemCatalog.Assets assets,
            JsonNode draw,
            @JsonInclude(JsonInclude.Include.NON_NULL) String part,
            @JsonInclude(JsonInclude.Include.NON_NULL) String tier,
            @JsonInclude(JsonInclude.Include.NON_NULL) @JsonProperty("isDefault") Boolean isDefault
    ) {
    }
}
