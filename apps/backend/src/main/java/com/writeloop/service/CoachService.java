package com.writeloop.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.AnswerHistoryUsedExpressionDto;
import com.writeloop.dto.CoachExpressionDto;
import com.writeloop.dto.CoachExpressionUsageDto;
import com.writeloop.dto.CoachHelpRequestDto;
import com.writeloop.dto.CoachHelpResponseDto;
import com.writeloop.dto.CoachUsageCheckRequestDto;
import com.writeloop.dto.CoachUsageCheckResponseDto;
import com.writeloop.dto.PromptDto;
import com.writeloop.dto.PromptHintDto;
import com.writeloop.exception.ApiException;
import com.writeloop.persistence.AnswerAttemptEntity;
import com.writeloop.persistence.AnswerAttemptRepository;
import com.writeloop.persistence.AnswerSessionEntity;
import com.writeloop.persistence.AnswerSessionRepository;
import com.writeloop.persistence.AttemptType;
import com.writeloop.persistence.CoachInteractionEntity;
import com.writeloop.persistence.CoachInteractionRepository;
import com.writeloop.persistence.CoachResponseSource;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import static com.writeloop.service.CoachExpressionText.normalizeKey;

@Service
@Slf4j
@RequiredArgsConstructor
public class CoachService {

    private static final String DIARY_FREE_WRITING_PROMPT_ID = "diary-free-writing";
    static final PromptDto NOW_IN_ENGLISH_PROMPT = new PromptDto(
            "now-in-english-free-writing",
            "Now in English - Free Writing",
            "FREE",
            "Write one line in English about what is on your mind right now.",
            "지금 떠오른 생각을 영어로 한 줄 써 보세요.",
            "Describe a thought, feeling, or detail you notice right now."
    );

    private final CoachLocalFallbackBuilder local = new CoachLocalFallbackBuilder();
    private final PromptService promptService;
    private final LlmCoachClient llmCoachClient;
    private final AnswerAttemptRepository answerAttemptRepository;
    private final AnswerSessionRepository answerSessionRepository;
    private final CoachInteractionRepository coachInteractionRepository;
    private final ObjectMapper objectMapper;
    private final CoachQueryAnalyzer coachQueryAnalyzer;
    private static final int SLOT_TRANSLATION_CACHE_LIMIT = 512;
    private final Map<SlotTranslationKey, CoachQueryAnalyzer.TranslationResult> slotTranslationCache =
            Collections.synchronizedMap(new LinkedHashMap<>(16, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<SlotTranslationKey, CoachQueryAnalyzer.TranslationResult> eldest) {
                    return size() > SLOT_TRANSLATION_CACHE_LIMIT;
                }
            });

    // 코치 요청 하나가 LLM 호출 전체(슬롯 번역, 코치 응답, 다운그레이드 재시도)에 쓸 수 있는 시간.
    // 앱은 45초에서 끊으므로 그 전에 결과나 대체 응답을 돌려준다. 0이면 마감 없이 호출마다의 제한만 쓴다.
    @Value("${openai.coach-request-budget-seconds:40}")
    private int requestBudgetSeconds;

    public CoachHelpResponseDto help(CoachHelpRequestDto request) {
        return help(request, null, null);
    }

    public CoachHelpResponseDto help(CoachHelpRequestDto request, Long currentUserId, String httpSessionId) {
        return LlmRequestDeadline.within(
                Duration.ofSeconds(requestBudgetSeconds),
                () -> helpWithinBudget(request, currentUserId, httpSessionId)
        );
    }

    private CoachHelpResponseDto helpWithinBudget(CoachHelpRequestDto request, Long currentUserId, String httpSessionId) {
        PromptDto prompt = requirePrompt(request.promptId());
        String userQuestion = request.question() == null ? "" : request.question().trim();
        String answerSnapshot = request.answer() == null ? "" : request.answer().trim();
        List<PromptHintDto> hints = promptService.findHintsByPromptId(prompt.id());
        CoachQueryAnalyzer.CoachQueryAnalysis analysis = coachQueryAnalyzer.analyze(prompt, userQuestion);
        var queryMode = analysis.queryMode();
        var lookup = analysis.lookup().orElse(null);
        boolean meaningLookup = queryMode == CoachQueryAnalyzer.QueryMode.MEANING_LOOKUP;
        boolean preferLlm = !meaningLookup || !answerSnapshot.isBlank();
        CoachHelpBuildResult buildResult = preferLlm
                ? tryLlmHelp(prompt, analysis, hints, answerSnapshot, queryMode, lookup)
                : null;

        if (meaningLookup) {
            if (buildResult == null) {
                var enrichment = enrichLookupSpecWithFallback(prompt, userQuestion, analysis.lookup().orElseThrow());
                lookup = enrichment.lookupSpec();
                var expressions = local.buildMeaningLookupExpressions(lookup);
                if (!expressions.isEmpty()) {
                    buildResult = localResult(analysis, hints, expressions, enrichment.usedSlotTranslation()
                            ? CoachResponseSource.DETERMINISTIC_WITH_SLOT_TRANSLATION
                            : CoachResponseSource.DETERMINISTIC);
                } else if (!preferLlm) {
                    buildResult = tryLlmHelp(prompt, analysis, hints, answerSnapshot, queryMode, lookup);
                }
            }
            if (buildResult != null && buildResult.responseSource() == CoachResponseSource.OPENAI
                    && isHybridMeaningSupportRequest(lookup)) {
                buildResult = withHybridSupport(analysis, hints, buildResult);
            }
            if (buildResult == null && shouldDowngradeMeaningLookupToWritingSupport(lookup)) {
                buildResult = tryLlmHelp(prompt, analysis, hints, answerSnapshot,
                        CoachQueryAnalyzer.QueryMode.WRITING_SUPPORT, null);
            }
        }

        if (buildResult == null) {
            var expressions = switch (queryMode) {
                case MEANING_LOOKUP -> local.limitExpressions(local.fallbackExpressions());
                case IDEA_SUPPORT -> local.buildIdeaSupportExpressions(prompt, userQuestion, analysis.intentKeys());
                case WRITING_SUPPORT -> local.buildLocalExpressions(hints, analysis.intentKeys());
            };
            buildResult = localResult(analysis, hints, expressions, CoachResponseSource.LOCAL_FALLBACK);
        }

        String interactionId = persistCoachInteraction(
                request,
                prompt,
                currentUserId,
                httpSessionId,
                analysis,
                lookup,
                answerSnapshot,
                buildResult
        );

        return new CoachHelpResponseDto(
                prompt.id(),
                userQuestion,
                buildResult.coachReply(),
                buildResult.expressions(),
                interactionId,
                buildResult.responseSource().name()
        );
    }

    private CoachHelpBuildResult localResult(
            CoachQueryAnalyzer.CoachQueryAnalysis analysis,
            List<PromptHintDto> hints,
            List<CoachExpressionDto> expressions,
            CoachResponseSource source
    ) {
        if (isHybridMeaningSupportRequest(analysis.lookup().orElse(null))) {
            expressions = local.buildHybridExpressions(analysis.rawQuestion(), hints, analysis.intentKeys(), expressions);
        }
        return new CoachHelpBuildResult(
                local.buildCoachReply(analysis.intentKeys(), expressions, analysis.queryMode()),
                expressions, source,
                source == CoachResponseSource.DETERMINISTIC_WITH_SLOT_TRANSLATION ? llmCoachClient.configuredModel() : null
        );
    }

    private CoachHelpBuildResult tryLlmHelp(
            PromptDto prompt,
            CoachQueryAnalyzer.CoachQueryAnalysis analysis,
            List<PromptHintDto> hints,
            String answerSnapshot,
            CoachQueryAnalyzer.QueryMode queryMode,
            CoachQueryAnalyzer.MeaningLookupSpec lookupSpec
    ) {
        if (!llmCoachClient.isConfigured()) {
            return null;
        }

        try {
            Set<String> intentCategories = analysis.intentKeys();
            CoachHelpResponseDto response = llmCoachClient.helpAnalyzed(
                    prompt, analysis, hints, answerSnapshot, queryMode
            );
            if (response == null || response.expressions() == null || response.expressions().isEmpty()) {
                log.warn("Coach LLM help returned no expressions. promptId={} queryMode={}", prompt.id(), queryMode);
                return null;
            }
            List<CoachExpressionDto> normalized = normalizeHelpExpressions(response.expressions());
            List<CoachExpressionDto> prioritized = switch (queryMode) {
                case MEANING_LOOKUP, IDEA_SUPPORT -> normalized;
                case WRITING_SUPPORT -> local.filterExpressionsByIntent(normalized, intentCategories);
            };
            if (queryMode == CoachQueryAnalyzer.QueryMode.WRITING_SUPPORT && intentCategories.contains("starter")) {
                prioritized = local.topUpStarterExpressions(intentCategories, hints, prioritized);
            }
            if (prioritized.size() < 3) {
                log.warn("Coach LLM help returned too few usable expressions. promptId={} queryMode={}",
                        prompt.id(), queryMode);
                return null;
            }
            boolean generic = switch (queryMode) {
                case MEANING_LOOKUP -> isGenericMeaningLookupOpenAiResponse(prioritized, lookupSpec);
                case IDEA_SUPPORT -> isGenericIdeaSupportOpenAiResponse(prioritized, prompt);
                case WRITING_SUPPORT -> false;
            };
            if (generic) {
                log.warn("Coach LLM help returned generic expressions. promptId={} queryMode={}", prompt.id(), queryMode);
                return null;
            }

            String coachReply = response.coachReply() == null || response.coachReply().isBlank()
                    ? local.buildCoachReply(intentCategories, prioritized, queryMode)
                    : response.coachReply();
            return new CoachHelpBuildResult(
                    coachReply,
                    local.limitExpressions(prioritized),
                    CoachResponseSource.OPENAI,
                    llmCoachClient.configuredModel()
            );
        } catch (RuntimeException exception) {
            log.warn("Coach LLM help failed; falling back to local expressions. promptId={} queryMode={} error={}",
                    prompt.id(), queryMode, exception.getClass().getSimpleName());
            return null;
        }
    }

    private boolean isHybridMeaningSupportRequest(CoachQueryAnalyzer.MeaningLookupSpec lookupSpec) {
        return lookupSpec != null && "hybrid_meaning_support".equals(lookupSpec.detection().cue());
    }

    private boolean shouldDowngradeMeaningLookupToWritingSupport(CoachQueryAnalyzer.MeaningLookupSpec lookupSpec) {
        if (lookupSpec == null) {
            return false;
        }

        return isHybridMeaningSupportRequest(lookupSpec)
                || lookupSpec.frame().family() == CoachQueryAnalyzer.ActionFamily.UNKNOWN;
    }

    private CoachHelpBuildResult withHybridSupport(
            CoachQueryAnalyzer.CoachQueryAnalysis analysis,
            List<PromptHintDto> hints,
            CoachHelpBuildResult baseResult
    ) {
        var merged = local.buildHybridExpressions(
                analysis.rawQuestion(), hints, analysis.intentKeys(), baseResult.expressions()
        );
        return new CoachHelpBuildResult(
                baseResult.coachReply(),
                merged,
                baseResult.responseSource(),
                baseResult.responseModel()
        );
    }

    private boolean isGenericMeaningLookupOpenAiResponse(
            List<CoachExpressionDto> expressions,
            CoachQueryAnalyzer.MeaningLookupSpec lookupSpec
    ) {
        long genericCount = expressions.stream()
                .filter(this::isGenericSupportExpression)
                .count();
        if (genericCount < 2) {
            return false;
        }

        return !hasMeaningSignal(expressions, lookupSpec);
    }

    private boolean isGenericIdeaSupportOpenAiResponse(
            List<CoachExpressionDto> expressions,
            PromptDto prompt
    ) {
        long genericCount = expressions.stream()
                .filter(this::isGenericSupportExpression)
                .count();
        if (genericCount < 2) {
            return false;
        }

        return !hasPromptTopicSignal(expressions, prompt);
    }

    private boolean hasMeaningSignal(
            List<CoachExpressionDto> expressions,
            CoachQueryAnalyzer.MeaningLookupSpec lookupSpec
    ) {
        if (lookupSpec == null) {
            return false;
        }

        List<String> translatedSignals = lookupSpec.translations().values().stream()
                .filter(CoachQueryAnalyzer.TranslationResult::resolved)
                .map(CoachQueryAnalyzer.TranslationResult::englishText)
                .filter(value -> value != null && !value.isBlank())
                .map(CoachExpressionText::normalizeKey)
                .filter(value -> !value.isBlank())
                .toList();

        if (translatedSignals.isEmpty()) {
            return false;
        }

        for (CoachExpressionDto expression : expressions) {
            String haystack = normalizeKey(expression.expression() + " " + expression.example());
            for (String signal : translatedSignals) {
                if (haystack.contains(signal)) {
                    return true;
                }
            }
        }

        return false;
    }

    private boolean isGenericSupportExpression(CoachExpressionDto expression) {
        String normalized = normalizeKey(expression.expression());
        return normalized.startsWith("one reason is that")
                || normalized.startsWith("this is because")
                || normalized.startsWith("for example")
                || normalized.startsWith("for instance")
                || normalized.startsWith("i think")
                || normalized.startsWith("in my opinion")
                || normalized.startsWith("on the other hand")
                || normalized.startsWith("i usually")
                || normalized.startsWith("in the long run")
                || normalized.startsWith("first")
                || normalized.startsWith("another point is that");
    }

    private boolean hasPromptTopicSignal(List<CoachExpressionDto> expressions, PromptDto prompt) {
        Set<String> stopwords = Set.of(
                "what", "which", "when", "where", "why", "how",
                "your", "their", "have", "with", "that", "this",
                "about", "there", "should", "could", "would",
                "people", "share", "tell", "write", "answer",
                "prompt", "question", "modern", "mostly"
        );
        Set<String> promptSignals = Arrays.stream(
                        normalizeKey(prompt.topic() + " " + prompt.questionEn() + " " + prompt.questionKo())
                                .split("\\s+")
                )
                .filter(token -> token.length() >= 3)
                .filter(token -> !stopwords.contains(token))
                .collect(Collectors.toCollection(LinkedHashSet::new));

        if (promptSignals.isEmpty()) {
            return false;
        }

        for (CoachExpressionDto expression : expressions) {
            String haystack = normalizeKey(
                    expression.expression() + " " + expression.example() + " "
                            + expression.meaningKo() + " " + expression.usageTip()
            );
            for (String signal : promptSignals) {
                if (haystack.contains(signal)) {
                    return true;
                }
            }
        }

        return false;
    }

    private SlotEnrichmentResult enrichLookupSpecWithFallback(
            PromptDto prompt,
            String userQuestion,
            CoachQueryAnalyzer.MeaningLookupSpec lookupSpec
    ) {
        if (lookupSpec.frame().sourceSlots().isEmpty()) {
            return new SlotEnrichmentResult(lookupSpec, false);
        }

        EnumMap<CoachQueryAnalyzer.MeaningSlot, CoachQueryAnalyzer.TranslationResult> translations =
                new java.util.EnumMap<>(lookupSpec.translations());
        boolean changed = false;
        boolean usedSlotTranslation = false;

        for (Map.Entry<CoachQueryAnalyzer.MeaningSlot, String> slotEntry : lookupSpec.frame().sourceSlots().entrySet()) {
            String sourceText = slotEntry.getValue() == null ? "" : slotEntry.getValue().trim();
            if (sourceText.isBlank()) {
                continue;
            }

            CoachQueryAnalyzer.TranslationResult existing = translations.get(slotEntry.getKey());
            if (existing != null && existing.resolved() && !existing.englishText().isBlank()) {
                continue;
            }

            SlotTranslationKey cacheKey = new SlotTranslationKey(
                    prompt.id(), lookupSpec.frame().family(), slotEntry.getKey(), normalizeKey(sourceText)
            );
            CoachQueryAnalyzer.TranslationResult cached = slotTranslationCache.get(cacheKey);
            if (cached != null && cached.resolved() && !cached.englishText().isBlank()) {
                translations.put(slotEntry.getKey(), cached);
                changed = true;
                continue;
            }

            if (!llmCoachClient.isConfigured()) {
                continue;
            }

            String translated = llmCoachClient.translateMeaningSlot(
                    prompt,
                    userQuestion,
                    lookupSpec.frame().family(),
                    slotEntry.getKey(),
                    sourceText
            );
            if (translated == null || translated.isBlank()) {
                continue;
            }

            CoachQueryAnalyzer.TranslationResult resolved = new CoachQueryAnalyzer.TranslationResult(
                    sourceText,
                    translated,
                    true
            );
            slotTranslationCache.put(cacheKey, resolved);
            translations.put(slotEntry.getKey(), resolved);
            changed = true;
            usedSlotTranslation = true;
        }

        if (!changed) {
            return new SlotEnrichmentResult(lookupSpec, false);
        }

        return new SlotEnrichmentResult(
                new CoachQueryAnalyzer.MeaningLookupSpec(
                        lookupSpec.detection(),
                        lookupSpec.frame(),
                        translations
                ),
                usedSlotTranslation
        );
    }

    private record SlotTranslationKey(
            String promptId,
            CoachQueryAnalyzer.ActionFamily family,
            CoachQueryAnalyzer.MeaningSlot slot,
            String normalizedSource
    ) {
    }

    private String persistCoachInteraction(
            CoachHelpRequestDto request,
            PromptDto prompt,
            Long currentUserId,
            String httpSessionId,
            CoachQueryAnalyzer.CoachQueryAnalysis analysis,
            CoachQueryAnalyzer.MeaningLookupSpec effectiveLookupSpec,
            String answerSnapshot,
            CoachHelpBuildResult buildResult
    ) {
        String interactionId = UUID.randomUUID().toString();
        String analysisPayloadJson = writeJson(buildAnalysisPayload(analysis, effectiveLookupSpec));
        String expressionsJson = writeJson(buildResult.expressions());
        String meaningFamily = effectiveLookupSpec == null ? null : effectiveLookupSpec.frame().family().name();
        AttemptType attemptContextType = normalizeAttemptContextType(request.attemptType());

        CoachInteractionEntity interaction = new CoachInteractionEntity(
                interactionId,
                currentUserId,
                blankToNull(httpSessionId),
                blankToNull(request.sessionId()),
                attemptContextType,
                prompt.id(),
                prompt.topic(),
                prompt.difficulty(),
                prompt.questionEn(),
                prompt.questionKo(),
                prompt.tip(),
                request.question().trim(),
                analysis.normalizedQuestion(),
                blankToNull(answerSnapshot),
                analysis.queryMode().name(),
                meaningFamily,
                analysisPayloadJson,
                buildResult.coachReply(),
                expressionsJson,
                buildResult.responseSource(),
                blankToNull(buildResult.responseModel())
        );

        coachInteractionRepository.save(interaction);
        return interactionId;
    }

    private Map<String, Object> buildAnalysisPayload(
            CoachQueryAnalyzer.CoachQueryAnalysis analysis,
            CoachQueryAnalyzer.MeaningLookupSpec effectiveLookupSpec
    ) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("rawQuestion", analysis.rawQuestion());
        payload.put("normalizedQuestion", analysis.normalizedQuestion());
        payload.put("intents", analysis.intentKeys());

        CoachQueryAnalyzer.MeaningLookupSpec lookupSpec = effectiveLookupSpec != null
                ? effectiveLookupSpec
                : analysis.lookup().orElse(null);
        if (lookupSpec == null) {
            payload.put("queryMode", analysis.queryMode().name());
            payload.put("lookupCue", analysis.detection().cue());
            return payload;
        }

        payload.put("queryMode", lookupSpec.detection().mode().name());
        payload.put("lookupCue", lookupSpec.detection().cue());
        payload.put("meaningFamily", lookupSpec.frame().family().name());
        payload.put("surfaceMeaning", lookupSpec.frame().surfaceMeaning());
        payload.put("sourceSlots", lookupSpec.frame().sourceSlots());
        payload.put("translations", lookupSpec.translations());
        return payload;
    }

    private void updateCoachInteractionUsage(
            CoachUsageCheckRequestDto request,
            List<CoachExpressionUsageDto> usedExpressions,
            List<CoachExpressionUsageDto> unusedExpressions,
            List<String> suggestedPromptIds,
            String coachReply,
            Long currentUserId,
            String httpSessionId,
            String verifiedAnswerSessionId
    ) {
        String interactionId = blankToNull(request.interactionId());
        if (interactionId == null) {
            return;
        }

        CoachInteractionEntity interaction = coachInteractionRepository.findByRequestId(interactionId)
                .orElse(null);
        if (interaction == null) {
            return;
        }

        if (interaction.getUserId() != null) {
            if (currentUserId == null || !interaction.getUserId().equals(currentUserId)) {
                return;
            }
        } else if (interaction.getHttpSessionId() != null
                && httpSessionId != null
                && !interaction.getHttpSessionId().equals(httpSessionId)) {
            return;
        }

        String safeAnswerSessionId = blankToNull(verifiedAnswerSessionId);
        if (safeAnswerSessionId == null) {
            safeAnswerSessionId = blankToNull(request.sessionId());
        }

        String existingAnswerSessionId = blankToNull(interaction.getAnswerSessionId());
        if (existingAnswerSessionId != null
                && safeAnswerSessionId != null
                && !existingAnswerSessionId.equals(safeAnswerSessionId)) {
            return;
        }

        Map<String, Object> usagePayload = new LinkedHashMap<>();
        usagePayload.put("promptId", request.promptId());
        usagePayload.put("coachReply", coachReply);
        usagePayload.put("usedExpressions", usedExpressions);
        usagePayload.put("unusedExpressions", unusedExpressions);
        usagePayload.put("suggestedPromptIds", suggestedPromptIds);

        interaction.updateUsage(
                safeAnswerSessionId,
                request.attemptNo(),
                writeJson(usedExpressions),
                writeJson(usagePayload)
        );
        coachInteractionRepository.save(interaction);
    }

    private AttemptType normalizeAttemptContextType(String attemptType) {
        if (attemptType == null || attemptType.isBlank()) {
            return null;
        }

        try {
            return AttemptType.valueOf(attemptType.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException exception) {
            return null;
        }
    }

    private String blankToNull(String value) {
        if (value == null) {
            return null;
        }

        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private String writeJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("Failed to serialize coach interaction payload", exception);
        }
    }

    public CoachUsageCheckResponseDto checkUsage(
            CoachUsageCheckRequestDto request
    ) {
        return checkUsage(request, null, null);
    }

    public CoachUsageCheckResponseDto checkUsage(
            CoachUsageCheckRequestDto request,
            Long currentUserId,
            String httpSessionId
    ) {
        return LlmRequestDeadline.within(Duration.ofSeconds(requestBudgetSeconds),
                () -> checkUsageWithinBudget(request, currentUserId, httpSessionId));
    }

    private CoachUsageCheckResponseDto checkUsageWithinBudget(
            CoachUsageCheckRequestDto request, Long currentUserId, String httpSessionId
    ) {
        PromptDto prompt = requirePrompt(request.promptId());
        AnswerAttemptEntity attempt = findOwnedAttempt(request, currentUserId);
        var matcher = new CoachUsageMatcher(promptService, llmCoachClient, objectMapper);
        var result = matcher.check(prompt, request, attempt);
        persistUsedExpressions(attempt, result.usedExpressions());
        updateCoachInteractionUsage(
                request,
                result.usedExpressions(),
                result.unusedExpressions(),
                result.suggestedPromptIds(),
                result.coachReply(),
                currentUserId,
                blankToNull(httpSessionId),
                attempt == null ? null : attempt.getSessionId()
        );
        return result;
    }

    private void persistUsedExpressions(
            AnswerAttemptEntity attempt,
            List<CoachExpressionUsageDto> usedExpressions
    ) {
        if (attempt == null) {
            return;
        }

        try {
            List<AnswerHistoryUsedExpressionDto> historyExpressions = usedExpressions.stream()
                    .map(expression -> new AnswerHistoryUsedExpressionDto(
                            expression.expression(),
                            expression.matchType(),
                            expression.matchedText(),
                            expression.source()
                    ))
                    .toList();
            attempt.updateUsedCoachExpressions(objectMapper.writeValueAsString(historyExpressions));
            answerAttemptRepository.save(attempt);
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("Failed to serialize used coach expressions", exception);
        }
    }

    private AnswerAttemptEntity findOwnedAttempt(CoachUsageCheckRequestDto request, Long currentUserId) {
        String sessionId = request.sessionId() == null ? "" : request.sessionId().trim();
        Integer attemptNo = request.attemptNo();

        if (sessionId.isBlank() || attemptNo == null || attemptNo < 1) {
            return null;
        }

        String guestId = GuestIdentitySupport.sessionGuestId(currentUserId, request.guestId());
        AnswerAttemptEntity attempt = answerAttemptRepository.findBySessionIdAndAttemptNo(sessionId, attemptNo)
                .orElse(null);
        if (attempt == null) {
            return null;
        }

        AnswerSessionEntity answerSession = answerSessionRepository.findById(attempt.getSessionId())
                .orElse(null);
        if (answerSession == null) {
            return null;
        }

        if (answerSession.getUserId() != null) {
            if (currentUserId == null || !answerSession.getUserId().equals(currentUserId)) {
                throw new ApiException(HttpStatus.FORBIDDEN, "ATTEMPT_OWNERSHIP_MISMATCH", "다른 사용자의 답변 시도예요.");
            }
            return attempt;
        }

        if (guestId == null || !guestId.equals(answerSession.getGuestId())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "ATTEMPT_OWNERSHIP_MISMATCH", "다른 기기에서 시작한 게스트 답변 시도예요.");
        }
        return attempt;
    }

    PromptDto requirePrompt(String promptId) {
        String normalizedPromptId = promptId == null ? "" : promptId.trim();
        if (normalizedPromptId.isEmpty()) {
            throw new IllegalArgumentException("promptId is required");
        }
        if (NOW_IN_ENGLISH_PROMPT.id().equals(normalizedPromptId)) return NOW_IN_ENGLISH_PROMPT;
        if (DIARY_FREE_WRITING_PROMPT_ID.equals(normalizedPromptId)) {
            return new PromptDto(
                    DIARY_FREE_WRITING_PROMPT_ID,
                    "Diary - Free Writing",
                    "FREE",
                    "Write a short English diary entry about your day.",
                    "오늘 하루를 짧은 영어 일기로 남겨 보세요.",
                    "Focus on one small moment, how you felt, and what happened next."
            );
        }

        return promptService.findAll().stream()
                .filter(prompt -> prompt.id().equals(normalizedPromptId))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("Prompt not found"));
    }

    private List<CoachExpressionDto> normalizeHelpExpressions(List<CoachExpressionDto> expressions) {
        Set<String> seen = new LinkedHashSet<>();
        List<CoachExpressionDto> normalized = new ArrayList<>();
        for (CoachExpressionDto expression : expressions) {
            String key = normalizeKey(expression.expression());
            if (!key.isBlank() && seen.add(key)) {
                normalized.add(expression);
            }
        }
        return normalized;
    }

    private record CoachHelpBuildResult(
            String coachReply,
            List<CoachExpressionDto> expressions,
            CoachResponseSource responseSource,
            String responseModel
    ) {
    }

    private record SlotEnrichmentResult(
            CoachQueryAnalyzer.MeaningLookupSpec lookupSpec,
            boolean usedSlotTranslation
    ) {
    }
}
