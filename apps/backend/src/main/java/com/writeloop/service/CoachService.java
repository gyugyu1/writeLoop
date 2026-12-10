package com.writeloop.service;

import com.writeloop.dto.CoachExpressionDto;
import com.writeloop.dto.CoachHelpRequestDto;
import com.writeloop.dto.CoachHelpResponseDto;
import com.writeloop.dto.CoachUsageCheckRequestDto;
import com.writeloop.dto.CoachUsageCheckResponseDto;
import com.writeloop.dto.PromptDto;
import com.writeloop.dto.PromptHintDto;
import com.writeloop.persistence.CoachResponseSource;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.Arrays;
import java.util.Collections;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import static com.writeloop.service.CoachTextMatcher.normalizeKey;

@Service
@RequiredArgsConstructor
public class CoachService {

    private final PromptService promptService;
    private final LlmCoachClient llmCoachClient;
    private final CoachQueryAnalyzer coachQueryAnalyzer;
    private final CoachExpressionCatalog expressionCatalog;
    private final CoachPromptSuggester promptSuggester;
    private final CoachInteractionStore interactionStore;
    private final CoachUsageCheckService usageCheckService;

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
        PromptDto prompt = promptSuggester.requirePrompt(request.promptId());
        String userQuestion = request.question() == null ? "" : request.question().trim();
        String answerSnapshot = request.answer() == null ? "" : request.answer().trim();
        List<PromptHintDto> hints = promptService.findHintsByPromptId(prompt.id());
        CoachQueryAnalyzer.CoachQueryAnalysis analysis = coachQueryAnalyzer.analyze(prompt, userQuestion);
        Set<String> intentCategories = analysis.intentKeys();
        CoachQueryAnalyzer.QueryMode queryMode = analysis.queryMode();
        boolean expressionLookup = queryMode == CoachQueryAnalyzer.QueryMode.MEANING_LOOKUP;
        boolean ideaSupport = queryMode == CoachQueryAnalyzer.QueryMode.IDEA_SUPPORT;
        CoachQueryAnalyzer.MeaningLookupSpec effectiveLookupSpec = analysis.lookup().orElse(null);
        boolean hybridSupportRequest = isHybridMeaningSupportRequest(effectiveLookupSpec);
        CoachHelpBuildResult buildResult;

        if (expressionLookup) {
            SlotEnrichmentResult enrichmentResult = enrichLookupSpecWithFallback(
                    prompt,
                    userQuestion,
                    analysis.lookup().orElseThrow()
            );
            effectiveLookupSpec = enrichmentResult.lookupSpec();
            List<CoachExpressionDto> expressions = expressionCatalog.buildMeaningLookupExpressions(effectiveLookupSpec);
            if (!expressions.isEmpty()) {
                List<CoachExpressionDto> finalExpressions = hybridSupportRequest
                        ? expressionCatalog.buildHybridExpressions(prompt, userQuestion, hints, intentCategories, expressions)
                        : expressions;
                buildResult = new CoachHelpBuildResult(
                        expressionCatalog.buildCoachReply(prompt, userQuestion, finalExpressions, queryMode),
                        finalExpressions,
                        enrichmentResult.usedSlotTranslation()
                                ? CoachResponseSource.DETERMINISTIC_WITH_SLOT_TRANSLATION
                                : CoachResponseSource.DETERMINISTIC,
                        enrichmentResult.usedSlotTranslation() ? llmCoachClient.configuredModel() : null
                );
            } else {
                CoachHelpBuildResult llmResult = tryLlmHelp(
                        prompt,
                        userQuestion,
                        hints,
                        answerSnapshot,
                        intentCategories,
                        queryMode,
                        effectiveLookupSpec
                );
                if (llmResult != null) {
                    buildResult = hybridSupportRequest
                            ? withHybridSupport(prompt, userQuestion, hints, intentCategories, llmResult)
                            : llmResult;
                } else {
                    CoachHelpBuildResult downgradedSupportResult =
                            shouldDowngradeMeaningLookupToWritingSupport(effectiveLookupSpec)
                                    ? tryLlmHelp(
                                    prompt,
                                    userQuestion,
                                    hints,
                                    answerSnapshot,
                                    intentCategories,
                                    CoachQueryAnalyzer.QueryMode.WRITING_SUPPORT,
                                    null
                            )
                                    : null;
                    if (downgradedSupportResult != null) {
                        buildResult = downgradedSupportResult;
                    } else {
                        List<CoachExpressionDto> fallbackExpressions = hybridSupportRequest
                                ? expressionCatalog.buildHybridExpressions(
                                prompt,
                                userQuestion,
                                hints,
                                intentCategories,
                                expressionCatalog.limitExpressions(expressionCatalog.fallbackExpressions())
                        )
                                : expressionCatalog.limitExpressions(expressionCatalog.fallbackExpressions());
                        buildResult = new CoachHelpBuildResult(
                                expressionCatalog.buildCoachReply(prompt, userQuestion, fallbackExpressions, queryMode),
                                fallbackExpressions,
                                CoachResponseSource.LOCAL_FALLBACK,
                                null
                        );
                    }
                }
            }
        } else if (ideaSupport) {
            CoachHelpBuildResult llmResult = tryLlmHelp(
                    prompt,
                    userQuestion,
                    hints,
                    answerSnapshot,
                    intentCategories,
                    queryMode,
                    null
            );
            if (llmResult != null) {
                buildResult = llmResult;
            } else {
                List<CoachExpressionDto> expressions = expressionCatalog.buildIdeaSupportExpressions(prompt, userQuestion, intentCategories);
                buildResult = new CoachHelpBuildResult(
                        expressionCatalog.buildCoachReply(prompt, userQuestion, expressions, queryMode),
                        expressions,
                        CoachResponseSource.LOCAL_FALLBACK,
                        null
                );
            }
        } else {
            CoachHelpBuildResult llmResult = tryLlmHelp(
                    prompt,
                    userQuestion,
                    hints,
                    answerSnapshot,
                    intentCategories,
                    queryMode,
                    null
            );
            if (llmResult != null) {
                buildResult = llmResult;
            } else {
                List<CoachExpressionDto> expressions = expressionCatalog.buildLocalExpressions(prompt, userQuestion, hints, intentCategories);
                buildResult = new CoachHelpBuildResult(
                        expressionCatalog.buildCoachReply(prompt, userQuestion, expressions, queryMode),
                        expressions,
                        CoachResponseSource.LOCAL_FALLBACK,
                        null
                    );
            }
        }

        String interactionId = interactionStore.persistCoachInteraction(
                request,
                prompt,
                currentUserId,
                httpSessionId,
                analysis,
                effectiveLookupSpec,
                answerSnapshot,
                buildResult
        );

        return new CoachHelpResponseDto(
                prompt.id(),
                userQuestion,
                buildResult.coachReply(),
                buildResult.expressions(),
                interactionId
        );
    }

    private CoachHelpBuildResult tryLlmHelp(
            PromptDto prompt,
            String userQuestion,
            List<PromptHintDto> hints,
            String answerSnapshot,
            Set<String> intentCategories,
            CoachQueryAnalyzer.QueryMode queryMode,
            CoachQueryAnalyzer.MeaningLookupSpec lookupSpec
    ) {
        if (!llmCoachClient.isConfigured()) {
            return null;
        }

        try {
            CoachHelpResponseDto response = llmCoachClient.help(prompt, userQuestion, hints, answerSnapshot, queryMode);
            List<CoachExpressionDto> normalized = expressionCatalog.normalizeHelpExpressions(response.expressions());
            List<CoachExpressionDto> prioritized = switch (queryMode) {
                case MEANING_LOOKUP, IDEA_SUPPORT -> normalized;
                case WRITING_SUPPORT -> expressionCatalog.filterExpressionsByIntent(normalized, intentCategories);
            };
            if (queryMode == CoachQueryAnalyzer.QueryMode.WRITING_SUPPORT && intentCategories.contains("starter")) {
                prioritized = expressionCatalog.topUpStarterExpressions(prompt, userQuestion, hints, prioritized);
            }
            if (prioritized.size() < 3) {
                return null;
            }
            if (queryMode == CoachQueryAnalyzer.QueryMode.MEANING_LOOKUP
                    && isGenericMeaningLookupOpenAiResponse(prioritized, lookupSpec)) {
                return null;
            }
            if (queryMode == CoachQueryAnalyzer.QueryMode.IDEA_SUPPORT
                    && isGenericIdeaSupportOpenAiResponse(prioritized, prompt)) {
                return null;
            }

            String coachReply = response.coachReply() == null || response.coachReply().isBlank()
                    ? expressionCatalog.buildCoachReply(prompt, userQuestion, prioritized, queryMode)
                    : response.coachReply();
            return new CoachHelpBuildResult(
                    coachReply,
                    expressionCatalog.limitExpressions(prioritized),
                    CoachResponseSource.OPENAI,
                        llmCoachClient.configuredModel()
            );
        } catch (RuntimeException ignored) {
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
            PromptDto prompt,
            String userQuestion,
            List<PromptHintDto> hints,
            Set<String> intentCategories,
            CoachHelpBuildResult baseResult
    ) {
        List<CoachExpressionDto> merged = expressionCatalog.buildHybridExpressions(
                prompt,
                userQuestion,
                hints,
                intentCategories,
                baseResult.expressions()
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
                .map(CoachTextMatcher::normalizeKey)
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
        return LlmRequestDeadline.within(
                Duration.ofSeconds(requestBudgetSeconds),
                () -> usageCheckService.checkUsage(request, currentUserId, httpSessionId)
        );
    }

    record CoachHelpBuildResult(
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
