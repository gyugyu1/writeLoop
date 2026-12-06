package com.writeloop.service;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.writeloop.dto.LobbyLayoutDto;
import com.writeloop.dto.NpcMissionDto.VisitQuery;
import com.writeloop.persistence.WardrobeOutfitRepository;
import com.writeloop.weather.SeoulWeatherService;
import com.writeloop.weather.WeatherCondition;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.ZoneId;
import java.util.List;
import java.util.Objects;
import java.util.stream.Stream;

@Slf4j
@Service
@RequiredArgsConstructor
class NpcSceneContext {
    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    private final SeoulWeatherService weather;
    private final WardrobeOutfitRepository outfits;
    private final LobbyLayoutService layouts;
    private final ObjectProvider<Clock> clocks;

    @JsonInclude(JsonInclude.Include.NON_EMPTY)
    record Scene(String timeOfDay, Weather weather, List<String> wornItemNames, List<String> furnitureNames) {}
    record Weather(WeatherCondition condition, double temperatureC, boolean recentRainEnded) {}

    NpcVisitContext resolve(VisitQuery query) {
        int hour = clocks.getIfAvailable(Clock::systemUTC).instant().atZone(SEOUL).getHour();
        return NpcVisitContext.resolve(query.weather(), query.timeOfDay(), query.location(), query.activity(), hour);
    }

    Scene load(long userId, NpcVisitContext visit) {
        return new Scene(visit.timeOfDay().ko, visit.weather() == null ? currentWeather() : null, wornItemNames(userId),
                visit.location() == NpcVisitContext.Location.HOME ? furnitureNames(userId) : List.of());
    }

    private Weather currentWeather() {
        try {
            var reading = weather.current();
            if (reading == null || reading.condition() == null || "FALLBACK".equals(reading.source())) return null;
            return new Weather(reading.condition(), reading.temperatureC(), reading.recentRainEnded());
        } catch (RuntimeException failure) {
            log.warn("NPC scene weather unavailable ({})", failure.getClass().getSimpleName());
            return null;
        }
    }

    private List<String> wornItemNames(long userId) {
        try {
            return outfits.findById(userId).stream()
                    .flatMap(o -> Stream.of(o.getHatItem(), o.getTopItem(), o.getBottomItem(), o.getShoesItem(),
                            o.getFaceItem(), o.getBackItem(), o.getAccessoryItem()))
                    .map(ItemCatalog.DEFAULT::find).filter(Objects::nonNull).filter(ItemCatalog.Item::isWearable)
                    .map(ItemCatalog.Item::name).distinct().toList();
        } catch (DataAccessException failure) {
            log.warn("NPC scene outfit unavailable ({})", failure.getClass().getSimpleName());
            return List.of();
        }
    }

    private static boolean isPurchasableKind(ItemCatalog.Item item) {
        ItemCatalog.Furniture kind = ItemCatalog.furnitureOf(item);
        return item.draw().path("removable").asBoolean(false) && !kind.place() && !kind.fixed();
    }

    private List<String> furnitureNames(long userId) {
        try {
            var layout = layouts.getLayout(userId);
            if (layout == null || layout.items() == null) return List.of();
            return layout.items().stream().filter(Objects::nonNull).map(LobbyLayoutDto.Item::type)
                    .map(ItemCatalog.DEFAULT::find).filter(Objects::nonNull).filter(ItemCatalog.Item::isFurniture)
                    // 앱이 처음부터 두는 붙박이(창문·일기 책상·게시판·책장)는 대화 소재로 쓰지 않는다.
                    // 가구점 가구는 가격이 없어도(price null) 보관함에 넣고 뺄 수 있는 가구라 포함한다(FurnitureShopService와 같은 기준)
                    .filter(NpcSceneContext::isPurchasableKind)
                    .map(ItemCatalog.Item::name).distinct().limit(4).toList();
        } catch (DataAccessException | IllegalStateException failure) {
            log.warn("NPC scene furniture unavailable ({})", failure.getClass().getSimpleName());
            return List.of();
        }
    }
}
