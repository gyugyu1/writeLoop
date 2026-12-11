package com.writeloop.service;

import java.util.HashSet;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class NpcGiftCatalogTest {
    @Test
    void eachResidentHasDistinctKeepsakeAndThreeShortBilingualReactionsToCatalogItems() {
        var keys = new HashSet<String>();
        for (var npc : NpcMissionCatalog.values()) {
            var catalog = NpcGiftCatalog.valueOf(npc.name());
            assertThat(catalog.favorites).isNotEmpty().doesNotContainAnyElementsOf(catalog.likes);
            assertThat(catalog.likes).isNotEmpty();
            for (var type : catalog.favorites) assertReaction(catalog, type, 3);
            for (var type : catalog.likes) assertReaction(catalog, type, 2);
            assertReaction(catalog, "tshirtWhite", 1);
            if (npc.isShop()) {
                assertThat(catalog.reaction("tshirtWhite").ko()).contains("요");
                continue;
            }
            var keepsake = NpcKeepsakeCatalog.valueOf(npc.name());
            assertThat(keepsake.npcId).isEqualTo(npc.id);
            assertThat(keys.add(keepsake.key)).isTrue();
            assertThat(keepsake.nameKo).isNotBlank();
            assertThat(keepsake.nameEn).isNotBlank();
            assertThat(keepsake.descriptionKo).isNotBlank();
        }
    }

    private void assertReaction(NpcGiftCatalog catalog, String type, int points) {
        assertThat(ItemCatalog.DEFAULT.find(type)).isNotNull();
        var reaction = catalog.reaction(type);
        assertThat(reaction.tier().points).isEqualTo(points);
        assertThat(reaction.en()).isNotBlank().hasSizeLessThanOrEqualTo(60);
        assertThat(reaction.ko()).isNotBlank();
    }

    @Test
    void shopNeighborsReactToEverydayGiftsInTheirOwnWords() {
        var liked = new HashSet<String>();
        var normal = new HashSet<String>();
        for (var npc : NpcMissionCatalog.values()) {
            if (!npc.isShop()) continue;
            var catalog = NpcGiftCatalog.valueOf(npc.name());
            assertThat(liked.add(catalog.reaction(catalog.likes.iterator().next()).en())).as("%s", npc).isTrue();
            assertThat(normal.add(catalog.reaction("tshirtWhite").en())).as("%s", npc).isTrue();
            assertThat(catalog.reaction(catalog.likes.iterator().next()).ko()).matches(".*요[.!]$");
        }
    }
}
