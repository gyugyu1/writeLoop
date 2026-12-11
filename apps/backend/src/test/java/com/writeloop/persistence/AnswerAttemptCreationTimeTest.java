package com.writeloop.persistence;

import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.temporal.ChronoUnit;

import static org.assertj.core.api.Assertions.assertThat;

class AnswerAttemptCreationTimeTest {
    @Test
    void storesTheActualSecondWithoutMySqlRoundingItIntoTheFuture() {
        Instant before = Instant.now().truncatedTo(ChronoUnit.SECONDS);
        var attempt = new AnswerAttemptEntity();
        attempt.onCreate();
        assertThat(attempt.getCreatedAt().getNano()).isZero();
        assertThat(attempt.getCreatedAt()).isBetween(before, Instant.now());
    }
}
