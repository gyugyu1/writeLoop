package com.writeloop.service;

import io.sentry.Sentry;
import io.sentry.SentryLevel;
import lombok.extern.slf4j.Slf4j;

import java.util.Arrays;
import java.util.function.LongSupplier;

import static com.writeloop.config.SentryConfig.CIRCUIT_PREFIX;

@Slf4j
final class OpenAiCircuitBreaker {
    enum State { CLOSED, OPEN, HALF_OPEN }
    enum Outcome { SUCCESS, FAILURE, IGNORED }

    private final OpenAiResilienceProperties config;
    private final LongSupplier nanos;
    // One packed pair of unsigned 16-bit counts per second (240 bytes for a minute).
    private final int[] buckets;
    private long lastSecond = Long.MIN_VALUE;
    private int successes, failures, streak;
    private long reopenAt;
    private int generation = 1, active, passed;
    private State state = State.CLOSED;

    OpenAiCircuitBreaker(OpenAiResilienceProperties config, LongSupplier nanos) {
        this.config = config;
        this.nanos = nanos;
        buckets = new int[config.windowSeconds()];
    }

    synchronized boolean available() {
        refresh();
        return state == State.CLOSED || state == State.HALF_OPEN && active + passed < config.halfOpenProbes();
    }

    // A negative ticket is a probe. Generation guards late completions across transitions.
    synchronized int acquire() {
        if (!available()) throw new OpenAiCircuitOpenException();
        if (state == State.CLOSED) return generation;
        active++;
        return -generation;
    }

    void finish(int ticket, Outcome outcome) {
        String warning;
        synchronized (this) {
            warning = recordOutcome(ticket, outcome);
        }
        // 알림 지연이나 실패가 다른 요청의 서킷 판정을 막지 않도록 잠금 밖에서 보낸다.
        if (warning != null) notifyOpen(warning);
    }

    private String recordOutcome(int ticket, Outcome outcome) {
        if (Math.abs(ticket) != generation) return null;
        if (ticket < 0) {
            active--;
            if (outcome == Outcome.FAILURE) return open("probe_failed", passed + 1, 1, 1);
            if (outcome == Outcome.SUCCESS && ++passed == config.halfOpenProbes()) {
                state = State.CLOSED;
                generation++;
                clearWindow();
                log.info("OpenAI circuit HALF_OPEN -> CLOSED probesPassed={}", passed);
            }
            return null;
        }
        if (outcome == Outcome.IGNORED) return null;
        long second = Math.floorDiv(nanos.getAsLong(), 1_000_000_000L);
        advance(second);
        int slot = Math.floorMod(second, buckets.length);
        if (outcome == Outcome.FAILURE) {
            streak++;
            if ((buckets[slot] & 0xffff) < 0xffff) {
                buckets[slot]++;
                failures++;
            }
        } else {
            streak = 0;
            if ((buckets[slot] >>> 16) < 0xffff) {
                buckets[slot] += 1 << 16;
                successes++;
            }
        }
        int calls = failures + successes;
        if (streak >= config.consecutiveFailures()) return open("consecutive_failures", calls, failures, streak);
        if (calls >= config.minimumCalls() && failures * 100L >= (long) calls * config.failurePercent()) {
            return open("failure_rate", calls, failures, streak);
        }
        return null;
    }

    private void advance(long second) {
        if (lastSecond == Long.MIN_VALUE || second - lastSecond >= buckets.length) clearWindow();
        else for (long tick = lastSecond + 1; tick <= second; tick++) {
            int slot = Math.floorMod(tick, buckets.length);
            successes -= buckets[slot] >>> 16;
            failures -= buckets[slot] & 0xffff;
            buckets[slot] = 0;
        }
        lastSecond = second;
    }

    private void clearWindow() {
        Arrays.fill(buckets, 0);
        successes = failures = streak = 0;
        lastSecond = Long.MIN_VALUE;
    }

    private String open(String reason, int calls, int failed, int consecutive) {
        State previous = state;
        generation++;
        state = State.OPEN;
        reopenAt = nanos.getAsLong() + config.openSeconds() * 1_000_000_000L;
        String warning = CIRCUIT_PREFIX + previous + " -> OPEN reason=" + reason
                + " calls=" + calls + " failurePercent=" + (failed * 100L / calls)
                + " consecutiveFailures=" + consecutive + " openSeconds=" + config.openSeconds();
        log.warn(warning);
        return warning;
    }

    private static void notifyOpen(String warning) {
        try {
            if (Sentry.isEnabled()) Sentry.captureMessage(warning, SentryLevel.WARNING);
        } catch (RuntimeException ignored) {
            log.warn("OpenAI circuit warning delivery failed");
        }
    }

    private void refresh() {
        if (state == State.OPEN && nanos.getAsLong() - reopenAt >= 0) {
            state = State.HALF_OPEN;
            active = passed = 0;
            log.info("OpenAI circuit OPEN -> HALF_OPEN probes={}", config.halfOpenProbes());
        }
    }
}
