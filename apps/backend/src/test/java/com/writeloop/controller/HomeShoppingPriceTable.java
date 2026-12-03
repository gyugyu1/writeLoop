package com.writeloop.controller;

import java.util.List;

/** 홈쇼핑 계약 테스트에서 공통으로 쓰는 방송 순서와 정가. */
final class HomeShoppingPriceTable {
    record Product(String type, int price) {}

    private static final List<Product> PRODUCTS = List.of(
            new Product("books", 40),
            new Product("smallPlant", 50),
            new Product("lamp", 60),
            new Product("capOrange", 60),
            new Product("capBlue", 60),
            new Product("capGreen", 60),
            new Product("frame", 70),
            new Product("shortsNavy", 70),
            new Product("shortsBrown", 70),
            new Product("shortsRed", 70),
            new Product("wear-hat-breakwater-bucket", 70),
            new Product("wear-hat-bramble-beret", 70),
            new Product("wear-hat-field-cap", 70),
            new Product("plant", 80),
            new Product("tshirtOrange", 80),
            new Product("tshirtWhite", 80),
            new Product("tshirtYellow", 80),
            new Product("wear-bottom-sage-cargo", 80),
            new Product("wear-bottom-jetty-denim", 80),
            new Product("wear-hat-peddler-straw", 80),
            new Product("wear-face-honey-panto", 80),
            new Product("shoesBrown", 90),
            new Product("shoesRed", 90),
            new Product("shoesWhite", 90),
            new Product("mufflerRed", 90),
            new Product("nightstand", 100),
            new Product("sunglassesBlack", 100),
            new Product("wear-top-tide-sailor", 100),
            new Product("wear-bottom-field-trousers", 100),
            new Product("floorLamp", 110),
            new Product("necklaceGold", 110),
            new Product("wear-top-kiln-jacket", 110),
            new Product("wear-shoe-combat-boot", 110),
            new Product("wear-top-quilted-liner", 110),
            new Product("backpackRed", 120),
            new Product("wear-top-field-blouse", 120),
            new Product("rug", 150),
            new Product("wardrobe", 180),
            new Product("bed", 300));

    static final List<String> TYPES = PRODUCTS.stream().map(Product::type).toList();
    static final List<Integer> PRICES = PRODUCTS.stream().map(Product::price).toList();
    static final List<Integer> SALE_PRICES = PRICES.stream().map(price -> price * 8 / 10).toList();
    static final List<Product> DISPLAY_WEARABLES = PRODUCTS.stream()
            .filter(product -> product.type().startsWith("wear-")).toList();
}
