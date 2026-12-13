package com.writeloop.dto;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.List;
import java.util.Map;

public record VillageOutdoorDto(
        int balance,
        List<Product> catalog,
        Map<String, Integer> ownedCounts,
        Map<String, Integer> pocketCounts,
        List<Placed> placed,
        int maxPlaced
) {
    public record Product(String propId, String labelKo, String category, int price, int maxOwned) {}

    public record Purchase(String propId, int quantity) {
        // 생략만 1개로 처리한다. Jackson의 소수 잘림과 문자열 자동 변환을 막는다.
        @JsonCreator(mode = JsonCreator.Mode.DELEGATING)
        static Purchase fromJson(JsonNode input) {
            JsonNode quantity = input.path("quantity");
            int count = quantity.isMissingNode() ? 1
                    : quantity.isIntegralNumber() && quantity.canConvertToInt() ? quantity.intValue() : 0;
            return new Purchase(input.path("propId").textValue(), count);
        }
    }

    public record Layout(List<Placed> placed) {}

    public record Placed(String id, String propId, double x, double z, double rotationY) {
        @JsonCreator(mode = JsonCreator.Mode.DELEGATING)
        static Placed fromJson(JsonNode input) {
            return new Placed(input.path("id").textValue(), input.path("propId").textValue(),
                    number(input.path("x")), number(input.path("z")), number(input.path("rotationY")));
        }

        private static double number(JsonNode node) {
            return node.isNumber() ? node.doubleValue() : Double.NaN;
        }
    }
}
