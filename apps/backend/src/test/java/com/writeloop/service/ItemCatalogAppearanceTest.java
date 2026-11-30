package com.writeloop.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** 아이템 목록의 외모(kind appearance): 부위마다 처음 값, 기본·특별 규칙, 홈쇼핑 가격표와 떨어져 있는지. */
class ItemCatalogAppearanceTest {

    @Test
    void defaultsAreTheCurrentPlayerLookForEverySlot() {
        Map<String, String> expected = new LinkedHashMap<>();
        expected.put("hair", "look-hair-buzz-cut");
        expected.put("eyes", "look-eyes-basic");
        expected.put("nose", "look-nose-none");
        expected.put("mouth", "look-mouth-basic");
        expected.put("skin", "look-skin-basic");
        expected.put("hairColor", "look-hair-color-basic");
        assertThat(ItemCatalog.DEFAULT.appearanceDefaults()).containsExactlyEntriesOf(expected);
    }

    @Test
    void basicIsFreeSpecialHasPriceAndSkinIsAlwaysBasic() {
        assertThat(ItemCatalog.DEFAULT.appearanceItems()).isNotEmpty();
        for (ItemCatalog.Item item : ItemCatalog.DEFAULT.appearanceItems()) {
            assertThat(ItemCatalog.APPEARANCE_SLOTS).contains(item.slot());
            if (item.isBasicAppearance()) {
                assertThat(item.price()).as(item.id()).isEqualTo(0);
            } else {
                assertThat(item.tier()).as(item.id()).isEqualTo("special");
                assertThat(item.slot()).as(item.id()).isNotEqualTo("skin");
                assertThat(item.isDefault()).as(item.id()).isNotEqualTo(Boolean.TRUE);
            }
        }
        ItemCatalog.Item spiky = ItemCatalog.DEFAULT.find("look-hair-spiky");
        assertThat(spiky.isAppearance()).isTrue();
        assertThat(spiky.isBasicAppearance()).isFalse();
        assertThat(spiky.price()).isEqualTo(100);
    }

    @Test
    void appearanceIsNotSoldOnHomeShoppingOrWornAsClothes() {
        assertThat(ItemCatalog.DEFAULT.products()).noneMatch(ItemCatalog.Item::isAppearance);
        assertThat(HomeShoppingService.PRODUCTS).noneMatch(product -> product.type().startsWith("look-"));
        assertThat(ItemCatalog.DEFAULT.wearableSlots().keySet()).noneMatch(id -> id.startsWith("look-"));
        assertThat(ItemCatalog.DEFAULT.furnitureKinds().keySet()).noneMatch(id -> id.startsWith("look-"));
    }

    @Test
    void tierAndDefaultAreOnlyOnAppearance() {
        for (ItemCatalog.Item item : ItemCatalog.DEFAULT.items()) {
            if (!item.isAppearance()) {
                assertThat(item.tier()).as(item.id()).isNull();
                assertThat(item.isDefault()).as(item.id()).isNull();
            }
        }
    }
}
