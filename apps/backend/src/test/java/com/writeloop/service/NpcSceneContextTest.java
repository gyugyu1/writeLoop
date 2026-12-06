package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.LobbyLayoutDto;
import com.writeloop.persistence.WardrobeOutfitEntity;
import com.writeloop.persistence.WardrobeOutfitRepository;
import com.writeloop.weather.SeoulWeatherService;
import com.writeloop.weather.WeatherCondition;
import com.writeloop.weather.WeatherResponse;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.support.StaticListableBeanFactory;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class NpcSceneContextTest {
    private final SeoulWeatherService weather = mock(SeoulWeatherService.class);
    private final WardrobeOutfitRepository outfits = mock(WardrobeOutfitRepository.class);
    private final LobbyLayoutService layouts = mock(LobbyLayoutService.class);

    private NpcSceneContext context(String instant) {
        var clock = Clock.fixed(Instant.parse(instant), ZoneOffset.UTC);
        var beans = new StaticListableBeanFactory(Map.of("clock", clock));
        return new NpcSceneContext(weather, outfits, layouts, beans.getBeanProvider(Clock.class));
    }

    private NpcSceneContext.Scene load(NpcSceneContext context) {
        return context.load(1L, context.resolve(com.writeloop.dto.NpcMissionDto.VisitQuery.EMPTY));
    }

    @ParameterizedTest
    @CsvSource({"2026-12-04T19:59:59Z,밤", "2026-12-04T20:00:00Z,아침", "2026-12-05T03:00:00Z,낮",
            "2026-12-05T08:00:00Z,저녁", "2026-12-05T12:00:00Z,밤"})
    void seoulTimeIsPresentEvenWithoutOtherSceneData(String instant, String expected) {
        var json = new ObjectMapper();
        var scene = json.valueToTree(load(context(instant)));
        assertThat(scene).isEqualTo(json.createObjectNode().put("timeOfDay", expected));
    }

    @Test
    void mapsOnlyKnownWearablesAndFourDistinctPlacedFurnitureNames() {
        var outfit = new WardrobeOutfitEntity(1L);
        outfit.wear("capBlue", "retired", "shortsRed", null, null, null, "books", Instant.EPOCH);
        when(outfits.findById(1L)).thenReturn(Optional.of(outfit));
        var items = Stream.of("retired", "capBlue", "books", "books", "smallPlant", "lamp", "frame", "plant")
                .map(id -> new LobbyLayoutDto.Item(id, id, null, null)).toList();
        when(layouts.getLayout(1L)).thenReturn(new LobbyLayoutDto(2, items, List.of()));
        when(weather.current()).thenReturn(new WeatherResponse(WeatherCondition.PARTLY_CLOUDY, "Seoul", 12.5,
                70, 0, 2, true, null, null, false, "KMA"));

        var scene = load(context("2026-12-05T06:00:00Z"));
        assertThat(scene.wornItemNames()).containsExactly("파랑 야구모자", "빨강 반바지");
        assertThat(scene.furnitureNames()).containsExactly("책", "작은 화분", "스탠드", "액자");
        assertThat(scene.weather()).isEqualTo(new NpcSceneContext.Weather(WeatherCondition.PARTLY_CLOUDY, 12.5, true));
    }

    @Test
    void skipsBuiltInFixturesAheadOfPurchasedFurniture() {
        var items = Stream.of("window", "desk", "board", "bookcase", "books", "frame", "smallPlant", "plant")
                .map(id -> new LobbyLayoutDto.Item(id, id, null, null)).toList();
        when(layouts.getLayout(1L)).thenReturn(new LobbyLayoutDto(2, items, List.of()));

        var scene = load(context("2026-12-05T06:00:00Z"));
        assertThat(scene.furnitureNames()).containsExactly("책", "액자", "작은 화분", "화분");
        assertThat(scene.furnitureNames()).doesNotContain("창문", "일기 책상", "오늘의 질문 게시판", "책장");
    }

    @Test
    void keepsFurnitureShopItemsWithoutPriceAndStillSkipsBuiltInFixtures() {
        var items = Stream.of("window", "desk", "board", "bookcase", "walnutBed", "rainbootPlanter", "catPostDesk",
                        "stargazerBed", "cloudDesk")
                .map(id -> new LobbyLayoutDto.Item(id, id, null, null)).toList();
        when(layouts.getLayout(1L)).thenReturn(new LobbyLayoutDto(2, items, List.of()));

        var scene = load(context("2026-12-05T06:00:00Z"));
        assertThat(scene.furnitureNames()).containsExactly("호두 침대", "장화 화분", "고양이 편지 책상", "별지기 침대");
        assertThat(scene.furnitureNames()).doesNotContain("창문", "일기 책상", "오늘의 질문 게시판", "책장");
    }

    @Test
    void roomWithOnlyBuiltInFixturesHasNoFurnitureNames() {
        var items = Stream.of("window", "desk", "board", "bookcase")
                .map(id -> new LobbyLayoutDto.Item(id, id, null, null)).toList();
        when(layouts.getLayout(1L)).thenReturn(new LobbyLayoutDto(2, items, List.of()));

        assertThat(load(context("2026-12-05T06:00:00Z")).furnitureNames()).isEmpty();
    }

    @Test
    void unavailableWeatherAndUnreadableLayoutKeepTheOutfit() {
        var outfit = new WardrobeOutfitEntity(1L);
        outfit.wear("capGreen", null, null, null, null, null, null, Instant.EPOCH);
        when(outfits.findById(1L)).thenReturn(Optional.of(outfit));
        when(layouts.getLayout(1L)).thenThrow(new IllegalStateException());
        when(weather.current()).thenReturn(new WeatherResponse(WeatherCondition.CLEAR, "Seoul", 0,
                0, 0, 0, false, null, null, true, "FALLBACK")).thenThrow(new IllegalStateException());
        var context = context("2026-12-05T06:00:00Z");
        var expected = new NpcSceneContext.Scene("낮", null, List.of("초록 야구모자"), List.of());
        assertThat(load(context)).isEqualTo(expected);
        assertThat(load(context)).isEqualTo(expected);
    }
}
