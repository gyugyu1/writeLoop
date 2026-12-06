package com.writeloop.service;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import static org.assertj.core.api.Assertions.assertThat;

class FurnitureBuffCategoryTest {
    @ParameterizedTest
    @CsvSource({
            "grandmasFloorBedding,BED,10", "bed,BED,15", "walnutBed,BED,20", "stargazerBed,BED,20",
            "desk,DESK,5", "catPostDesk,DESK,15", "cloudDesk,DESK,15",
            "lamp,LIGHT,5", "floorLamp,LIGHT,10",
            "smallPlant,PLANT,3", "rainbootPlanter,PLANT,5", "plant,PLANT,8"
    })
    void awardsTheConfiguredBonusForEachRoomItem(String type, FurnitureBuffCategory category, int amount) {
        assertThat(FurnitureBuffCategory.forType(type)).isEqualTo(category);
        assertThat(category.bonus(type)).isEqualTo(amount);
        assertThat(ItemCatalog.DEFAULT.furnitureKinds()).containsKey(type);
    }
}
