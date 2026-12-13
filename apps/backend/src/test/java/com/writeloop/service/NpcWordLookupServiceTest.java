package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.NpcMissionDto.WordLookupRequest;
import com.writeloop.dto.NpcMissionDto.WordLookupResponse;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentMatchers;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.Executors;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class NpcWordLookupServiceTest {
    private static final Instant MIDNIGHT = Instant.parse("2026-12-13T15:00:00Z");
    private static final WordLookupResponse RESULT = new WordLookupResponse("no sweat", "숙어", "문제없어",
            "I can do that, no sweat!", "그 정도는 문제없이 할 수 있어!");
    private final OpenAiNpcMissionClient client = mock(OpenAiNpcMissionClient.class);
    private final ObjectMapper json = new ObjectMapper();
    private final Clock clock = mock(Clock.class);
    private final StringRedisTemplate redis = mock(StringRedisTemplate.class);
    private final NpcWordLookupService service = new NpcWordLookupService(client, json, null, clock);

    NpcWordLookupServiceTest() {
        when(clock.instant()).thenReturn(MIDNIGHT.minusSeconds(1));
        when(client.wordLookup(anyString(), anyString(), nullable(String.class))).thenReturn(RESULT);
    }

    private static WordLookupRequest request(int i) {
        return new WordLookupRequest("sweat", "No sweat! " + i, null);
    }

    @Test
    void validatesTrimmedInputsBeforeLookingInCache() {
        String longText = "x".repeat(501);
        for (var body : new WordLookupRequest[]{null, new WordLookupRequest(null, "OK", null),
                new WordLookupRequest("   ", "OK", null), new WordLookupRequest("123!가", "OK", null),
                new WordLookupRequest("a".repeat(41), "OK", null), new WordLookupRequest("ok", null, null),
                new WordLookupRequest("ok", " ", null), new WordLookupRequest("ok", "한국어!", null),
                new WordLookupRequest("ok", longText, null), new WordLookupRequest("ok", "OK", longText)}) {
            assertThatThrownBy(() -> service.lookup(7, body)).isInstanceOfSatisfying(ResponseStatusException.class,
                    e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
        }
        verifyNoInteractions(client);
        String word = "a".repeat(40);
        String en = "a".repeat(500);
        String ko = "가".repeat(500);
        service.lookup(7, new WordLookupRequest(" " + word, en + " ", " " + ko));
        verify(client).wordLookup(word, en, ko);
    }

    @Test
    void normalizesTapsAndSharesByEnglishContextAcrossUsersForSevenDays() {
        var tap = new WordLookupRequest("  “SWEAT!” ", " No   sweat! ", " 문제없어 ");
        service.lookup(1, tap);
        assertThat(service.lookup(2, new WordLookupRequest("sweat", "No sweat!", null))).isEqualTo(RESULT);
        verify(client).wordLookup("sweat", "No sweat!", "문제없어");
        verifyNoMoreInteractions(client);
        service.lookup(1, new WordLookupRequest("sweat", "I sweat.", null));
        verify(client).wordLookup("sweat", "I sweat.", null);
        when(clock.instant()).thenReturn(MIDNIGHT.plus(Duration.ofDays(7)).minusSeconds(1));
        service.lookup(1, tap);
        verify(client, times(2)).wordLookup("sweat", "No sweat!", "문제없어");
    }

    @Test
    void evictsLeastRecentlyUsedEntryAt512() {
        for (int i = 0; i < 512; i++) service.lookup(i, request(i));
        service.lookup(0, request(0));
        service.lookup(512, request(512));
        service.lookup(0, request(0));
        service.lookup(1, request(1));
        verify(client).wordLookup("sweat", "No sweat! 0", null);
        verify(client, times(2)).wordLookup("sweat", "No sweat! 1", null);
    }

    @Test
    void failedCallsAndCacheHitsAreFreeAndKstMidnightRestartsQuota() {
        when(client.wordLookup("sweat", "No sweat! 0", null))
                .thenThrow(new IllegalStateException()).thenReturn(RESULT);
        assertThatThrownBy(() -> service.lookup(7, request(0))).isInstanceOfSatisfying(ResponseStatusException.class, e -> {
            assertThat(e.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
            assertThat(e.getReason()).isEqualTo("잠시 단어 풀이를 불러오지 못했어요. 다시 눌러 주세요.");
        });
        for (int i = 0; i < 60; i++) {
            service.lookup(7, request(i));
            service.lookup(7, request(i));
        }
        assertThat(service.lookup(7, request(0))).isEqualTo(RESULT);
        assertLimit(service, 60);
        verify(client, times(61)).wordLookup(anyString(), anyString(), isNull());
        assertThat(service.lookup(8, request(60))).isEqualTo(RESULT);
        when(clock.instant()).thenReturn(MIDNIGHT);
        assertThat(service.lookup(7, request(61))).isEqualTo(RESULT);
    }

    @Test
    void redisFailureStillEnforcesLimitUnderConcurrentMisses() throws Exception {
        var unavailable = new RedisConnectionFailureException("offline");
        when(redis.opsForValue()).thenThrow(unavailable);
        when(redis.execute(ArgumentMatchers.<RedisScript<Long>>any(), anyList(), any(Object[].class)))
                .thenThrow(unavailable);
        var fallback = new NpcWordLookupService(client, json, redis, clock);
        try (var pool = Executors.newFixedThreadPool(8)) {
            var futures = IntStream.range(0, 80).mapToObj(i -> pool.submit(() -> {
                try {
                    fallback.lookup(7, request(i));
                    return 1;
                } catch (ResponseStatusException e) {
                    assertThat(e.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
                    return 0;
                }
            })).toList();
            int accepted = 0;
            for (var future : futures) accepted += future.get();
            assertThat(accepted).isEqualTo(60);
        }
        verify(client, times(60)).wordLookup(anyString(), anyString(), isNull());
        assertThat(fallback.lookup(8, request(80))).isEqualTo(RESULT);
        assertThat(fallback.lookup(7, request(80))).isEqualTo(RESULT);
        verify(client).wordLookup("sweat", "No sweat! 80", null);
    }

    @Test
    @SuppressWarnings("unchecked")
    void writesRedisTtlAndReadsWithoutReservingOnAnotherInstance() throws Exception {
        ValueOperations<String, String> values = mock(ValueOperations.class);
        when(redis.opsForValue()).thenReturn(values);
        String key = "npc:word-lookup:v1:sweat:67e0faf14ca25a42";
        String cached = json.writeValueAsString(RESULT);
        when(values.get(key)).thenReturn(null, cached);
        var body = new WordLookupRequest("Sweat!", "No sweat!", null);
        when(redis.execute(ArgumentMatchers.<RedisScript<Long>>any(), anyList(), any(Object[].class)))
                .thenReturn(1L);
        new NpcWordLookupService(client, json, redis, clock).lookup(7, body);
        verify(values).set(key, cached, Duration.ofDays(7));
        assertThat(new NpcWordLookupService(client, json, redis, clock).lookup(8, body)).isEqualTo(RESULT);
        verify(redis).execute(ArgumentMatchers.<RedisScript<Long>>any(), anyList(), any(Object[].class));
        verify(client).wordLookup("sweat", "No sweat!", null);
    }

    @Test
    void reconcilesOfflineReservationsAndReleasesFailedRedisCall() {
        var keys = List.of("npc:word-lookup:daily:2026-12-13:7");
        String expires = Long.toString(MIDNIGHT.getEpochSecond());
        when(redis.execute(ArgumentMatchers.<RedisScript<Long>>any(), eq(keys), eq("0"), eq("60"), eq(expires)))
                .thenThrow(new RedisConnectionFailureException("offline")).thenReturn(0L);
        when(redis.execute(ArgumentMatchers.<RedisScript<Long>>any(), eq(keys), eq("1"), eq("60"), eq(expires)))
                .thenReturn(60L);
        when(client.wordLookup("sweat", "No sweat! 1", null)).thenThrow(new IllegalStateException());
        var lookup = new NpcWordLookupService(client, json, redis, clock);
        lookup.lookup(7, request(0));
        assertThatThrownBy(() -> lookup.lookup(7, request(1))).isInstanceOf(ResponseStatusException.class);
        verify(redis).execute(ArgumentMatchers.<RedisScript<Long>>any(), eq(keys));
        assertLimit(lookup, 2);
    }

    private void assertLimit(NpcWordLookupService lookup, int i) {
        assertThatThrownBy(() -> lookup.lookup(7, request(i))).isInstanceOfSatisfying(ResponseStatusException.class, e -> {
            assertThat(e.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
            assertThat(e.getReason()).isEqualTo("오늘 단어 풀이는 여기까지예요. 내일 다시 물어보세요!");
        });
    }
}
