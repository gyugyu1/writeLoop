package com.writeloop.weather;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.serializer.StringRedisSerializer;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class WeatherCacheTest extends IntegrationTestSupport {
    @Autowired RedisConnectionFactory connection;
    @Autowired ObjectMapper json;

    @Test
    void snapshotsAndRainEndArePublishedAndExpireTogether() throws Exception {
        var redis = new StringRedisTemplate(connection);
        String prefix = "test:" + UUID.randomUUID() + ":";
        redis.setKeySerializer(new StringRedisSerializer() {
            @Override
            public byte[] serialize(String key) {
                return super.serialize(prefix + key);
            }
        });
        var cache = new WeatherCache(redis, json);
        String current = "weather:seoul:current";
        String rainEnd = "weather:seoul:last-rain-ended-at";
        Instant time = Instant.parse("2026-12-03T15:00:00Z");
        var dry = new WeatherCache.Snapshot(
                new WeatherReading(WeatherCondition.CLEAR, 14.2, 58, 0, 2.3, time), time, time);
        var rain = new WeatherCache.Snapshot(
                new WeatherReading(WeatherCondition.RAIN, 13, 80, 1.5, 3, time), time, null);
        try {
            var empty = cache.load();
            assertThat(cache.save(empty, dry)).isTrue();
            assertThat(cache.save(empty, rain)).isFalse();
            var stored = cache.load();
            assertThat(stored.snapshot()).isEqualTo(dry);
            assertThat(redis.opsForValue().get(rainEnd)).isEqualTo(time.toString());
            assertThat(redis.getExpire(current)).isBetween(7190L, 7200L);
            assertThat(redis.getExpire(rainEnd)).isBetween(7190L, 7200L);
            assertThat(cache.save(stored, rain)).isTrue();
            assertThat(cache.load().snapshot()).isEqualTo(rain);
            assertThat(redis.hasKey(rainEnd)).isFalse();
        } finally {
            redis.delete(List.of(current, rainEnd));
        }
    }
}
