package com.writeloop.service;

import com.writeloop.persistence.ReviewMemory;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;

import static java.lang.Math.*;

final class Fsrs5 {
    static final int HARD = 2, GOOD = 3;
    private static final double[] W = {
            0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604,
            0.0046, 1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605,
            2.2698, 0.2315, 2.9898, 0.51655, 0.6621
    };

    static ReviewMemory initialize(Instant created, int count, Instant practiced) {
        var initial = new ReviewMemory(null, null, null, created, 0);
        return count > 0 && practiced != null ? review(initial, HARD, practiced) : initial;
    }

    static double recall(ReviewMemory memory, Instant now) {
        double days = max(0, Duration.between(memory.lastReviewedAt(), now).toMillis() / 86400000.0);
        return pow(1 + 19 * days / (81 * memory.stabilityDays()), -0.5);
    }

    private static double initialDifficulty(int grade) {
        return clamp(W[4] - exp(W[5] * (grade - 1)) + 1, 1, 10);
    }

    static ReviewMemory review(ReviewMemory before, int grade, Instant at) {
        double stability = W[grade - 1];
        double difficulty = initialDifficulty(grade);
        int lapses = before.lapses();
        if (before.lastReviewedAt() != null) {
            double s = before.stabilityDays(), d = before.difficulty(), r = recall(before, at);
            double adjusted = d - W[6] * (grade - 3) * (10 - d) / 9;
            difficulty = clamp(W[7] * initialDifficulty(4) + (1 - W[7]) * adjusted, 1, 10);
            if (grade == 1) {
                stability = min(s, W[11] * pow(d, -W[12]) * (pow(s + 1, W[13]) - 1) * exp(W[14] * (1 - r)));
                lapses++;
            } else {
                double multiplier = grade == HARD ? W[15] : grade == 4 ? W[16] : 1;
                stability = s * (1 + exp(W[8]) * (11 - d) * pow(s, -W[9]) * expm1(W[10] * (1 - r)) * multiplier);
            }
        }
        stability = clamp(stability, 0.01, 36500);
        // 목표 유지율 0.90에서는 I(0.90, S) = S
        return new ReviewMemory(stability, difficulty, at, at.plus(max(1, round(stability)), ChronoUnit.DAYS), lapses);
    }
}
