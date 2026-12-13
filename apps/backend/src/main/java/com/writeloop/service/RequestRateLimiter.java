package com.writeloop.service;

import io.sentry.Sentry;
import io.sentry.SentryLevel;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;

@Service
public class RequestRateLimiter {

    private static final Logger LOGGER = LoggerFactory.getLogger(RequestRateLimiter.class);
    private static final DefaultRedisScript<List> REDIS_FIXED_WINDOW_SCRIPT = new DefaultRedisScript<>();
    private static final ZoneId KST = ZoneId.of("Asia/Seoul");
    private static final Duration DAILY_TTL = Duration.ofHours(48);
    private static final long SUBJECT_BLOCKED = -1;
    private static final long GLOBAL_BLOCKED = -2;

    // 두 한도를 모두 통과한 요청만 집계한다. 차단 시 -1(개인) 또는 -2(전체), 통과 시 전체 사용량을 반환한다.
    private static final DefaultRedisScript<Long> REDIS_DAILY_SCRIPT = new DefaultRedisScript<>("""
            for i = 1, 2 do
                local limit = tonumber(ARGV[i])
                if limit > 0 and tonumber(redis.call('GET', KEYS[i]) or '0') >= limit then
                    return -i
                end
            end
            local total = 0
            for i = 1, 2 do
                if tonumber(ARGV[i]) > 0 then
                    local count = redis.call('INCR', KEYS[i])
                    if count == 1 then redis.call('EXPIRE', KEYS[i], ARGV[3]) end
                    if i == 2 then total = count end
                end
            end
            return total
            """, Long.class);

    static {
        REDIS_FIXED_WINDOW_SCRIPT.setScriptText(
                "local current = redis.call('INCR', KEYS[1]) "
                        + "if current == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end "
                        + "local ttl = redis.call('TTL', KEYS[1]) "
                        + "return {current, ttl}"
        );
        REDIS_FIXED_WINDOW_SCRIPT.setResultType(List.class);
    }

    private final Map<String, FixedWindowBucket> buckets = new ConcurrentHashMap<>();
    private final Map<String, DailyBucket> dailyBuckets = new HashMap<>();
    private final Clock clock;
    private final Duration staleBucketTtl;
    private final StringRedisTemplate redisTemplate;
    private final AtomicBoolean redisFallbackLogged = new AtomicBoolean(false);

    @Autowired
    public RequestRateLimiter(
            ObjectProvider<StringRedisTemplate> redisTemplateProvider,
            @Value("${app.security.rate-limit.stale-bucket-seconds:7200}") long staleBucketSeconds
    ) {
        this(
                redisTemplateProvider.getIfAvailable(),
                Clock.systemUTC(),
                Duration.ofSeconds(Math.max(staleBucketSeconds, 60))
        );
    }

    public RequestRateLimiter(Clock clock, Duration staleBucketTtl) {
        this(null, clock, staleBucketTtl);
    }

    RequestRateLimiter(StringRedisTemplate redisTemplate, Clock clock, Duration staleBucketTtl) {
        this.redisTemplate = redisTemplate;
        this.clock = clock;
        this.staleBucketTtl = staleBucketTtl == null || staleBucketTtl.isNegative() || staleBucketTtl.isZero()
                ? Duration.ofHours(2)
                : staleBucketTtl;
    }

    public RateLimitDecision tryConsume(
            String policyId,
            String subjectKey,
            int maxRequests,
            Duration window
    ) {
        Instant now = clock.instant();
        Duration safeWindow = (window == null || window.isNegative() || window.isZero())
                ? Duration.ofMinutes(1)
                : window;
        int safeMaxRequests = Math.max(1, maxRequests);

        if (redisTemplate != null) {
            try {
                RateLimitDecision redisDecision = tryConsumeWithRedis(
                        policyId,
                        subjectKey,
                        safeMaxRequests,
                        safeWindow,
                        now
                );
                redisFallbackLogged.set(false);
                return redisDecision;
            } catch (Exception exception) {
                logRedisFallback(exception);
            }
        }

        return tryConsumeInMemory(policyId, subjectKey, safeMaxRequests, safeWindow, now);
    }

    public Optional<DailyRejection> tryConsumeDailyLlm(String subjectKey, int subjectLimit, int globalLimit) {
        if (subjectLimit <= 0 && globalLimit <= 0) {
            return Optional.empty();
        }
        Instant now = clock.instant();
        var date = now.atZone(KST).toLocalDate();
        String prefix = "rate-limit:{llm:" + date + "}:";
        long result = consumeDaily(prefix + subjectKey, prefix + "global", subjectLimit, globalLimit, now);
        if (result == SUBJECT_BLOCKED || result == GLOBAL_BLOCKED) {
            boolean global = result == GLOBAL_BLOCKED;
            Instant reset = date.plusDays(1).atStartOfDay(KST).toInstant();
            var decision = new RateLimitDecision(false, global ? globalLimit : subjectLimit, 0,
                    reset, reset.getEpochSecond() - now.getEpochSecond());
            return Optional.of(new DailyRejection(decision, global));
        }
        if (globalLimit > 0 && (result == globalLimit || result == globalLimit - globalLimit / 10)) {
            String warning = "LLM 일일 전체 사용량 %d/%d (KST %s)".formatted(result, globalLimit, date);
            LOGGER.warn(warning);
            if (Sentry.isEnabled()) {
                Sentry.captureMessage(warning, SentryLevel.WARNING);
            }
        }
        return Optional.empty();
    }

    private long consumeDaily(String subject, String global, int subjectLimit, int globalLimit, Instant now) {
        if (redisTemplate != null) {
            try {
                Long result = redisTemplate.execute(REDIS_DAILY_SCRIPT, List.of(subject, global),
                        Integer.toString(subjectLimit), Integer.toString(globalLimit), Long.toString(DAILY_TTL.toSeconds()));
                if (result == null) {
                    throw new IllegalStateException("Redis daily rate-limit script returned an empty response");
                }
                redisFallbackLogged.set(false);
                return result;
            } catch (Exception exception) {
                logRedisFallback(exception);
            }
        }

        synchronized (dailyBuckets) {
            DailyBucket empty = new DailyBucket(0, now.plus(DAILY_TTL));
            DailyBucket personal = dailyBuckets.getOrDefault(subject, empty);
            DailyBucket total = dailyBuckets.getOrDefault(global, empty);
            if (subjectLimit > 0 && personal.count() >= subjectLimit) {
                return SUBJECT_BLOCKED;
            }
            if (globalLimit > 0 && total.count() >= globalLimit) {
                return GLOBAL_BLOCKED;
            }
            if (subjectLimit > 0) {
                dailyBuckets.put(subject, personal.increment());
            }
            if (globalLimit > 0) {
                dailyBuckets.put(global, total.increment());
                return total.count() + 1;
            }
            return 0;
        }
    }

    private void logRedisFallback(Exception exception) {
        if (redisFallbackLogged.compareAndSet(false, true)) {
            LOGGER.warn("Redis-backed request rate limiting is unavailable. Falling back to in-memory buckets.", exception);
        }
    }

    @Scheduled(fixedDelayString = "${app.security.rate-limit.cleanup-interval-ms:600000}")
    void evictStaleBuckets() {
        Instant now = clock.instant();
        synchronized (dailyBuckets) {
            dailyBuckets.values().removeIf(bucket -> !bucket.expiresAt().isAfter(now));
        }
        Instant cutoff = now.minus(staleBucketTtl);
        buckets.entrySet().removeIf(entry -> {
            FixedWindowBucket bucket = entry.getValue();
            return bucket == null
                    || bucket.lastSeenAt().isBefore(cutoff)
                    || bucket.windowEndsAt().isBefore(cutoff);
        });
    }

    private RateLimitDecision tryConsumeWithRedis(
            String policyId,
            String subjectKey,
            int safeMaxRequests,
            Duration safeWindow,
            Instant now
    ) {
        long windowSeconds = Math.max(1, safeWindow.getSeconds());
        long nowEpochSeconds = now.getEpochSecond();
        long windowStartEpochSeconds = (nowEpochSeconds / windowSeconds) * windowSeconds;
        long windowEndEpochSeconds = windowStartEpochSeconds + windowSeconds;
        long ttlSeconds = Math.max(1, windowEndEpochSeconds - nowEpochSeconds + 1);
        String redisKey = buildRedisKey(policyId, subjectKey, windowStartEpochSeconds);

        List<?> scriptResult = redisTemplate.execute(
                REDIS_FIXED_WINDOW_SCRIPT,
                Collections.singletonList(redisKey),
                Long.toString(ttlSeconds)
        );
        if (scriptResult == null || scriptResult.size() < 2) {
            throw new IllegalStateException("Redis rate-limit script returned an empty response");
        }

        long currentCount = asLong(scriptResult.get(0), 1L);
        long redisTtlSeconds = Math.max(1, asLong(scriptResult.get(1), ttlSeconds));
        Instant resetAt = Instant.ofEpochSecond(windowEndEpochSeconds);
        boolean allowed = currentCount <= safeMaxRequests;
        return new RateLimitDecision(
                allowed,
                safeMaxRequests,
                Math.max(0, safeMaxRequests - (int) Math.min(currentCount, safeMaxRequests)),
                resetAt,
                allowed ? 0 : redisTtlSeconds
        );
    }

    private RateLimitDecision tryConsumeInMemory(
            String policyId,
            String subjectKey,
            int safeMaxRequests,
            Duration safeWindow,
            Instant now
    ) {
        String bucketKey = normalize(policyId) + ":" + normalize(subjectKey);
        DecisionHolder holder = new DecisionHolder();

        buckets.compute(bucketKey, (key, existing) -> {
            FixedWindowBucket activeBucket = existing;
            if (activeBucket == null || !activeBucket.windowEndsAt().isAfter(now)) {
                activeBucket = new FixedWindowBucket(0, now.plus(safeWindow), now);
            }

            int nextCount = activeBucket.count() + 1;
            FixedWindowBucket updatedBucket = new FixedWindowBucket(
                    nextCount,
                    activeBucket.windowEndsAt(),
                    now
            );
            long retryAfterSeconds = Math.max(
                    1,
                    Duration.between(now, activeBucket.windowEndsAt()).toSeconds()
            );
            holder.decision = new RateLimitDecision(
                    nextCount <= safeMaxRequests,
                    safeMaxRequests,
                    Math.max(0, safeMaxRequests - Math.min(nextCount, safeMaxRequests)),
                    activeBucket.windowEndsAt(),
                    nextCount <= safeMaxRequests ? 0 : retryAfterSeconds
            );
            return updatedBucket;
        });

        return holder.decision;
    }

    private String buildRedisKey(String policyId, String subjectKey, long windowStartEpochSeconds) {
        return "rate-limit:%s:%s:%d".formatted(
                normalize(policyId),
                normalize(subjectKey),
                windowStartEpochSeconds
        );
    }

    private long asLong(Object value, long defaultValue) {
        if (value instanceof Number number) {
            return number.longValue();
        }
        if (value instanceof String stringValue) {
            try {
                return Long.parseLong(stringValue);
            } catch (NumberFormatException ignored) {
                return defaultValue;
            }
        }
        return defaultValue;
    }

    private String normalize(String value) {
        return value == null || value.isBlank() ? "anonymous" : value.trim();
    }

    private static final class DecisionHolder {
        private RateLimitDecision decision;
    }

    private record FixedWindowBucket(
            int count,
            Instant windowEndsAt,
            Instant lastSeenAt
    ) {
    }

    private record DailyBucket(int count, Instant expiresAt) {
        DailyBucket increment() {
            return new DailyBucket(count + 1, expiresAt);
        }
    }

    public record DailyRejection(RateLimitDecision decision, boolean global) {
    }

    public record RateLimitDecision(
            boolean allowed,
            int limit,
            int remaining,
            Instant resetAt,
            long retryAfterSeconds
    ) {
    }
}
