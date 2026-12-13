package com.writeloop.service;

import com.writeloop.dto.ReviewContext;
import com.writeloop.dto.SavedExpressionPractice;
import com.writeloop.dto.SavedExpressionDto;
import com.writeloop.persistence.*;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;

import static com.writeloop.service.ExpressionMatcher.*;
import static com.writeloop.service.ReviewPlan.SEOUL;

@Service
@RequiredArgsConstructor
@Slf4j
class ExpressionReviewService {
    private final TransactionTemplate transactions;
    private final JdbcTemplate jdbc;
    private final EntityManager em;
    private final SavedExpressionRepository expressions;

    record Submission(String kind, String key, String text, ReviewContext context,
                      List<String> clues, List<String> examples) {
        Submission(String kind, String key, String text, ReviewContext context, List<String> clues) {
            this(kind, key, text, context, clues, List.of());
        }
    }

    // 본문 저장이 커밋되고 연결이 반환된 후 호출한다. 복습 커밋 실패도 본 요청과 분리한다.
    SavedExpressionPractice practice(Long user, Submission submission) {
        if (user == null) return null;
        try {
            return transactions.execute(tx -> recordPractice(user, submission));
        } catch (RuntimeException ex) {
            log.warn("Expression practice failed for {} ({})", submission.kind(), ex.getClass().getSimpleName());
            return null;
        }
    }

    // 탈퇴와 같은 순서로 잠가 동시 제출과 첫 슬롯 배정을 계정 단위로 직렬화한다.
    void lock(Long user) {
        jdbc.queryForList("select id from users where id=? for update", Long.class, user);
    }

    private SavedExpressionPractice recordPractice(Long user, Submission submission) {
        lock(user);
        Instant now = Instant.now();
        var body = words(submission.text());
        String key = submission.kind().equals("NOW_IN_ENGLISH")
                ? submission.key() + ":" + digest(submission.text()) : submission.key();
        List<SavedExpressionPractice.Expression> matches = new ArrayList<>();
        var saved = expressions.findByUserIdOrderByLastSavedAtDesc(user);
        Set<Long> reviewed = new HashSet<>();
        if (saved.isEmpty()) return null;
        boolean copied = saved.stream().anyMatch(e -> body.equals(words(e.getExampleEn())))
                || submission.examples().stream().anyMatch(example -> body.equals(words(example)));
        for (var expression : saved) {
            Long id = expression.getId();
            String display = SavedExpressionDto.displayExpression(expression);
            var phrase = words(display);
            int index = indexOf(body, phrase);
            if (index < 0) continue;
            var eventKey = new ExpressionReviewEvent.Key(id, submission.kind(), key);
            if (em.find(ExpressionReviewEvent.class, eventKey) != null) continue;

            Integer grade = copied ? null : grade(submission, id, body, phrase);
            var state = em.find(ExpressionReviewState.class, id);
            if (state == null) state = initialize(expression);
            em.persist(new ExpressionReviewEvent(id, submission.kind(), key, now, grade));
            expression.recordPractice(now, submission.kind(), snippet(submission.text(), index));
            if (grade != null) {
                updateDay(state, now, grade);
                reviewed.add(id);
            }
            matches.add(new SavedExpressionPractice.Expression(id, display));
        }
        if (!reviewed.isEmpty()) {
            for (var slot : slots(user, now.atZone(SEOUL).toLocalDate())) {
                if (reviewed.contains(slot.getExpressionId())) slot.setExpressionId(null);
            }
        }
        return matches.isEmpty() ? null : new SavedExpressionPractice(matches);
    }

    static Integer grade(Submission submission, Long id, List<String> body, List<String> phrase) {
        var context = submission.context();
        if (context != null && context.prefilledExpressionIds().contains(id)) {
            if (body.equals(phrase)) return null;
            return Fsrs5.HARD;
        }
        if (context == null || !Integer.valueOf(1).equals(context.version())
                || context.revealedExpressionIds().contains(id)
                || submission.clues().stream().anyMatch(clue -> contains(words(clue), phrase))) return Fsrs5.HARD;
        return Fsrs5.GOOD;
    }

    private void updateDay(ExpressionReviewState state, Instant now, int grade) {
        Long id = state.getExpressionId();
        var date = now.atZone(SEOUL).toLocalDate();
        var day = em.find(ExpressionReviewDay.class, new ExpressionReviewDay.Key(id, date));
        if (day == null) {
            day = new ExpressionReviewDay(id, date, now, grade, state.getMemory());
            em.persist(day);
        } else if (day.getRating() >= grade) {
            return;
        }
        day.setRating(grade);
        state.setMemory(Fsrs5.review(day.getPrevious(), grade, day.getFirstEventAt()));
    }

    private ExpressionReviewState initialize(SavedExpressionEntity expression) {
        var state = new ExpressionReviewState(expression.getId(), Fsrs5.initialize(
                expression.getCreatedAt(), expression.getPracticeCount(), expression.getLastPracticedAt()));
        em.persist(state);
        return state;
    }

    private List<ExpressionReviewSlot> slots(Long user, LocalDate date) {
        return em.createQuery("""
                select s from ExpressionReviewSlot s where s.userId=:user and s.planDate=:date order by s.slotNo
                """, ExpressionReviewSlot.class).setParameter("user", user).setParameter("date", date).getResultList();
    }

    // 페이지와 관계없이 전체 표현에서 오늘의 복습 후보를 정한다.
    ReviewPlan planForPage(Long user, List<SavedExpressionEntity> page) {
        if (page.isEmpty()) return ReviewPlan.EMPTY;
        var now = Instant.now();
        var date = now.atZone(SEOUL).toLocalDate();
        var assigned = slots(user, date);
        if (!assigned.isEmpty()) {
            var ids = assigned.stream().map(ExpressionReviewSlot::getExpressionId).filter(Objects::nonNull).toList();
            if (ids.isEmpty()) return ReviewPlan.EMPTY;
            var states = em.createQuery("""
                    select s from ExpressionReviewState s where s.expressionId in :ids
                    """, ExpressionReviewState.class).setParameter("ids", ids).getResultList();
            var byId = new HashMap<Long, ExpressionReviewState>();
            states.forEach(state -> byId.put(state.getExpressionId(), state));
            return ReviewPlan.select(ids.stream().map(byId::get).filter(Objects::nonNull).toList(), now, true);
        }

        // 최초 배정 시 본문 대신 복습 상태와 초기화에 쓸 값만 읽는다.
        var states = new HashMap<Long, ExpressionReviewState>();
        em.createQuery("""
                select e.id, e.createdAt, e.practiceCount, e.lastPracticedAt, s from SavedExpressionEntity e
                left join ExpressionReviewState s on s.expressionId=e.id where e.userId=:user
                """, ReviewSeed.class).setParameter("user", user).getResultList().forEach(seed -> {
            var state = seed.state();
            if (state == null) {
                state = new ExpressionReviewState(seed.id(),
                        Fsrs5.initialize(seed.createdAt(), seed.practiceCount(), seed.lastPracticedAt()));
                em.persist(state);
            }
            states.put(seed.id(), state);
        });
        return assign(user, states, now);
    }

    public record ReviewSeed(Long id, Instant createdAt, Integer practiceCount, Instant lastPracticedAt,
                              ExpressionReviewState state) {}

    ReviewPlan plan(Long user, List<SavedExpressionEntity> saved, boolean allocate) {
        if (saved.isEmpty()) return ReviewPlan.EMPTY;
        Instant now = Instant.now();
        var date = now.atZone(SEOUL).toLocalDate();
        var slots = slots(user, date);
        if (!allocate && slots.stream().noneMatch(slot -> saved.getFirst().getId().equals(slot.getExpressionId()))) {
            return ReviewPlan.EMPTY;
        }
        var states = new HashMap<Long, ExpressionReviewState>();
        em.createQuery("""
                select s from ExpressionReviewState s join SavedExpressionEntity e on s.expressionId=e.id
                where e.userId=:user
                """, ExpressionReviewState.class).setParameter("user", user).getResultList()
                .forEach(s -> states.put(s.getExpressionId(), s));
        for (var e : saved) states.computeIfAbsent(e.getId(), ignored -> initialize(e));
        if (!slots.isEmpty()) {
            return ReviewPlan.select(slots.stream().map(s -> states.get(s.getExpressionId()))
                    .filter(Objects::nonNull).toList(), now, true);
        }
        return assign(user, states, now);
    }

    private ReviewPlan assign(Long user, Map<Long, ExpressionReviewState> states, Instant now) {
        var date = now.atZone(SEOUL).toLocalDate();
        var plan = ReviewPlan.select(states.values(), now, false);
        int number = 0;
        for (Long id : plan.candidates()) {
            em.persist(new ExpressionReviewSlot(user, date, ++number, id));
            states.get(id).setLastAssignedDate(date);
        }
        return plan;
    }

    List<SavedExpressionEntity> candidates(Long user) {
        try {
            return transactions.execute(tx -> {
                lock(user);
                var now = Instant.now();
                var assigned = slots(user, now.atZone(SEOUL).toLocalDate());
                if (!assigned.isEmpty()) {
                    // 오늘의 배정이 있으면 최근 50개와 별개로 해당 슬롯만 읽는다.
                    var ids = assigned.stream().map(ExpressionReviewSlot::getExpressionId)
                            .filter(Objects::nonNull).toList();
                    if (ids.isEmpty()) return List.of();
                    return em.createQuery("""
                            select e from SavedExpressionEntity e where e.userId=:user and e.id in :ids
                            """, SavedExpressionEntity.class).setParameter("user", user)
                            .setParameter("ids", ids).getResultList();
                }
                var saved = expressions.findByUserIdOrderByLastSavedAtDesc(user);
                var plan = plan(user, saved, true);
                return saved.stream().filter(e -> plan.candidates().contains(e.getId())).toList();
            });
        } catch (RuntimeException ex) {
            log.warn("Expression candidates unavailable ({})", ex.getClass().getSimpleName());
            return List.of();
        }
    }

    private static String digest(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}
