package com.writeloop.service;

import com.writeloop.persistence.ExpressionReviewState;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;

record ReviewPlan(List<Long> candidates, List<Long> chips) {
    static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    static final ReviewPlan EMPTY = new ReviewPlan(List.of(), List.of());

    boolean includes(Long id) {
        return id != null && candidates.contains(id);
    }

    Integer rank(Long id) {
        if (id == null) return null;
        int i = chips.indexOf(id);
        return i < 0 ? null : i + 1;
    }

    static ReviewPlan select(Collection<ExpressionReviewState> states, Instant now, boolean assigned) {
        LocalDate today = now.atZone(SEOUL).toLocalDate();
        List<ExpressionReviewState> first = new ArrayList<>(), golden = new ArrayList<>(), overdue = new ArrayList<>();
        for (var state : states) {
            var memory = state.getMemory();
            if (memory.lastReviewedAt() == null) {
                first.add(state);
            } else {
                double r = Fsrs5.recall(memory, now);
                if (r < 0.80) overdue.add(state);
                else if (r <= 0.93) golden.add(state);
            }
        }
        // 이미 배정된 슬롯은 원래 순서를 유지한다.
        if (!assigned) {
            var rotation = Comparator.comparing(ExpressionReviewState::getLastAssignedDate,
                            Comparator.nullsFirst(Comparator.naturalOrder()))
                    .thenComparing(s -> s.getMemory().nextReviewAt())
                    .thenComparing(ExpressionReviewState::getExpressionId);
            first.sort(rotation);
            overdue.sort(rotation);
            golden.sort(Comparator.<ExpressionReviewState>comparingDouble(s -> Math.abs(Fsrs5.recall(s.getMemory(), now) - 0.90))
                    .thenComparing(s -> s.getMemory().nextReviewAt())
                    .thenComparing(ExpressionReviewState::getExpressionId));
        }
        List<Long> ids = new ArrayList<>(), chips = new ArrayList<>();
        if (assigned) {
            // 배정 이후 기억률 경계를 지나도 오늘의 후보 자체는 바꾸지 않는다.
            append(ids, states, 4);
        } else {
            append(ids, first, 1);
            append(ids, golden, 2);
            append(ids, overdue, 1);
            append(ids, first, 4);
            append(ids, golden, 4);
        }

        append(chips, first, 1);
        boolean rotate = today.toEpochDay() % 3 == 0;
        if (chips.isEmpty()) append(chips, golden, 1);
        if (rotate || chips.isEmpty()) append(chips, overdue, 1);
        append(chips, golden, 1);
        append(chips, first, 1);
        return new ReviewPlan(ids, chips.stream().limit(2).toList());
    }

    private static void append(List<Long> ids, Collection<ExpressionReviewState> group, int limit) {
        group.stream().map(ExpressionReviewState::getExpressionId).filter(id -> !ids.contains(id))
                .limit(Math.min(limit, 4 - ids.size())).forEach(ids::add);
    }
}
