package com.writeloop.service;

import com.fasterxml.jackson.annotation.JsonInclude;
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
    private final ObjectProvider<Clock> clocks;

    @JsonInclude(JsonInclude.Include.NON_EMPTY)
    // 이웃 집·상점(HOME)은 플레이어 방이 아니므로 플레이어 방 가구는 넣지 않는다(공간 착각 방지).
    record Scene(String timeOfDay, Weather weather, List<String> wornItemNames) {}
    record Weather(WeatherCondition condition, double temperatureC, boolean recentRainEnded) {}

    NpcVisitContext resolve(VisitQuery query) {
        int hour = clocks.getIfAvailable(Clock::systemUTC).instant().atZone(SEOUL).getHour();
        return NpcVisitContext.resolve(query.weather(), query.timeOfDay(), query.location(), query.activity(), hour);
    }

    Scene load(long userId, NpcVisitContext visit) {
        return new Scene(visit.timeOfDay().ko, visit.weather() == null ? currentWeather() : null, wornItemNames(userId));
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
}
