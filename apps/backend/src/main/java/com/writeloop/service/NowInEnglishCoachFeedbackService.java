package com.writeloop.service;

import com.writeloop.dto.NowInEnglishCoachFeedbackRequestDto;
import com.writeloop.dto.NowInEnglishCoachFeedbackResponseDto;
import com.writeloop.exception.ApiException;
import com.writeloop.persistence.NowInEnglishEntryEntity;
import com.writeloop.persistence.NowInEnglishEntryRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.Locale;
import java.util.Map;

@Service
public class NowInEnglishCoachFeedbackService {

    private static final Logger LOGGER = LoggerFactory.getLogger(NowInEnglishCoachFeedbackService.class);
    private static final int MAX_TEXT_LENGTH = 500;

    private final OpenAiNowInEnglishCoachFeedbackClient openAiClient;
    private final FeedbackTimingRecorder feedbackTimingRecorder;
    private final NowInEnglishEvidenceStore evidenceStore;
    private final NowInEnglishEntryRepository entryRepository;
    private final LearningGrowthReader growthReader;

    public NowInEnglishCoachFeedbackService(OpenAiNowInEnglishCoachFeedbackClient openAiClient,
            FeedbackTimingRecorder feedbackTimingRecorder, NowInEnglishEvidenceStore evidenceStore,
            @Nullable NowInEnglishEntryRepository entryRepository, @Nullable LearningGrowthReader growthReader) {
        this.openAiClient = openAiClient;
        this.feedbackTimingRecorder = feedbackTimingRecorder;
        this.evidenceStore = evidenceStore;
        this.entryRepository = entryRepository;
        this.growthReader = growthReader;
    }

    public NowInEnglishCoachFeedbackResponseDto review(
            Long userId,
            NowInEnglishCoachFeedbackRequestDto request
    ) {
        long totalStartedAtNanos = System.nanoTime();
        feedbackTimingRecorder.beginNowInEnglishTrace(userId, "COACH_FEEDBACK");
        try {
            long prepareStartedAtNanos = System.nanoTime();
            String text = truncate(request == null ? null : request.text(), MAX_TEXT_LENGTH);
            if (text.isBlank()) {
                throw new IllegalArgumentException("text is required");
            }

            String createdAt = truncate(request.createdAt(), 80);

            // LLM이 실패하면 고정 칭찬 문구를 AI 피드백처럼 보여 주지 않고 안내를 돌려준다.
            // 문장은 /entries로 이미 저장됐고, 앱은 이 안내를 코치 카드에 보여 준다.
            if (!openAiClient.isConfigured()) {
                feedbackTimingRecorder.recordPolicyEvent("unavailable", Map.of(
                        "reason", "provider_not_configured"
                ));
                throw coachFeedbackUnavailable();
            }
            String draft = previousDraft(userId, request);
            LearnerFeedbackProfile profile = feedbackProfile(userId);
            feedbackTimingRecorder.recordServicePhase("prepare", elapsedMs(prepareStartedAtNanos));
            OpenAiNowInEnglishCoachFeedbackClient.Result result;
            try {
                result = LlmRequestDeadline.within(java.time.Duration.ofSeconds(40),
                        () -> openAiClient.review(text, createdAt, draft, profile));
            } catch (RuntimeException exception) {
                feedbackTimingRecorder.recordPolicyEvent("unavailable", Map.of(
                        "reason", "llm_failure",
                        "exceptionClass", exception.getClass().getName()
                ));
                LOGGER.warn(
                        "Now-in-English coach feedback is unavailable exceptionClass={}",
                        exception.getClass().getName()
                );
                throw coachFeedbackUnavailable();
            }
            if (result == null || result.feedback() == null) {
                throw coachFeedbackUnavailable();
            }
            var response = normalizeResponse(result, text);
            if (userId != null && request.entryId() != null && !request.entryId().isBlank()) {
                var evidence = LearningEvidence.nowInEnglish(text, response.suggestionEn(), result.meaningfulEnglish(), result.errorTags());
                if (evidence != null) {
                    try {
                        evidenceStore.record(userId, request.entryId().trim(), text, evidence);
                    } catch (RuntimeException failure) {
                        LOGGER.warn("Could not record Now-in-English evidence for user {}", userId, failure);
                    }
                }
            }
            return response;
        } finally {
            feedbackTimingRecorder.recordServicePhase("total", elapsedMs(totalStartedAtNanos));
            feedbackTimingRecorder.clearTrace();
        }
    }

    private String previousDraft(Long userId, NowInEnglishCoachFeedbackRequestDto request) {
        String draft = truncate(request.polishedFromText(), MAX_TEXT_LENGTH);
        if (!draft.isEmpty() || userId == null || entryRepository == null
                || request.entryId() == null || request.entryId().isBlank()) return draft;
        try {
            return entryRepository.findByUserIdAndEntryId(userId, request.entryId().trim())
                    .map(NowInEnglishEntryEntity::getPolishedFromText)
                    .map(text -> truncate(text, MAX_TEXT_LENGTH)).orElse("");
        } catch (RuntimeException failure) {
            LOGGER.warn("Could not read Now-in-English draft ({})", failure.getClass().getSimpleName());
            return "";
        }
    }

    private LearnerFeedbackProfile feedbackProfile(Long userId) {
        if (userId == null || growthReader == null) return null;
        try {
            return growthReader.readFeedbackProfile(userId, Instant.now()).orElse(null);
        } catch (RuntimeException failure) {
            LOGGER.warn("Could not read Now-in-English learner profile ({})", failure.getClass().getSimpleName());
            return null;
        }
    }

    private long elapsedMs(long startedAtNanos) {
        return (System.nanoTime() - startedAtNanos) / 1_000_000;
    }

    private ApiException coachFeedbackUnavailable() {
        return new ApiException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "NOW_COACH_FEEDBACK_UNAVAILABLE",
                "문장은 저장됐어요. AI 코치가 지금 응답하지 않아요. 잠시 후 다시 시도해 주세요."
        );
    }

    private NowInEnglishCoachFeedbackResponseDto normalizeResponse(
            OpenAiNowInEnglishCoachFeedbackClient.Result result,
            String originalText
    ) {
        var response = result.feedback();
        String headline = truncate(response.headlineKo(), 70);
        String praise = truncate(response.praiseKo(), 120);
        if (headline.isBlank() && praise.isBlank()) {
            throw coachFeedbackUnavailable();
        }
        boolean hasExpression = !response.expression().isBlank() && !response.expressionMeaningKo().isBlank()
                && !response.expressionExampleEn().isBlank();
        String suggestionEn = truncate(response.suggestionEn(), 180);
        boolean hasDistinctSuggestion = hasDistinctSuggestion(originalText, suggestionEn);
        String kind = result.suggestionKind();
        if (hasDistinctSuggestion && "NONE".equals(kind)) {
            kind = result.errorTags().isEmpty() ? "NATURAL_ALTERNATIVE" : "FIX";
        }

        return new NowInEnglishCoachFeedbackResponseDto(
                originalText,
                headline,
                praise,
                hasDistinctSuggestion ? suggestionEn : "",
                hasDistinctSuggestion ? truncate(response.suggestionTranslationKo(), 140) : "",
                hasDistinctSuggestion ? truncate(response.suggestionKo(), 120) : "",
                truncate(response.nextQuestionKo(), 120),
                hasExpression ? truncate(response.expression(), 80) : "",
                hasExpression ? truncate(response.expressionMeaningKo(), 100) : "",
                hasExpression ? truncate(response.expressionExampleEn(), 160) : "",
                hasDistinctSuggestion ? kind : ""
        );
    }

    private static String normalizeText(String value) {
        if (value == null) {
            return "";
        }
        return value.replaceAll("\\s+", " ").trim();
    }

    static boolean hasDistinctSuggestion(String originalText, String suggestionEn) {
        String normalizedSuggestion = normalizeSuggestionComparison(suggestionEn);
        if (normalizedSuggestion.isBlank()) {
            return false;
        }
        return !normalizedSuggestion.equals(normalizeSuggestionComparison(originalText));
    }

    private static String normalizeSuggestionComparison(String value) {
        return normalizeText(value)
                .toLowerCase(Locale.ROOT)
                .replaceAll("[.!?]+$", "")
                .trim();
    }

    private String truncate(String value, int maxLength) {
        String normalized = normalizeText(value);
        if (normalized.length() <= maxLength) {
            return normalized;
        }
        int end = Character.isLowSurrogate(normalized.charAt(maxLength)) ? maxLength - 1 : maxLength;
        return normalized.substring(0, end).trim();
    }
}
