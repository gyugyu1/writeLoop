package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.VillageOutdoorDto.Product;
import com.writeloop.exception.ApiException;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.List;
import java.util.Objects;
import org.springframework.http.HttpStatus;

final class OutdoorPropCatalog {
    static final List<Product> PRODUCTS = load();

    private OutdoorPropCatalog() {}

    static Product require(String propId) {
        return PRODUCTS.stream().filter(product -> product.propId().equals(propId)).findFirst()
                .orElseThrow(() -> new ApiException(HttpStatus.BAD_REQUEST, "UNKNOWN_OUTDOOR_PROP",
                        "상점에 없는 야외 소품이에요."));
    }

    private static List<Product> load() {
        try (var in = OutdoorPropCatalog.class.getResourceAsStream("/catalog/outdoor-prop-catalog.json")) {
            return List.of(new ObjectMapper().readValue(Objects.requireNonNull(in, "야외 소품 카탈로그"), Product[].class));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
