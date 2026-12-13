package com.writeloop.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.AnswerHistoryAttemptDto;
import com.writeloop.dto.AnswerHistorySessionDto;
import com.writeloop.dto.AnswerHistoryUsedExpressionDto;
import com.writeloop.dto.CommonMistakeDto;
import com.writeloop.dto.FeedbackResponseDto;
import com.writeloop.dto.MonthWritingStatusDayDto;
import com.writeloop.dto.MonthWritingStatusDto;
import com.writeloop.dto.TodayWritingStatusDto;
import com.writeloop.dto.VisibleFeedbackSnapshotDto;
import com.writeloop.dto.VisibleFeedbackState;
import com.writeloop.persistence.AnswerAttemptEntity;
import com.writeloop.persistence.AnswerAttemptRepository;
import com.writeloop.persistence.AnswerSessionEntity;
import com.writeloop.persistence.AnswerSessionRepository;
import com.writeloop.persistence.DiaryAttemptRepository;
import com.writeloop.persistence.NowInEnglishEntryRepository;
import com.writeloop.persistence.PromptEntity;
import com.writeloop.persistence.PromptRepository;
import com.writeloop.persistence.SessionStatus;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Limit;
import org.springframework.stereotype.Service;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class AnswerHistoryService {

    private static final ZoneId KOREA_ZONE = ZoneId.of("Asia/Seoul");

    private static final TypeReference<List<AnswerHistoryUsedExpressionDto>> USED_EXPRESSION_LIST_TYPE =
            new TypeReference<>() {
            };

    private final AnswerSessionRepository answerSessionRepository;
    private final AnswerAttemptRepository answerAttemptRepository;
    private final DiaryAttemptRepository diaryAttemptRepository;
    private final NowInEnglishEntryRepository nowEntryRepository;
    private final PromptRepository promptRepository;
    private final ObjectMapper objectMapper;

    // 기록은 최근 순으로 한 번에 최대 MAX_HISTORY_PAGE_SIZE개만 읽는다. 지금까지는 사용자의 모든 세션과 시도를 피드백 내용까지 읽었다.
    // limit 없이 부르는 예전 앱도 최근 MAX_HISTORY_PAGE_SIZE개까지 받는다.
    static final int MAX_HISTORY_PAGE_SIZE = 100;
    private static final int RECENT_SESSIONS_FOR_COMMON_MISTAKES = 100;
    private static final int STREAK_LOOKBACK_DAYS = 400;

    public List<AnswerHistorySessionDto> getHistory(Long userId) {
        return getHistory(userId, null, null);
    }

    public List<AnswerHistorySessionDto> getHistory(Long userId, Integer limit, Instant before) {
        int pageSize = limit == null ? MAX_HISTORY_PAGE_SIZE : Math.max(1, Math.min(limit, MAX_HISTORY_PAGE_SIZE));
        List<AnswerSessionEntity> sessions = before == null
                ? answerSessionRepository.findByUserIdOrderByCreatedAtDesc(userId, Limit.of(pageSize))
                : answerSessionRepository.findByUserIdAndCreatedAtLessThanOrderByCreatedAtDesc(userId, before, Limit.of(pageSize));
        if (sessions.isEmpty()) {
            return Collections.emptyList();
        }

        List<String> sessionIds = sessions.stream()
                .map(AnswerSessionEntity::getId)
                .toList();

        Map<String, List<AnswerAttemptEntity>> attemptsBySessionId = answerAttemptRepository
                .findBySessionIdInOrderByCreatedAtAsc(sessionIds)
                .stream()
                .collect(Collectors.groupingBy(AnswerAttemptEntity::getSessionId));

        Map<String, PromptEntity> promptsById = promptRepository.findAllById(
                        sessions.stream().map(AnswerSessionEntity::getPromptId).toList()
                ).stream()
                .collect(Collectors.toMap(PromptEntity::getId, Function.identity()));

        return sessions.stream()
                .map(session -> toHistorySession(
                        session,
                        promptsById.get(session.getPromptId()),
                        attemptsBySessionId.get(session.getId())
                ))
                .toList();
    }

    public Optional<AnswerHistorySessionDto> getHistorySession(Long userId, String sessionId) {
        if (userId == null || sessionId == null || sessionId.isBlank()) {
            return Optional.empty();
        }
        return answerSessionRepository.findById(sessionId)
                .filter(session -> userId.equals(session.getUserId()))
                .map(session -> toHistorySession(
                        session,
                        promptRepository.findById(session.getPromptId()).orElse(null),
                        answerAttemptRepository.findBySessionIdOrderByAttemptNoAsc(session.getId())
                ));
    }

    @Transactional(readOnly = true)
    public TodayWritingStatusDto getTodayStatus(Long userId) {
        LocalDate today = LocalDate.now(KOREA_ZONE);
        Instant start = today.atStartOfDay(KOREA_ZONE).toInstant();
        Instant end = today.plusDays(1).atStartOfDay(KOREA_ZONE).toInstant();

        long startedSessions = answerSessionRepository.countByUserIdAndCreatedAtGreaterThanEqualAndCreatedAtLessThan(
                userId,
                start,
                end
        );
        long completedSessions = answerSessionRepository.countByUserIdAndStatusAndUpdatedAtGreaterThanEqualAndUpdatedAtLessThan(
                userId,
                SessionStatus.COMPLETED,
                start,
                end
        );
        long totalAnswerSessions = answerAttemptRepository.countDistinctSessionsByUserId(userId);
        long totalWrittenSentences = answerAttemptRepository.countByUserId(userId);
        WritingStreaks streaks = writingStreaks(userId, today);

        return new TodayWritingStatusDto(
                today.toString(),
                completedSessions > 0,
                completedSessions,
                startedSessions,
                streaks.unified(),
                totalAnswerSessions,
                totalWrittenSentences,
                !streaks.todayModes().isEmpty(),
                streaks.unified(),
                streaks.question(),
                streaks.diary(),
                streaks.now(),
                streaks.todayModes()
        );
    }

    public MonthWritingStatusDto getMonthStatus(Long userId, int year, int month) {
        YearMonth yearMonth;
        try {
            yearMonth = YearMonth.of(year, month);
        } catch (Exception exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid year or month", exception);
        }

        LocalDate monthStart = yearMonth.atDay(1);
        LocalDate monthEnd = yearMonth.atEndOfMonth();
        Instant start = monthStart.atStartOfDay(KOREA_ZONE).toInstant();
        Instant end = monthEnd.plusDays(1).atStartOfDay(KOREA_ZONE).toInstant();
        LocalDate today = LocalDate.now(KOREA_ZONE);

        List<AnswerSessionEntity> startedSessions = answerSessionRepository
                .findByUserIdAndCreatedAtGreaterThanEqualAndCreatedAtLessThanOrderByCreatedAtAsc(userId, start, end);
        List<AnswerSessionEntity> completedSessions = answerSessionRepository
                .findByUserIdAndStatusAndUpdatedAtGreaterThanEqualAndUpdatedAtLessThanOrderByUpdatedAtAsc(
                        userId,
                        SessionStatus.COMPLETED,
                        start,
                        end
                );

        Map<LocalDate, DayAggregate> aggregates = new LinkedHashMap<>();
        LocalDate cursor = monthStart;
        while (!cursor.isAfter(monthEnd)) {
            aggregates.put(cursor, new DayAggregate(cursor.equals(today)));
            cursor = cursor.plusDays(1);
        }

        for (AnswerSessionEntity session : startedSessions) {
            LocalDate sessionDate = session.getCreatedAt().atZone(KOREA_ZONE).toLocalDate();
            DayAggregate aggregate = aggregates.get(sessionDate);
            if (aggregate == null) {
                continue;
            }

            aggregate.startedSessions += 1;
            aggregate.started = true;
        }

        for (AnswerSessionEntity session : completedSessions) {
            LocalDate sessionDate = session.getUpdatedAt().atZone(KOREA_ZONE).toLocalDate();
            DayAggregate aggregate = aggregates.get(sessionDate);
            if (aggregate == null) {
                continue;
            }

            aggregate.completedSessions += 1;
            aggregate.completed = true;
        }

        return new MonthWritingStatusDto(
                yearMonth.getYear(),
                yearMonth.getMonthValue(),
                writingStreaks(userId, today).unified(),
                aggregates.entrySet().stream()
                        .map(entry -> new MonthWritingStatusDayDto(
                                entry.getKey().toString(),
                                entry.getValue().started,
                                entry.getValue().completed,
                                entry.getValue().startedSessions,
                                entry.getValue().completedSessions,
                                entry.getValue().isToday
                        ))
                        .toList()
        );
    }

    @org.springframework.beans.factory.annotation.Autowired
    private LearningGrowthReader growth;

    public List<CommonMistakeDto> getCommonMistakes(Long userId, String view) {
        return "growth".equals(view) ? growth.growth(userId) : getCommonMistakes(userId);
    }

    public List<CommonMistakeDto> getCommonMistakes(Long userId) {
        List<AnswerSessionEntity> sessions = answerSessionRepository.findByUserIdOrderByCreatedAtDesc(
                userId,
                Limit.of(RECENT_SESSIONS_FOR_COMMON_MISTAKES)
        );
        if (sessions.isEmpty()) {
            return Collections.emptyList();
        }

        List<String> sessionIds = sessions.stream()
                .map(AnswerSessionEntity::getId)
                .toList();

        Map<String, MistakeAggregate> aggregates = new LinkedHashMap<>();

        answerAttemptRepository.findBySessionIdInOrderByCreatedAtAsc(sessionIds)
                .forEach(attempt -> extractCorrections(attempt).forEach(correction -> {
                    if (correction == null) {
                        return;
                    }

                    String issue = correction.issue() == null ? "" : correction.issue().trim();
                    String suggestion = correction.suggestion() == null ? "" : correction.suggestion().trim();
                    if (issue.isBlank() && suggestion.isBlank()) {
                        return;
                    }

                    MistakeCategory category = categorizeCorrection(issue, suggestion, correction.description());
                    MistakeAggregate aggregate = aggregates.computeIfAbsent(
                            category.key(),
                            ignored -> new MistakeAggregate(category.key(), category.displayLabel())
                    );
                    aggregate.increment(suggestion, attempt.getCreatedAt());
                }));

        return aggregates.values().stream()
                .sorted(Comparator
                        .comparingLong(MistakeAggregate::count).reversed()
                        .thenComparing(MistakeAggregate::latestSeenAt, Comparator.reverseOrder()))
                .limit(5)
                .map(aggregate -> new CommonMistakeDto(
                        aggregate.issue(),
                        aggregate.displayLabel(),
                        aggregate.count(),
                        aggregate.latestSuggestion()
                ))
                .toList();
    }

    private record WritingStreaks(int unified, int question, int diary, int now, List<String> todayModes) {}

    private WritingStreaks writingStreaks(Long userId, LocalDate today) {
        for (long lookbackDays = STREAK_LOOKBACK_DAYS; ; lookbackDays *= 2) {
            LocalDate windowStart = today.minusDays(lookbackDays);
            Instant since = windowStart.atStartOfDay(KOREA_ZONE).toInstant();
            Set<LocalDate> question = koreaDates(answerSessionRepository
                    .findUpdatedAtByUserIdAndStatusSince(userId, SessionStatus.COMPLETED, since));
            // 일기 날짜는 비어 있거나 수정될 수 있어 피드백을 제출한 날로 센다.
            Set<LocalDate> diary = koreaDates(diaryAttemptRepository.findSubmittedAtByUserIdSince(userId, since));
            Set<LocalDate> now = nowEntryRepository.findEntryDatesByUserIdSince(userId, windowStart);
            Set<LocalDate> all = new HashSet<>(question);
            all.addAll(diary);
            all.addAll(now);

            // 어느 모드든 연속 기록이 조회 경계까지 이어지면 합집합도 이어지므로 한 번에 기간을 넓힌다.
            int unified = calculateStreakDays(all, today);
            if (unified >= lookbackDays && all.contains(windowStart)) {
                continue;
            }

            List<String> modes = new ArrayList<>(3);
            if (question.contains(today)) modes.add("QUESTION");
            if (diary.contains(today)) modes.add("DIARY");
            if (now.contains(today)) modes.add("NOW");
            return new WritingStreaks(unified, calculateStreakDays(question, today),
                    calculateStreakDays(diary, today), calculateStreakDays(now, today), List.copyOf(modes));
        }
    }

    private static Set<LocalDate> koreaDates(List<Instant> timestamps) {
        return timestamps.stream().map(time -> time.atZone(KOREA_ZONE).toLocalDate()).collect(Collectors.toSet());
    }

    private static int calculateStreakDays(Set<LocalDate> dates, LocalDate today) {
        LocalDate cursor = dates.contains(today) ? today : today.minusDays(1);
        int streak = 0;
        while (dates.contains(cursor)) {
            streak++;
            cursor = cursor.minusDays(1);
        }
        return streak;
    }

    private static final class DayAggregate {
        private boolean started;
        private boolean completed;
        private long startedSessions;
        private long completedSessions;
        private final boolean isToday;

        private DayAggregate(boolean isToday) {
            this.isToday = isToday;
        }
    }

    private record HistoryCorrection(String issue, String suggestion, String description) {}

    private List<HistoryCorrection> extractCorrections(AnswerAttemptEntity attempt) {
        VisibleFeedbackSnapshotDto snapshot = toVisibleFeedback(attempt);
        if (snapshot == null || snapshot.coachMove() == null) {
            return List.of();
        }
        var correction = new HistoryCorrection(
                firstNonBlank(
                        snapshot.coachMove().focus(),
                        snapshot.coachMove().why(),
                        snapshot.coachMove().before()
                ),
                firstNonBlank(
                        snapshot.coachMove().after(),
                        snapshot.coachMove().instruction(),
                        snapshot.coachMove().successCheck()
                ),
                firstNonBlank(snapshot.coachMove().focus()) + " " + firstNonBlank(snapshot.coachMove().why())
        );
        return isNotBlank(correction.issue()) || isNotBlank(correction.suggestion())
                ? List.of(correction)
                : List.of();
    }

    private String firstNonBlank(String... values) {
        if (values == null) {
            return "";
        }

        for (String value : values) {
            if (isNotBlank(value)) {
                return value.trim();
            }
        }

        return "";
    }

    private boolean isNotBlank(String value) {
        return value != null && !value.trim().isEmpty();
    }

    private static final java.util.regex.Pattern ARTICLE_DESCRIPTION =
            java.util.regex.Pattern.compile("관사|\\b(?:articles?|a/an/the)\\b");

    private MistakeCategory categorizeCorrection(String issue, String suggestion, String description) {
        String normalized = normalize(issue + " " + suggestion);

        if (ARTICLE_DESCRIPTION.matcher(normalize(description)).find()) {
            return new MistakeCategory("articles", "관사 사용");
        }
        if (containsAny(normalized, "시제", "tense", "현재형", "과거형", "동사 형태")) {
            return new MistakeCategory("tense", "시제");
        }
        if (containsAny(normalized, "전치사", "preposition")) {
            return new MistakeCategory("preposition", "전치사");
        }
        if (containsAny(normalized, "복수", "단수", "plural", "singular")) {
            return new MistakeCategory("number", "단수·복수 표현");
        }
        if (containsAny(normalized, "어순", "word order", "문장 순서")) {
            return new MistakeCategory("word-order", "어순");
        }
        if (containsAny(normalized, "문장 구조", "sentence structure", "structure")) {
            return new MistakeCategory("sentence-structure", "문장 구조");
        }
        if (containsAny(normalized, "어휘", "단어 선택", "word choice", "vocabulary")) {
            return new MistakeCategory("vocabulary", "어휘 선택");
        }
        if (containsAny(normalized, "자연", "awkward", "natural", "원어민")) {
            return new MistakeCategory("naturalness", "더 자연스러운 표현");
        }
        if (containsAny(normalized, "문법", "grammar")) {
            return new MistakeCategory("grammar", "문법 정확성");
        }
        if (containsAny(normalized, "철자", "spelling", "오타")) {
            return new MistakeCategory("spelling", "철자");
        }
        if (containsAny(normalized, "마침표", "구두점", "punctuation")) {
            return new MistakeCategory("punctuation", "문장 마무리");
        }
        if (containsAny(normalized, "연결어", "connect", "transition", "because", "so", "and", "but")) {
            return new MistakeCategory("coherence", "문장 연결");
        }
        if (containsAny(normalized, "구체", "예시", "detail", "example", "expand")) {
            return new MistakeCategory("detail", "내용 확장");
        }
        if (containsAny(normalized, "대문자", "capital letter", "capitalize", "uppercase", "start with a capital")) {
            return new MistakeCategory("capitalization", "대문자 시작");
        }
        if (containsAny(normalized, "명확", "clarity", "clearer", "clearly", "의미 전달", "의미가", "more specific")) {
            return new MistakeCategory("clarity", "의미 명확성");
        }

        String trimmedIssue = issue == null ? "" : issue.trim();
        if (!trimmedIssue.isBlank()) {
            return new MistakeCategory(trimmedIssue.toLowerCase(), trimmedIssue);
        }

        return new MistakeCategory("general", "표현 다듬기");
    }

    private String normalize(String value) {
        return value == null ? "" : value.toLowerCase();
    }

    private boolean containsAny(String source, String... tokens) {
        for (String token : tokens) {
            if (source.contains(token)) {
                return true;
            }
        }
        return false;
    }

    private AnswerHistorySessionDto toHistorySession(
            AnswerSessionEntity session,
            PromptEntity prompt,
            List<AnswerAttemptEntity> attempts
    ) {
        List<AnswerHistoryAttemptDto> attemptDtos = attempts == null
                ? Collections.emptyList()
                : attempts.stream().map(this::toHistoryAttempt).toList();

        return new AnswerHistorySessionDto(
                session.getId(),
                session.getPromptId(),
                prompt == null ? "" : prompt.getTopic(),
                prompt == null ? "" : prompt.getDifficulty(),
                prompt == null ? "" : prompt.getQuestionEn(),
                prompt == null ? "" : prompt.getQuestionKo(),
                session.getStatus().name(),
                session.getCreatedAt(),
                session.getUpdatedAt(),
                attemptDtos
        );
    }

    private AnswerHistoryAttemptDto toHistoryAttempt(AnswerAttemptEntity attempt) {
        return new AnswerHistoryAttemptDto(
                attempt.getId(),
                attempt.getAttemptNo(),
                attempt.getAttemptType().name(),
                attempt.getAnswerText(),
                attempt.getFeedbackSummary(),
                toVisibleFeedback(attempt),
                extractUsedExpressions(attempt),
                attempt.getCreatedAt()
        );
    }

    private List<AnswerHistoryUsedExpressionDto> extractUsedExpressions(AnswerAttemptEntity attempt) {
        if (attempt.getUsedCoachExpressionsJson() == null || attempt.getUsedCoachExpressionsJson().isBlank()) {
            return List.of();
        }

        try {
            return objectMapper.readValue(attempt.getUsedCoachExpressionsJson(), USED_EXPRESSION_LIST_TYPE);
        } catch (Exception exception) {
            throw new IllegalStateException("Failed to deserialize stored coach expressions", exception);
        }
    }

    private VisibleFeedbackSnapshotDto toVisibleFeedback(AnswerAttemptEntity attempt) {
        if (attempt.getVisibleFeedbackSnapshotJson() != null
                && !attempt.getVisibleFeedbackSnapshotJson().isBlank()) {
            try {
                return objectMapper.readValue(
                        attempt.getVisibleFeedbackSnapshotJson(),
                        VisibleFeedbackSnapshotDto.class
                );
            } catch (Exception ignored) {
                return null;
            }
        }

        if (attempt.getFeedbackPayloadJson() == null || attempt.getFeedbackPayloadJson().isBlank()) {
            return null;
        }
        try {
            FeedbackResponseDto feedback = objectMapper.readValue(
                    attempt.getFeedbackPayloadJson(),
                    FeedbackResponseDto.class
            );
            if (feedback.loopComplete() || feedback.coachMove() == null) {
                return null;
            }
            return new VisibleFeedbackSnapshotDto(
                    1,
                    VisibleFeedbackState.NEEDS_REWRITE,
                    null,
                    feedback.coachMove(),
                    null,
                    List.of(),
                    null,
                    null,
                    true
            );
        } catch (Exception ignored) {
            return null;
        }
    }

    private static final class MistakeAggregate {
        private final String issue;
        private final String displayLabel;
        private long count;
        private String latestSuggestion = "";
        private Instant latestSeenAt = Instant.EPOCH;

        private MistakeAggregate(String issue, String displayLabel) {
            this.issue = issue;
            this.displayLabel = displayLabel;
        }

        private void increment(String suggestion, Instant seenAt) {
            count += 1;
            if (seenAt != null && seenAt.isAfter(latestSeenAt)) {
                latestSeenAt = seenAt;
                latestSuggestion = suggestion == null ? "" : suggestion;
            }
        }

        private String issue() {
            return issue;
        }

        private String displayLabel() {
            return displayLabel;
        }

        private long count() {
            return count;
        }

        private String latestSuggestion() {
            return latestSuggestion;
        }

        private Instant latestSeenAt() {
            return latestSeenAt;
        }
    }

    private record MistakeCategory(String key, String displayLabel) {
    }
}
