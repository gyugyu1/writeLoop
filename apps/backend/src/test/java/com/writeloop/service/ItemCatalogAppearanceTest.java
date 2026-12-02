package com.writeloop.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** 아이템 목록의 외모(kind appearance): Codex 부품·색 목록, 부위마다 처음 값, 부위별 특별 가격, 홈쇼핑 가격표와 떨어져 있는지. */
class ItemCatalogAppearanceTest {

    @Test
    void defaultsAreTheCurrentPlayerLookForEverySlot() {
        Map<String, String> expected = new LinkedHashMap<>();
        expected.put("hair", "buzz-cut");
        expected.put("eyes", "button");
        expected.put("nose", "triangle");
        expected.put("skin", "peach");
        expected.put("hairColor", "ink");
        assertThat(ItemCatalog.DEFAULT.appearanceDefaults()).containsExactlyEntriesOf(expected);
    }

    @Test
    void partsAndTiersFollowTheCodexPartsList() {
        assertThat(parts("hair", "basic")).containsExactly("buzz-cut", "side-part", "soft-fringe", "spiky-crop", "bob", "long-straight", "ponytail", "twin-tails");
        assertThat(parts("hair", "special")).containsExactly("quiff", "curl-cloud", "wolf-cut", "double-buns", "wave-long", "twin-braids");
        assertThat(parts("eyes", "basic")).containsExactly("button", "sharp", "relaxed", "happy-arc", "round-lash", "sweet-lash", "cat-lash", "droopy-lash");
        assertThat(parts("eyes", "special")).containsExactly("starry", "sleepy", "sparkle-boy", "wink-charm");
        assertThat(parts("nose", "basic")).containsExactly("triangle", "round", "small-button", "square");
        assertThat(parts("nose", "special")).isEmpty();
        assertThat(parts("mouth", "basic")).isEmpty();
        assertThat(parts("mouth", "special")).isEmpty();
        assertThat(parts("skin", "basic")).containsExactly("porcelain", "peach", "wheat", "sand", "amber", "umber", "chestnut", "ebony");
        assertThat(parts("skin", "special")).isEmpty();
        assertThat(parts("hairColor", "basic")).containsExactly("ink", "espresso", "chestnut", "copper", "honey", "silver", "lavender", "mint");
        assertThat(parts("hairColor", "special")).isEmpty();
    }

    @Test
    void specialPricesBySlotAndBasicHasNoPrice() {
        Map<String, Integer> prices = Map.of("hair", 120, "eyes", 80);
        int specials = 0;
        for (ItemCatalog.Item item : ItemCatalog.DEFAULT.appearanceItems()) {
            assertThat(item.id()).as(item.id()).isEqualTo("look-" + ("hairColor".equals(item.slot()) ? "hair-color" : item.slot()) + "-" + item.part());
            if (item.isBasicAppearance()) {
                assertThat(item.price()).as(item.id()).isNull();
            } else {
                specials++;
                assertThat(item.price()).as(item.id()).isEqualTo(prices.get(item.slot()));
                assertThat(item.isDefault()).as(item.id()).isNotEqualTo(Boolean.TRUE);
            }
        }
        assertThat(specials).isEqualTo(10);
    }

    @Test
    void sameIdInDifferentSlotsIsFoundBySlot() {
        assertThat(ItemCatalog.DEFAULT.findAppearance("skin", "chestnut").id()).isEqualTo("look-skin-chestnut");
        assertThat(ItemCatalog.DEFAULT.findAppearance("hairColor", "chestnut").id()).isEqualTo("look-hair-color-chestnut");
        assertThat(ItemCatalog.DEFAULT.findAppearance("eyes", "button").id()).isEqualTo("look-eyes-button");
        assertThat(ItemCatalog.DEFAULT.findAppearance("nose", "button")).isNull();
        assertThat(ItemCatalog.DEFAULT.findAppearance("hair", "button")).isNull();
        assertThat(ItemCatalog.DEFAULT.findAppearance("skin", "#EFBA99")).isNull();
        assertThat(ItemCatalog.DEFAULT.findAppearance("skin", "peach").draw().path("color").asText()).isEqualTo("#EFBA99");
    }

    private static List<String> parts(String slot, String tier) {
        return ItemCatalog.DEFAULT.appearanceItems().stream()
                .filter(item -> slot.equals(item.slot()) && tier.equals(item.tier()))
                .map(ItemCatalog.Item::part)
                .toList();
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
                assertThat(item.part()).as(item.id()).isNull();
                assertThat(item.tier()).as(item.id()).isNull();
                assertThat(item.isDefault()).as(item.id()).isNull();
            }
        }
    }
}
