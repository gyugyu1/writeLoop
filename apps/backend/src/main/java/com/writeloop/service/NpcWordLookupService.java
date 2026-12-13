package com.writeloop.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.NpcMissionDto.WordLookupRequest;
import com.writeloop.dto.NpcMissionDto.WordLookupResponse;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.http.HttpStatus;
import org.springframework.lang.Nullable;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

@Service
public class NpcWordLookupService {
    private static final Pattern ENGLISH = Pattern.compile("[A-Za-z]");
    private static final Duration TTL = Duration.ofDays(7);
    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    private static final int DAILY_LIMIT = 60;
    private static final int CACHE_LIMIT = 512;
    private static final String UNAVAILABLE = "잠시 단어 풀이를 불러오지 못했어요. 다시 눌러 주세요.";
    private final OpenAiNpcMissionClient client;
    private final ObjectMapper json;
    private final StringRedisTemplate redis;
    private final Clock clock;
    private final Map<UserDay, Usage> usage = new ConcurrentHashMap<>();
    private final LinkedHashMap<String, Cached> cache = new LinkedHashMap<>(64, 0.75f, true);

    private record Cached(WordLookupResponse response, Instant expiresAt) {}
    private record UserDay(long userId, LocalDate date) {
        String key() {
            return "npc:word-lookup:daily:" + date + ":" + userId;
        }
    }

    public NpcWordLookupService(OpenAiNpcMissionClient client, ObjectMapper json,
                                @Nullable StringRedisTemplate redis, @Nullable Clock clock) {
        this.client = client;
        this.json = json;
        this.redis = redis;
        this.clock = clock == null ? Clock.systemUTC() : clock;
    }

    public WordLookupResponse lookup(long userId, WordLookupRequest body) {
        if (body == null) throw badRequest();
        String word = english(body.word(), 40).replaceAll("^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$", "")
                .replace('’', '\'').toLowerCase(Locale.ROOT);
        String sentence = english(body.sentenceEn(), 500).replaceAll("\\s+", " ");
        String translation = body.sentenceKo() == null ? null : body.sentenceKo().strip();
        if (translation != null && translation.length() > 500) throw badRequest();

        String key = "npc:word-lookup:v1:" + word + ":" + digest(sentence);
        WordLookupResponse hit = cached(key);
        if (hit != null) return hit;

        var day = new UserDay(userId, LocalDate.ofInstant(clock.instant(), SEOUL));
        Usage counter = usage.computeIfAbsent(day, ignored -> new Usage());
        Runnable rollback = counter.reserve(day);
        WordLookupResponse result;
        try {
            result = client.wordLookup(word, sentence, translation);
            if (result == null) throw new IllegalStateException("Empty word lookup");
        } catch (RuntimeException failure) {
            rollback.run();
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, UNAVAILABLE, failure);
        }
        save(key, result);
        return result;
    }

    private static String english(String raw, int max) {
        String value = raw == null ? "" : raw.strip();
        if (value.length() > max || !ENGLISH.matcher(value).find()) throw badRequest();
        return value;
    }

    private static ResponseStatusException badRequest() {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, "단어와 문장을 확인해 주세요.");
    }

    private static String digest(String sentence) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(sentence.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash, 0, 8);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private WordLookupResponse cached(String key) {
        if (redis != null) {
            try {
                String value = redis.opsForValue().get(key);
                if (value != null) return OpenAiNpcMissionClient.parseWordLookup(json.readTree(value));
            } catch (JsonProcessingException | RuntimeException ignored) {
                // 연결 실패 또는 잘못된 캐시 값은 로컬 캐시에서 다시 찾는다.
            }
        }
        synchronized (cache) {
            Cached entry = cache.get(key);
            if (entry == null) return null;
            if (clock.instant().isBefore(entry.expiresAt())) return entry.response();
            cache.remove(key);
            return null;
        }
    }

    private void save(String key, WordLookupResponse result) {
        synchronized (cache) {
            cache.put(key, new Cached(result, clock.instant().plus(TTL)));
            if (cache.size() > CACHE_LIMIT) cache.pollFirstEntry();
        }
        if (redis != null) {
            try {
                redis.opsForValue().set(key, json.writeValueAsString(result), TTL);
            } catch (JsonProcessingException | RuntimeException ignored) {
                // 성공한 풀이는 로컬에 남겨 둔다.
            }
        }
    }

    @Scheduled(cron = "0 5 0 * * *", zone = "Asia/Seoul")
    void clearPastUsage() {
        LocalDate today = LocalDate.ofInstant(clock.instant(), SEOUL);
        usage.keySet().removeIf(day -> day.date().isBefore(today));
    }

    // 장애 중 로컬 예약 반영, 상한 검사, 신규 예약, KST 자정 만료를 한 번에 수행한다.
    private static final DefaultRedisScript<Long> RESERVE = new DefaultRedisScript<>("""
            local used = tonumber(redis.call('GET', KEYS[1]) or '0')
            if tonumber(ARGV[1]) > 0 then
                used = redis.call('INCRBY', KEYS[1], ARGV[1])
            end
            if used < tonumber(ARGV[2]) then
                used = redis.call('INCR', KEYS[1])
            else
                used = 0
            end
            redis.call('EXPIREAT', KEYS[1], ARGV[3])
            return used
            """, Long.class);
    private static final DefaultRedisScript<Long> RELEASE = new DefaultRedisScript<>("""
            if tonumber(redis.call('GET', KEYS[1]) or '0') > 0 then
                return redis.call('DECR', KEYS[1])
            end
            return 0
            """, Long.class);

    // 같은 사용자·날짜의 카운터 변경만 직렬화한다. LLM 호출 중에는 잠그지 않는다.
    private final class Usage {
        private int used;
        private int pending;
        private int syncVersion;

        synchronized Runnable reserve(UserDay day) {
            Long count = reserveRedis(day);
            if (count != null) {
                syncVersion++;
                pending = 0;
                used = count == 0 ? DAILY_LIMIT : count.intValue();
                if (count > 0) return () -> release(day, -1);
            } else if (used < DAILY_LIMIT) {
                used++;
                pending++;
                int version = syncVersion;
                return () -> release(day, version);
            }
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                    "오늘 단어 풀이는 여기까지예요. 내일 다시 물어보세요!");
        }

        private Long reserveRedis(UserDay day) {
            if (redis == null) return null;
            long midnight = day.date().plusDays(1).atStartOfDay(SEOUL).toEpochSecond();
            try {
                return redis.execute(RESERVE, List.of(day.key()), Integer.toString(pending),
                        Integer.toString(DAILY_LIMIT), Long.toString(midnight));
            } catch (RuntimeException ignored) {
                return null;
            }
        }

        private synchronized void release(UserDay day, int version) {
            used--;
            // 로컬 예약 후 다른 요청이 Redis에 합산했다면 그쪽에서 복구한다.
            if (version == syncVersion) {
                pending--;
                return;
            }
            try {
                redis.execute(RELEASE, List.of(day.key()));
            } catch (RuntimeException ignored) {
                // 만료된 키를 되살리거나 중복 차감하지 않는다.
            }
        }
    }
}
