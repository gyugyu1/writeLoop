package com.writeloop.service;

import com.writeloop.dto.SavedExpressionDto.Review;
import com.writeloop.persistence.*;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
class SavedExpressionReviewPlan {
    private final SavedExpressionRepository expressions;
    private final SavedExpressionReviewRepository states;
    private final SavedExpressionReviewStore store;
    private final JdbcTemplate jdbc;
    private final LoopPointService clock;

    enum Group { FIRST, GOLDEN, OVERDUE }
    record Candidate(SavedExpressionEntity expression, Group group) {}
    private record Slot(Long id, Group group) {}
    private record Option(long id, Group group, LocalDate assigned, Instant due, Instant created, double recall) {}
    record Plan(LocalDate date, List<Candidate> candidates) {
        List<Long> practice() {
            List<Long> first = ids(Group.FIRST);
            List<Long> golden = ids(Group.GOLDEN);
            List<Long> overdue = ids(Group.OVERDUE);
            var order = new LinkedHashSet<Long>();
            if (!first.isEmpty()) order.add(first.getFirst());
            else if (!golden.isEmpty()) order.add(golden.getFirst());
            if (date.toEpochDay() % 3 == 0) order.addAll(overdue);
            order.addAll(golden);
            order.addAll(first);
            return order.stream().limit(2).toList();
        }

        Long pet() {
            for (Group group : List.of(Group.FIRST, Group.GOLDEN)) {
                var ids = ids(group);
                if (!ids.isEmpty()) return ids.getFirst();
            }
            return null;
        }

        private List<Long> ids(Group group) {
            return candidates.stream().filter(candidate -> candidate.group() == group)
                    .map(candidate -> candidate.expression().getId()).toList();
        }
    }

    Review saved(SavedExpressionEntity expression) {
        var state = store.initializeExpression(expression);
        return new Review(state.getNextReviewAt(), null, null, false);
    }

    @Transactional
    Map<Long, Review> list(long userId) {
        var plan = plan(userId, true);
        var ranks = plan.practice();
        var pet = plan.pet();
        var result = new HashMap<Long, Review>();
        for (var state : states.findAllForUser(userId)) {
            Long id = state.getExpressionId();
            int index = ranks.indexOf(id);
            result.put(id, new Review(state.getNextReviewAt(), plan.date(), index < 0 ? null : index + 1, id.equals(pet)));
        }
        return result;
    }

    @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public Plan today(long userId) {
        return plan(userId, false);
    }

    private Plan plan(long userId, boolean fullList) {
        Instant now = clock.currentInstant();
        LocalDate date = LoopPointService.seoulDate(now);
        var slots = readSlots(userId, date, false);
        if (slots.isEmpty()) {
            // Serialize only creation. A deleted expression leaves a numbered tombstone.
            jdbc.queryForObject("select id from users where id = ? for update", Long.class, userId);
            slots = readSlots(userId, date, true);
            if (slots.isEmpty() || fullList) store.initializeUser(userId);
            if (slots.isEmpty()) slots = allocate(userId, date, now);
        } else if (fullList) {
            store.initializeUser(userId);
        }
        var ids = slots.stream().map(Slot::id).filter(Objects::nonNull).toList();
        if (ids.isEmpty()) return new Plan(date, List.of());
        var rows = expressions.findAllById(ids).stream().collect(Collectors.toMap(SavedExpressionEntity::getId, Function.identity()));
        var current = states.findAllById(ids).stream().collect(Collectors.toMap(SavedExpressionReviewState::getExpressionId, Function.identity()));
        var active = new ArrayList<Candidate>();
        for (Slot slot : slots) {
            var row = rows.get(slot.id());
            var state = current.get(slot.id());
            if (row != null && state != null && !onDate(state.getLastReviewedAt(), date)
                    && !onDate(row.getLastPracticedAt(), date)) active.add(new Candidate(row, slot.group()));
        }
        return new Plan(date, active);
    }

    private List<Slot> readSlots(long userId, LocalDate date, boolean lock) {
        return jdbc.query("""
                select expression_id, candidate_group from saved_expression_review_slots
                where user_id = ? and plan_date = ? order by slot_no
                """ + (lock ? " for update" : ""), (rs, n) -> new Slot(rs.getObject(1, Long.class),
                Group.valueOf(rs.getString(2))), userId, date);
    }

    private List<Slot> allocate(long userId, LocalDate date, Instant now) {
        var rows = expressions.findByUserIdOrderByLastSavedAtDesc(userId).stream()
                .collect(Collectors.toMap(SavedExpressionEntity::getId, Function.identity()));
        var groups = new EnumMap<Group, List<Option>>(Group.class);
        for (var group : Group.values()) groups.put(group, new ArrayList<>());
        for (var state : states.findAllForUser(userId)) {
            var row = rows.get(state.getExpressionId());
            if (row == null || onDate(row.getLastPracticedAt(), date) || onDate(state.getLastReviewedAt(), date)) continue;
            Group group;
            double recall = 0;
            if (state.getLastReviewedAt() == null) {
                if (row.getPracticeCount() > 0 && row.getLastPracticedAt() != null) continue;
                group = Group.FIRST;
            } else {
                recall = SavedExpressionReviewScheduler.recall(now, state.getLastReviewedAt(), state.getStabilityDays());
                if (recall > 0.93) continue;
                group = recall < 0.80 ? Group.OVERDUE : Group.GOLDEN;
            }
            groups.get(group).add(new Option(row.getId(), group, state.getLastAssignedDate(), state.getNextReviewAt(),
                    row.getCreatedAt(), recall));
        }
        var byAssignment = Comparator.comparing(Option::assigned, Comparator.nullsFirst(Comparator.naturalOrder()));
        var first = groups.get(Group.FIRST);
        first.sort(byAssignment.thenComparing(Option::created).thenComparingLong(Option::id));
        var golden = groups.get(Group.GOLDEN);
        golden.sort(Comparator.comparingDouble((Option o) -> Math.abs(o.recall() - 0.90))
                .thenComparing(Option::due).thenComparingLong(Option::id));
        var overdue = groups.get(Group.OVERDUE);
        overdue.sort(byAssignment.thenComparing(Option::due).thenComparingLong(Option::id));
        var selected = new LinkedHashSet<Option>();
        first.stream().limit(1).forEach(selected::add);
        golden.stream().limit(2).forEach(selected::add);
        overdue.stream().limit(1).forEach(selected::add);
        first.stream().filter(o -> !selected.contains(o)).limit(4 - selected.size()).forEach(selected::add);
        golden.stream().filter(o -> !selected.contains(o)).limit(4 - selected.size()).forEach(selected::add);
        var slots = new ArrayList<Slot>();
        for (Option option : selected) {
            jdbc.update("""
                    insert into saved_expression_review_slots (user_id, plan_date, slot_no, expression_id, candidate_group)
                    values (?, ?, ?, ?, ?)
                    """, userId, date, slots.size() + 1, option.id(), option.group().name());
            jdbc.update("update saved_expression_review_states set last_assigned_date = ? where expression_id = ?", date, option.id());
            slots.add(new Slot(option.id(), option.group()));
        }
        return slots;
    }

    private static boolean onDate(Instant at, LocalDate date) {
        return at != null && LoopPointService.seoulDate(at).equals(date);
    }
}
