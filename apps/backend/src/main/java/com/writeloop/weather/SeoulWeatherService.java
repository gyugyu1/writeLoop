package com.writeloop.weather;

import com.writeloop.weather.WeatherCache.Snapshot;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;

@Service
public class SeoulWeatherService {
    private static final Logger log = LoggerFactory.getLogger(SeoulWeatherService.class);
    private static final Duration STALE_AFTER = Duration.ofMinutes(15);
    private static final Duration RAIN_WINDOW = Duration.ofHours(1);
    private final KmaWeatherClient client;
    private final WeatherCache cache;
    private final Clock clock;
    private record Published(Snapshot snapshot, boolean failed) {}
    private volatile Published published = new Published(null, false);

    SeoulWeatherService(KmaWeatherClient client, WeatherCache cache, ObjectProvider<Clock> clocks) {
        this.client = client;
        this.cache = cache;
        this.clock = clocks.getIfAvailable(Clock::systemUTC);
    }

    @Scheduled(fixedDelayString = "PT10M", initialDelayString = "PT0S")
    void refresh() {
        if (!client.configured()) return;
        Snapshot previous = published.snapshot();
        WeatherCache.Entry stored = null;
        try {
            stored = cache.load();
            previous = latest(previous, stored.snapshot());
        } catch (RuntimeException ignored) {
            log.warn("서울 날씨 Redis 캐시를 읽을 수 없습니다.");
        }
        published = new Published(previous, published.failed());
        Snapshot next;
        try {
            WeatherReading reading = client.fetch(clock.instant());
            Instant fetched = clock.instant();
            Instant ended = null;
            if (previous != null && previous.usableAt(fetched) && !reading.condition().isRain()) {
                ended = previous.reading().condition().isRain() ? reading.observedAt() : previous.rainEndedAt();
                if (ended != null && fetched.isAfter(ended.plus(RAIN_WINDOW))) ended = null;
            }
            next = new Snapshot(reading, fetched, ended);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            published = new Published(previous, true);
            return;
        } catch (IOException | RuntimeException failure) {
            // 요청 URI와 기상청 오류 본문·예외 메시지에는 서비스 키가 들어갈 수 있어 고정 사유 코드와 예외 종류만 남긴다.
            String reason = failure instanceof KmaWeatherException kma ? kma.reason() : "UNCLASSIFIED";
            log.warn("서울 날씨 기상청 갱신에 실패했습니다. reason={} type={}", reason, failure.getClass().getSimpleName());
            published = new Published(previous, true);
            return;
        }
        if (stored != null) {
            try {
                if (!cache.save(stored, next)) {
                    Snapshot winner = cache.load().snapshot();
                    if (winner != null) next = winner;
                }
            } catch (IOException | RuntimeException ignored) {
                log.warn("서울 날씨 Redis 캐시를 저장할 수 없습니다.");
            }
        }
        published = new Published(next, false);
    }

    private static Snapshot latest(Snapshot local, Snapshot remote) {
        if (local == null) return remote;
        return remote != null && remote.fetchedAt().isAfter(local.fetchedAt()) ? remote : local;
    }

    public WeatherResponse current() {
        Instant now = clock.instant();
        Published state = published;
        Snapshot snapshot = state.snapshot();
        if (snapshot == null || !snapshot.usableAt(now)) {
            OffsetDateTime time = seoulTime(now);
            return new WeatherResponse(WeatherCondition.CLEAR, "Seoul", 0, 0, 0, 0,
                    false, time, time, true, "FALLBACK");
        }
        WeatherReading reading = snapshot.reading();
        Instant ended = snapshot.rainEndedAt();
        boolean recent = reading.condition().isDry() && ended != null && !now.isBefore(ended)
                && !now.isAfter(ended.plus(RAIN_WINDOW));
        boolean stale = state.failed() || !now.isBefore(snapshot.fetchedAt().plus(STALE_AFTER));
        return new WeatherResponse(reading.condition(), "Seoul", reading.temperatureC(), reading.humidityPercent(),
                reading.precipitationMm(), reading.windSpeedMs(), recent, seoulTime(reading.observedAt()),
                seoulTime(snapshot.fetchedAt()), stale, "KMA");
    }

    private static OffsetDateTime seoulTime(Instant instant) {
        return instant.atZone(KmaWeatherClient.SEOUL).toOffsetDateTime();
    }
}
