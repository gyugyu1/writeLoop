package com.writeloop.weather;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

@Component
class WeatherCache {
    static final Duration TTL = Duration.ofHours(2);
    private static final List<String> KEYS = List.of("weather:seoul:current", "weather:seoul:last-rain-ended-at");
    // 다른 인스턴스가 먼저 갱신했다면 그 관측과 강수 종료 시각을 함께 보존한다.
    private static final DefaultRedisScript<Long> SAVE = new DefaultRedisScript<>("""
            if (redis.call('GET', KEYS[1]) or '') ~= ARGV[1] then return 0 end
            redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[4])
            if ARGV[3] == '' then redis.call('DEL', KEYS[2])
            else redis.call('SET', KEYS[2], ARGV[3], 'EX', ARGV[4]) end
            return 1
            """, Long.class);

    record Snapshot(WeatherReading reading, Instant fetchedAt, Instant rainEndedAt) {
        boolean usableAt(Instant now) {
            return now.isBefore(fetchedAt.plus(TTL));
        }
    }

    record Entry(String version, Snapshot snapshot) {}

    private final StringRedisTemplate redis;
    private final ObjectMapper json;

    WeatherCache(StringRedisTemplate redis, ObjectMapper json) {
        this.redis = redis;
        this.json = json;
    }

    Entry load() {
        String raw = redis.opsForValue().get(KEYS.getFirst());
        if (raw == null) return new Entry("", null);
        try {
            Snapshot snapshot = json.readValue(raw, Snapshot.class);
            if (snapshot != null && snapshot.fetchedAt() != null && snapshot.reading() != null
                    && snapshot.reading().condition() != null && snapshot.reading().observedAt() != null) {
                return new Entry(raw, snapshot);
            }
        } catch (JsonProcessingException ignored) {
            // 손상된 값도 버전 비교 후 새 실황으로 교체할 수 있게 한다.
        }
        return new Entry(raw, null);
    }

    boolean save(Entry previous, Snapshot next) throws JsonProcessingException {
        String ended = next.rainEndedAt() == null ? "" : next.rainEndedAt().toString();
        return Long.valueOf(1).equals(redis.execute(SAVE, KEYS, previous.version(),
                json.writeValueAsString(next), ended, Long.toString(TTL.toSeconds())));
    }
}
