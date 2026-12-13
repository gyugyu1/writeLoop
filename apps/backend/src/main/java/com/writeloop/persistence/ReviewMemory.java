package com.writeloop.persistence;

import jakarta.persistence.Embeddable;
import java.time.Instant;

@Embeddable
public record ReviewMemory(Double stabilityDays, Double difficulty, Instant lastReviewedAt,
                           Instant nextReviewAt, int lapses) {}
