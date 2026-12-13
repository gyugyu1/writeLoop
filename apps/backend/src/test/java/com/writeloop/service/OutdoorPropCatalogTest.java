package com.writeloop.service;

import com.writeloop.dto.VillageOutdoorDto.Product;
import com.writeloop.exception.ApiException;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class OutdoorPropCatalogTest {
    @Test
    void sellsOnlyThe34PlayerPropsAtFixedPrices() {
        assertThat(OutdoorPropCatalog.PRODUCTS).hasSize(34).allSatisfy(product -> {
            assertThat(product.maxOwned()).isEqualTo(40);
            assertThat(product.labelKo()).isNotBlank();
            assertThat(product.category()).isIn("floor", "border", "seat", "living", "accent", "nature", "landmark");
        });
        assertThat(OutdoorPropCatalog.PRODUCTS).extracting(Product::propId).doesNotHaveDuplicates();
        assertThatThrownBy(() -> OutdoorPropCatalog.require("pond-lilypads")).isInstanceOf(ApiException.class);
        assertPrice(30, "stepping-stones", "plank-walkway");
        assertPrice(40, "cobble-pad", "log-stakes", "border-stone-curb");
        assertPrice(50, "fence-wood-rail", "beach-rope-fence", "mushroom-red-cluster", "mushroom-beige-cluster");
        assertPrice(60, "daisy-flowerbed", "beach-driftwood-shells", "signpost-arrow", "log-stool");
        assertPrice(70, "wooden-duck", "mail-parcel-stack");
        assertPrice(80, "mushroom-giant-cream", "diary-journal-set", "shop-easel-sign");
        assertPrice(90, "outdoor-lantern", "pier-bollard-lantern");
        assertPrice(100, "tree-stump");
        assertPrice(110, "camp-chair");
        assertPrice(120, "apple-barrel-crates");
        assertPrice(130, "stone-birdbath");
        assertPrice(140, "stone-garden-lantern", "beach-parasol");
        assertPrice(150, "palm-coconut", "stone-curved-bench");
        assertPrice(160, "beach-lounge-chair");
        assertPrice(180, "potting-bench");
        assertPrice(200, "picnic-table-set");
        assertPrice(220, "vintage-bicycle");
        assertPrice(240, "stone-campfire");
        assertPrice(280, "rock-spring-pool");
    }

    private void assertPrice(int price, String... ids) {
        for (String id : ids) assertThat(OutdoorPropCatalog.require(id).price()).as(id).isEqualTo(price);
    }
}
