package com.writeloop.service;

import com.writeloop.dto.AdminFeedbackMetricsDto;
import com.writeloop.dto.AdminFeedbackMetricsItemDto;
import com.writeloop.persistence.FeedbackDiagnosisLogRepository;
import com.writeloop.persistence.FeedbackTimingLogRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

// 관리자 AI 피드백 지표. 단계 시간 로그의 LLM 단계 행(호출 한 번에 한 행)으로 기능별 호출 수, 실패율,
// 응답 시간 분위수, 토큰 합계를 계산한다. 문장 피드백의 재시도 수는 진단 로그에서 센다.
@Service
@RequiredArgsConstructor
public class AdminFeedbackMetricsService {

    private static final ZoneId KOREA_ZONE = ZoneId.of("Asia/Seoul");
    private static final int DEFAULT_DAYS = 14;
    private static final int MAX_DAYS = 92;
    // 화면에 보여 줄 순서. 이 밖의 기능이 생기면 뒤에 붙는다.
    private static final List<String> FEATURE_ORDER = List.of("ANSWER", "DIARY", "NOW_IN_ENGLISH", "COACH");

    private final AdminMetricsExclusionService exclusions;
    private final FeedbackTimingLogRepository feedbackTimingLogRepository;
    private final FeedbackDiagnosisLogRepository feedbackDiagnosisLogRepository;

    public AdminFeedbackMetricsDto summarize(LocalDate startDate, LocalDate endDate) {
        return summarize(startDate, endDate, null);
    }

    public AdminFeedbackMetricsDto summarize(LocalDate startDate, LocalDate endDate, String feedbackType) {
        boolean all = feedbackType == null || feedbackType.isBlank();
        if (!all && !FEATURE_ORDER.contains(feedbackType)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "알 수 없는 AI 기능이에요.");
        }
        LocalDate end = endDate == null ? LocalDate.now(KOREA_ZONE) : endDate;
        LocalDate start = startDate == null ? end.minusDays(DEFAULT_DAYS - 1L) : startDate;
        if (start.isAfter(end)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "시작일이 종료일보다 늦어요.");
        }
        if (ChronoUnit.DAYS.between(start, end) >= MAX_DAYS) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "기간은 최대 " + MAX_DAYS + "일까지 볼 수 있어요.");
        }
        Instant from = start.atStartOfDay(KOREA_ZONE).toInstant();
        Instant to = end.plusDays(1).atStartOfDay(KOREA_ZONE).toInstant();

        Map<String, AdminFeedbackMetricsItemDto> byFeature = new LinkedHashMap<>();
        for (String feature : all ? FEATURE_ORDER : List.of(feedbackType)) {
            byFeature.put(feature, new AdminFeedbackMetricsItemDto(feature, 0, 0, 0, null, null, 0, 0, 0, null, 0));
        }
        var excludedUserIds = exclusions.idsForNotIn();
        for (var row : feedbackTimingLogRepository.summarizeLlmCalls(from, to, all ? null : feedbackType, excludedUserIds)) {
            long input = row.getInputTokens();
            long cached = row.getCachedInputTokens();
            byFeature.put(row.getFeedbackType(), new AdminFeedbackMetricsItemDto(
                    row.getFeedbackType(), row.getCalls(), row.getFailedCalls(), rate(row.getFailedCalls(), row.getCalls()),
                    row.getP50ElapsedMs(), row.getP95ElapsedMs(), row.getCallsWithTokens(),
                    input, cached, input == 0 ? null : rate(cached, input), row.getOutputTokens()));
        }
        var items = List.copyOf(byFeature.values());
        long totalCalls = items.stream().mapToLong(AdminFeedbackMetricsItemDto::calls).sum();
        long totalFailed = items.stream().mapToLong(AdminFeedbackMetricsItemDto::failedCalls).sum();
        var retries = all || "ANSWER".equals(feedbackType)
                ? feedbackDiagnosisLogRepository.summarizeRetries(from, to, excludedUserIds) : null;
        return new AdminFeedbackMetricsDto(
                start.toString(), end.toString(), totalCalls, totalFailed, rate(totalFailed, totalCalls),
                retries == null ? 0 : retries.getContractRetries(),
                retries == null ? 0 : retries.getProviderRetries(), items
        );
    }

    private static double rate(long part, long total) {
        return total == 0 ? 0.0 : (double) part / total;
    }
}
