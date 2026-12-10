package com.writeloop.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.WeeklyGrowthLetterDto;
import com.writeloop.dto.WeeklyGrowthLetterDto.*;
import com.writeloop.dto.LoopPointsRewardDto;
import com.writeloop.exception.ApiException;
import com.writeloop.persistence.WeeklyGrowthLetterEntity;
import com.writeloop.persistence.WeeklyGrowthLetterRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.DayOfWeek;
import java.time.Duration;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.time.temporal.TemporalAdjusters;
import java.util.List;
import java.util.UUID;

import static com.writeloop.service.OpenAiWeeklyGrowthLetterClient.unavailable;

@Service
@RequiredArgsConstructor
public class WeeklyGrowthLetterService {
    private static final Duration BUDGET = Duration.ofSeconds(40);
    private static final int GOAL = 2;
    private final WeeklyGrowthLetterRepository letters;
    private final WeeklyWritingActivity activity;
    private final OpenAiWeeklyGrowthLetterClient generator;
    private final LoopPointService points;
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;
    private final ObjectMapper mapper;

    static LocalDate monday(LocalDate day) {
        return day.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
    }

    private LocalDate latestCompletedWeek() {
        return monday(points.seoulToday()).minusWeeks(1);
    }

    public LocalDate completedWeek(String key) {
        var latest = latestCompletedWeek();
        if ("latest".equals(key)) return latest;
        try {
            var date = LocalDate.parse(key);
            if (key.length() == 10 && date.getYear() >= 1000 && date.equals(monday(date)) && !date.isAfter(latest)) return date;
        } catch (DateTimeParseException ignored) {
            // Malformed dates and locked weeks use the same mobile error contract.
        }
        throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_WEEK_START_DATE", "완료된 주의 월요일 날짜를 입력해 주세요.");
    }

    @Transactional(readOnly = true)
    public Status status(long userId) {
        var current = monday(points.seoulToday());
        var week = current.minusWeeks(1);
        var counts = activity.counts(userId, current);
        var opened = letters.openedIfGenerated(userId, week);
        return new Status(week, counts.previous(), opened.isPresent() || counts.previous() >= GOAL,
                opened.isPresent(), opened.orElse(false), current, counts.current(), counts.current() >= GOAL);
    }

    public WeeklyGrowthLetterDto saved(long userId, LocalDate week) {
        var row = letters.findByUserIdAndWeekStartDateAndContentIsNotNull(userId, week)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "WEEKLY_LETTER_NOT_FOUND", "아직 준비된 편지가 없어요."));
        return dto(row, null);
    }

    public WeeklyGrowthLetterDto generate(long userId, LocalDate week) {
        return LlmRequestDeadline.within(BUDGET, () -> generateOnce(userId, week));
    }

    private WeeklyGrowthLetterDto generateOnce(long userId, LocalDate week) {
        var saved = letters.findByUserIdAndWeekStartDateAndContentIsNotNull(userId, week);
        if (saved.isPresent()) return dto(saved.get(), null);
        if (!week.equals(latestCompletedWeek())) {
            throw new ApiException(HttpStatus.CONFLICT, "WEEKLY_LETTER_NOT_ELIGIBLE", "새 편지는 직전 완료 주에만 만들 수 있어요.");
        }
        boolean learningReady = activity.recoverLearningEvidence(userId);
        var input = activity.collect(userId, week, learningReady);
        if (input.total() < GOAL) {
            throw new ApiException(HttpStatus.CONFLICT, "WEEKLY_LETTER_NOT_ELIGIBLE", "이 주에는 영어 쓰기 기록이 두 건 미만이에요.");
        }

        // DB 예약을 커밋한 뒤 호출한다. 다른 인스턴스의 로비 선생성·개봉 요청도 같은 결과를 기다린다.
        String token = UUID.randomUUID().toString();
        boolean owner = transaction.execute(tx -> {
            jdbc.update("""
                    insert into weekly_growth_letters (user_id, week_start_date) values (?, ?)
                    on duplicate key update id = id
                    """, userId, week);
            return jdbc.update("""
                    update weekly_growth_letters set generation_token = ?, lease_until = now(6) + interval 60 second
                    where user_id = ? and week_start_date = ? and content_json is null
                    and (lease_until is null or lease_until <= now(6))
                    """, token, userId, week) == 1;
        });
        if (!owner) return awaitGeneration(userId, week);

        try {
            var content = generator.generate(input);
            OpenAiWeeklyGrowthLetterClient.validate(content, input);
            int savedRows = jdbc.update("""
                    update weekly_growth_letters set content_json = ?, generation_token = null, lease_until = null
                    where user_id = ? and week_start_date = ? and generation_token = ?
                    """, mapper.writeValueAsString(content), userId, week, token);
            if (savedRows != 1) throw unavailable();
            return new WeeklyGrowthLetterDto(week, "라룹이", false, content, null);
        } catch (JsonProcessingException failure) {
            throw new IllegalStateException("편지 직렬화 실패", failure);
        } finally {
            // 성공하면 token이 이미 비워졌다. 실패 시 이번 예약만 지워 재시도를 허용한다.
            jdbc.update("delete from weekly_growth_letters where user_id = ? and week_start_date = ? and generation_token = ?",
                    userId, week, token);
        }
    }

    private WeeklyGrowthLetterDto awaitGeneration(long userId, LocalDate week) {
        try {
            long deadline = System.nanoTime() + LlmRequestDeadline.attemptTimeout(BUDGET).toNanos();
            while (true) {
                // 예약 행 자체를 영속성 컨텍스트에 넣지 않고 매번 DB의 확정 상태를 읽는다.
                var ready = jdbc.queryForList("""
                        select content_json is not null from weekly_growth_letters where user_id = ? and week_start_date = ?
                        """, Boolean.class, userId, week);
                if (ready.isEmpty()) throw unavailable();
                if (ready.getFirst()) return saved(userId, week);
                if (System.nanoTime() >= deadline) throw unavailable();
                Thread.sleep(250);
            }
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw unavailable();
        } catch (LlmRequestDeadline.ExceededException timeout) {
            throw unavailable();
        }
    }

    public WeeklyGrowthLetterDto open(long userId, LocalDate week) {
        var letter = generate(userId, week);
        if (letter.opened()) return letter;
        points.ensureAccount(userId);
        return transaction.execute(tx -> {
            var balance = points.lockAccount(userId);
            var row = letters.findByUserIdAndWeekStartDateAndContentIsNotNull(userId, week).orElseThrow();
            if (row.isOpened()) return dto(row, null);
            var reward = points.earnLifetime(balance, "WEEKLY_GROWTH_LETTER", "weeklyGrowthLetter",
                    week.toString(), 15, points.seoulToday());
            row.open();
            return dto(row, reward);
        });
    }

    public List<ArchiveItem> archive(long userId) {
        return jdbc.query("""
                select week_start_date, json_unquote(json_extract(content_json, '$.headlineKo'))
                from weekly_growth_letters where user_id = ? and opened = true order by week_start_date desc
                """, (rs, row) -> new ArchiveItem(rs.getObject(1, LocalDate.class), rs.getString(2)), userId);
    }

    private WeeklyGrowthLetterDto dto(WeeklyGrowthLetterEntity row, LoopPointsRewardDto reward) {
        return new WeeklyGrowthLetterDto(row.getWeekStartDate(), "라룹이", row.isOpened(), row.getContent(), reward);
    }
}
