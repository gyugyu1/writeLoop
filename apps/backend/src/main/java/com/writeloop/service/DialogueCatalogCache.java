package com.writeloop.service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.function.Function;

/** A catalog snapshot is valid for five minutes, at most until the next Seoul midnight. */
final class DialogueCatalogCache<T> {
    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    private static final Duration TTL = Duration.ofMinutes(5);
    private final Clock clock;
    private LocalDate date;
    private Instant expiresAt;
    private T value;

    DialogueCatalogCache(Clock clock) {
        this.clock = clock;
    }

    synchronized T get(Function<LocalDate, T> load) {
        var now = clock.instant();
        var today = LocalDate.ofInstant(now, SEOUL);
        if (!today.equals(date) || !now.isBefore(expiresAt)) {
            value = load.apply(today);
            date = today;
            expiresAt = now.plus(TTL);
        }
        return value;
    }
}
