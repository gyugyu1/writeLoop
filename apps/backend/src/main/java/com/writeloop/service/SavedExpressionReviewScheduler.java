package com.writeloop.service;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;

public final class SavedExpressionReviewScheduler {
    private SavedExpressionReviewScheduler() {}

    private static final double[] W = {
            0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046,
            1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315,
            2.9898, 0.51655, 0.6621
    };

    public enum Rating { AGAIN, HARD, GOOD, EASY }
    public record Memory(Double stability, Double difficulty, Instant lastReviewedAt, Instant nextReviewAt, int lapses) {}

    static double recall(Instant now, Instant lastReview, double stability) {
        var elapsed = Duration.between(lastReview, now);
        double days = Math.max(0, (elapsed.getSeconds() + elapsed.getNano() / 1e9) / 86_400.0);
        return Math.pow(1 + 19 * days / (81 * stability), -0.5);
    }

    static double interval(double retention, double stability) {
        return 81 * stability * (Math.pow(retention, -2) - 1) / 19;
    }

    static double initialDifficulty(Rating rating) {
        return Math.clamp(W[4] - Math.exp(W[5] * rating.ordinal()) + 1, 1, 10);
    }

    static Memory review(Memory before, Rating rating, Instant at) {
        int grade = rating.ordinal() + 1;
        double stability = W[grade - 1];
        double difficulty = initialDifficulty(rating);
        int lapses = before.lapses();
        if (before.lastReviewedAt() != null) {
            double s = before.stability();
            double d = before.difficulty();
            double r = recall(at, before.lastReviewedAt(), s);
            double adjusted = d - W[6] * (grade - 3) * (10 - d) / 9;
            difficulty = Math.clamp(W[7] * initialDifficulty(Rating.EASY) + (1 - W[7]) * adjusted, 1, 10);
            if (rating == Rating.AGAIN) {
                stability = Math.min(s, W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1)
                        * Math.exp(W[14] * (1 - r)));
                lapses++;
            } else {
                double modifier = rating == Rating.HARD ? W[15] : rating == Rating.EASY ? W[16] : 1;
                stability = s * (1 + Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9])
                        * Math.expm1(W[10] * (1 - r)) * modifier);
            }
        }
        stability = Math.clamp(stability, 0.01, 36500);
        long days = Math.clamp(Math.round(interval(0.9, stability)), 1, 36500);
        return new Memory(stability, difficulty, at, at.plus(days, ChronoUnit.DAYS), lapses);
    }
}
