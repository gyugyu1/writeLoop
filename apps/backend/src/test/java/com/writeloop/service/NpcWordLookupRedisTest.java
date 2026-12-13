package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.NpcMissionDto.WordLookupRequest;
import com.writeloop.dto.NpcMissionDto.WordLookupResponse;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

class NpcWordLookupRedisTest extends IntegrationTestSupport {
    @Autowired private StringRedisTemplate redis;
    @Autowired private ObjectMapper json;

    @Test
    void redisSharesTheLastSlotAndCachedAnswerAcrossInstances() {
        var seoul = ZoneId.of("Asia/Seoul");
        // 실행 중 자정이 지나도 테스트 키가 사라지지 않도록 다음 날을 사용한다.
        var day = LocalDate.now(seoul).plusDays(1);
        var clock = Clock.fixed(day.atStartOfDay(seoul).toInstant(), seoul);
        long userId = UUID.randomUUID().getMostSignificantBits();
        String key = "npc:word-lookup:daily:" + day + ":" + userId;
        redis.opsForValue().set(key, "59", Duration.ofMinutes(1));
        String sentence = "No sweat! " + UUID.randomUUID();
        var body = new WordLookupRequest("sweat", sentence, null);
        var result = new WordLookupResponse("no sweat", "숙어", "문제없어", "No sweat!", "문제없어!");
        var client = mock(OpenAiNpcMissionClient.class);
        when(client.wordLookup("sweat", sentence, null)).thenThrow(new IllegalStateException()).thenReturn(result);
        var first = new NpcWordLookupService(client, json, redis, clock);
        var second = new NpcWordLookupService(client, json, redis, clock);

        assertThatThrownBy(() -> first.lookup(userId, body)).isInstanceOfSatisfying(ResponseStatusException.class,
                e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE));
        assertThat(redis.opsForValue().get(key)).isEqualTo("59");
        assertThat(second.lookup(userId, body)).isEqualTo(result);
        assertThat(redis.opsForValue().get(key)).isEqualTo("60");
        assertThat(redis.getExpire(key)).isBetween(86390L, 172800L);
        assertThat(first.lookup(userId, body)).isEqualTo(result);
        assertThatThrownBy(() -> first.lookup(userId, new WordLookupRequest("no", sentence, null)))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS));
        assertThat(redis.opsForValue().get(key)).isEqualTo("60");
        verify(client, times(2)).wordLookup("sweat", sentence, null);
        verifyNoMoreInteractions(client);
    }
}
