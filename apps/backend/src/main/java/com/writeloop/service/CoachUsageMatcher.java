package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.CoachExpressionUsageDto;
import com.writeloop.dto.CoachSelfDiscoveredCandidateDto;
import com.writeloop.dto.CoachUsageCheckRequestDto;
import com.writeloop.dto.CoachUsageCheckResponseDto;
import com.writeloop.dto.FeedbackResponseDto;
import com.writeloop.dto.InlineFeedbackSegmentDto;
import com.writeloop.dto.PromptDto;
import com.writeloop.persistence.AnswerAttemptEntity;

import lombok.RequiredArgsConstructor;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static com.writeloop.service.CoachExpressionText.inferCategories;
import static com.writeloop.service.CoachExpressionText.normalizeExpressionCore;
import static com.writeloop.service.CoachExpressionText.normalizeText;
import static com.writeloop.service.CoachService.NOW_IN_ENGLISH_PROMPT;

@RequiredArgsConstructor
final class CoachUsageMatcher {

    private final PromptService promptService;
    private final LlmCoachClient llmCoachClient;
    private final ObjectMapper objectMapper;

    private static final Set<String> NOW_IN_ENGLISH_TERMS = promptTokens(NOW_IN_ENGLISH_PROMPT);
    private static final Pattern SELF_DISCOVERED_CLAUSE_BREAK_PATTERN = Pattern.compile(
            "\\b(?:because|since|so|which|while|although)\\b",
            Pattern.CASE_INSENSITIVE
    );
    private static final String LETTER_TOKEN = "[\\p{L}][\\p{L}'-]*";
    private static final String EXPRESSION_SOURCE_RECOMMENDED = "RECOMMENDED";
    private static final String EXPRESSION_SOURCE_SELF_DISCOVERED = "SELF_DISCOVERED";
    private static final String SELF_DISCOVERED_USAGE_TIP = "답변 안에서 스스로 자연스럽게 살린 표현이에요.";
    private static final List<Pattern> SELF_DISCOVERED_EXPRESSION_PATTERNS = List.of(
            Pattern.compile("\\b(?:in my opinion|i think|one reason is that|this is because|for example|for instance|on the other hand|in the long run|as a result|at the same time|these days)\\b", Pattern.CASE_INSENSITIVE),
            Pattern.compile("\\b(?:i(?:'d| would)? like to|i would love to|i want to|i plan to|i hope to|i need to)(?: " + LETTER_TOKEN + "){1,7}\\b", Pattern.CASE_INSENSITIVE),
            Pattern.compile("\\b(?:i )?want to (?:learn|study|practice|improve|meet|visit|experience|explore|enjoy|connect with|communicate with)(?: " + LETTER_TOKEN + "){1,5}\\b", Pattern.CASE_INSENSITIVE),
            Pattern.compile("\\b(?:learn|study|practice|improve|visit|experience|explore|enjoy)(?: " + LETTER_TOKEN + "){1,5}\\b", Pattern.CASE_INSENSITIVE),
            Pattern.compile("\\b(?:meet|connect with|communicate with|spend time with|keep in touch with)(?: " + LETTER_TOKEN + "){1,5}\\b", Pattern.CASE_INSENSITIVE),
            Pattern.compile("\\b(?:i(?:'m| am)? )?(?:curious about|interested in)(?: " + LETTER_TOKEN + "){1,5}\\b", Pattern.CASE_INSENSITIVE),
            Pattern.compile("\\b(?:get used to|got used to|have gotten used to|has gotten used to|be used to)(?: " + LETTER_TOKEN + "){1,6}\\b", Pattern.CASE_INSENSITIVE),
            Pattern.compile("\\b(?:meet people online|build relationships online|feel more comfortable(?: with)?(?: " + LETTER_TOKEN + "){0,3}|become more natural(?: to)?(?: " + LETTER_TOKEN + "){0,3}|get used to(?: " + LETTER_TOKEN + "){1,5})\\b", Pattern.CASE_INSENSITIVE)
    );
    private static final Set<String> TRAILING_WEAK_TOKENS = Set.of(
            "a", "an", "and", "are", "as", "at", "be", "because", "for", "from", "if",
            "in", "into", "is", "of", "on", "or", "that", "the", "to", "with"
    );
    private static final Set<String> PARAPHRASE_STOPWORDS = Set.of(
            "a", "an", "and", "are", "as", "at", "be", "been", "being", "but", "by",
            "can", "could", "did", "do", "does", "for", "from", "get", "go", "had",
            "has", "have", "i", "if", "in", "into", "is", "it", "its", "just", "keep",
            "lot", "make", "many", "may", "might", "more", "most", "much", "my", "of",
            "often", "on", "one", "or", "our", "really", "say", "should", "so", "some",
            "stay", "still", "take", "tell", "than", "that", "the", "their", "them",
            "there", "these", "they", "this", "those", "to", "too", "use", "very",
            "want", "was", "we", "were", "what", "when", "which", "while", "will",
            "with", "would", "you", "your"
    );

    CoachUsageCheckResponseDto check(PromptDto prompt, CoachUsageCheckRequestDto request, AnswerAttemptEntity attempt) {
        String answer = request.answer();
        String normalizedAnswer = normalizeText(answer);
        List<String> expressions = normalizeExpressions(request.expressions());

        if (expressions.isEmpty()) {
            throw new IllegalArgumentException("expressions is required");
        }

        List<CoachExpressionUsageDto> usedExpressions = new ArrayList<>();
        List<CoachExpressionUsageDto> unusedExpressions = new ArrayList<>();
        Set<String> usedCategories = new LinkedHashSet<>();

        for (String expression : expressions) {
            ExpressionMatch match = matchExpression(answer, expression);
            CoachExpressionUsageDto usage = new CoachExpressionUsageDto(
                    expression,
                    match.matched(),
                    match.matchType(),
                    match.matchedText(),
                    EXPRESSION_SOURCE_RECOMMENDED,
                    null,
                    null,
                    null
            );

            if (match.matched()) {
                usedExpressions.add(usage);
                usedCategories.addAll(inferCategories(expression));
            } else {
                unusedExpressions.add(usage);
            }
        }

        List<CoachExpressionUsageDto> selfDiscoveredExpressions = findSelfDiscoveredExpressions(
                prompt,
                answer,
                attempt,
                expressions,
                usedExpressions
        );
        usedExpressions.addAll(selfDiscoveredExpressions);
        usedExpressions = deduplicateUsedExpressions(usedExpressions);
        selfDiscoveredExpressions.forEach(expression -> usedCategories.addAll(inferCategories(expression.expression())));

        if (usedCategories.isEmpty()) {
            usedCategories.addAll(inferCategories(prompt.questionEn() + " " + prompt.questionKo() + " " + prompt.tip()));
        }

        List<String> suggestedPromptIds = suggestPromptIds(prompt, normalizedAnswer, usedCategories);
        String coachReply = buildUsageReply(usedExpressions, unusedExpressions);

        return new CoachUsageCheckResponseDto(
                prompt.id(),
                coachReply,
                usedExpressions,
                unusedExpressions,
                suggestedPromptIds
        );
    }

    private List<CoachExpressionUsageDto> deduplicateUsedExpressions(List<CoachExpressionUsageDto> usedExpressions) {
        if (usedExpressions.size() < 2) {
            return usedExpressions;
        }

        List<CoachExpressionUsageDto> prioritized = new ArrayList<>(usedExpressions);
        prioritized.sort(Comparator.comparingInt(this::usedExpressionSpecificityScore).reversed());

        List<CoachExpressionUsageDto> selected = new ArrayList<>();
        for (CoachExpressionUsageDto candidate : prioritized) {
            boolean overlapsExisting = selected.stream()
                    .anyMatch(existing -> areOverlappingUsedExpressions(candidate, existing));
            if (!overlapsExisting) {
                selected.add(candidate);
            }
        }

        return usedExpressions.stream()
                .filter(selected::contains)
                .toList();
    }

    private boolean areOverlappingUsedExpressions(
            CoachExpressionUsageDto candidate,
            CoachExpressionUsageDto existing
    ) {
        String candidateCore = normalizeExpressionCore(candidate.expression());
        String existingCore = normalizeExpressionCore(existing.expression());
        if (candidateCore.isBlank() || existingCore.isBlank()) {
            return false;
        }

        if (candidateCore.equals(existingCore)) {
            return true;
        }

        if (!hasMeaningfulTokenOverlap(candidateCore, existingCore)) {
            return false;
        }

        return candidateCore.contains(existingCore) || existingCore.contains(candidateCore);
    }

    private boolean hasMeaningfulTokenOverlap(String left, String right) {
        Set<String> leftTokens = extractMeaningfulTokens(left);
        Set<String> rightTokens = extractMeaningfulTokens(right);
        if (leftTokens.isEmpty() || rightTokens.isEmpty()) {
            return false;
        }

        Set<String> intersection = new LinkedHashSet<>(leftTokens);
        intersection.retainAll(rightTokens);
        return intersection.size() >= Math.min(2, Math.min(leftTokens.size(), rightTokens.size()));
    }

    private int usedExpressionSpecificityScore(CoachExpressionUsageDto expression) {
        String normalized = normalizeExpressionCore(expression.expression());
        int meaningfulTokenCount = extractMeaningfulTokens(normalized).size();
        int totalTokenCount = normalized.isBlank() ? 0 : normalized.split("\\s+").length;
        int sourceWeight = EXPRESSION_SOURCE_SELF_DISCOVERED.equalsIgnoreCase(expression.source()) ? 2 : 1;
        return meaningfulTokenCount * 100 + totalTokenCount * 10 + normalized.length() + sourceWeight;
    }

    private List<CoachExpressionUsageDto> findSelfDiscoveredExpressions(
            PromptDto prompt,
            String answer,
            AnswerAttemptEntity attempt,
            List<String> recommendedExpressions,
            List<CoachExpressionUsageDto> usedExpressions
    ) {
        Set<String> excludedExpressions = new LinkedHashSet<>();
        recommendedExpressions.stream()
                .map(CoachExpressionText::normalizeExpressionCore)
                .filter(candidate -> !candidate.isBlank())
                .forEach(excludedExpressions::add);
        usedExpressions.stream()
                .map(CoachExpressionUsageDto::expression)
                .map(CoachExpressionText::normalizeExpressionCore)
                .filter(candidate -> !candidate.isBlank())
                .forEach(excludedExpressions::add);

        List<String> preservedSegments = extractPreservedSegments(attempt);
        List<CoachExpressionUsageDto> selfDiscoveredExpressions = new ArrayList<>();
        selfDiscoveredExpressions.addAll(
                extractSelfDiscoveredExpressionsWithOpenAi(
                        prompt,
                        answer,
                        recommendedExpressions,
                        preservedSegments,
                        excludedExpressions
                )
        );
        selfDiscoveredExpressions.forEach(expression ->
                excludedExpressions.add(normalizeExpressionCore(expression.expression()))
        );

        if (selfDiscoveredExpressions.size() < 3) {
            List<String> preferredCandidates = buildSelfDiscoveredCandidates(answer, preservedSegments);
            for (String candidate : preferredCandidates) {
                CoachExpressionUsageDto usage = createSelfDiscoveredUsage(candidate, SELF_DISCOVERED_USAGE_TIP);
                if (usage == null) {
                    continue;
                }

                String normalizedCandidate = normalizeExpressionCore(usage.expression());
                if (normalizedCandidate.isBlank() || excludedExpressions.contains(normalizedCandidate)) {
                    continue;
                }

                selfDiscoveredExpressions.add(usage);
                excludedExpressions.add(normalizedCandidate);

                if (selfDiscoveredExpressions.size() >= 3) {
                    break;
                }
            }
        }

        return selfDiscoveredExpressions;
    }

    private List<CoachExpressionUsageDto> extractSelfDiscoveredExpressionsWithOpenAi(
            PromptDto prompt,
            String answer,
            List<String> recommendedExpressions,
            List<String> preservedSegments,
            Set<String> excludedExpressions
    ) {
        if (!llmCoachClient.isConfigured()) {
            return List.of();
        }

        List<CoachSelfDiscoveredCandidateDto> candidates = llmCoachClient.extractSelfDiscoveredExpressions(
                prompt,
                answer,
                recommendedExpressions,
                preservedSegments
        );
        if (candidates.isEmpty()) {
            return List.of();
        }

        String normalizedAnswer = normalizeText(answer);
        List<CoachExpressionUsageDto> validated = new ArrayList<>();
        for (CoachSelfDiscoveredCandidateDto candidate : candidates) {
            if (!isAcceptableSelfDiscoveredConfidence(candidate.confidence())) {
                continue;
            }

            CoachExpressionUsageDto usage = createSelfDiscoveredUsage(candidate.matchedSpan(), candidate.usageTip());
            if (usage == null) {
                continue;
            }

            String normalizedCandidate = normalizeExpressionCore(usage.expression());
            if (normalizedCandidate.isBlank()
                    || excludedExpressions.contains(normalizedCandidate)
                    || !normalizedAnswer.contains(normalizedCandidate)) {
                continue;
            }

            validated.add(usage);
            excludedExpressions.add(normalizedCandidate);
            if (validated.size() >= 3) {
                break;
            }
        }

        return validated;
    }

    private List<String> buildSelfDiscoveredCandidates(String answer, List<String> preservedSegments) {
        List<String> directCandidates = extractSelfExpressionCandidates(answer);
        List<String> filteredDirectCandidates = directCandidates.stream()
                .filter(candidate -> isPreservedCandidate(candidate, preservedSegments))
                .toList();
        List<String> preservedCandidates = extractSelfExpressionCandidatesFromSegments(preservedSegments);

        LinkedHashSet<String> orderedCandidates = new LinkedHashSet<>();
        filteredDirectCandidates.forEach(orderedCandidates::add);
        preservedCandidates.forEach(orderedCandidates::add);
        directCandidates.forEach(orderedCandidates::add);

        if (orderedCandidates.isEmpty()) {
            preservedSegments.stream()
                    .map(this::sanitizeExtractedExpression)
                    .filter(this::isValidSelfDiscoveredFallbackSegment)
                    .forEach(orderedCandidates::add);
        }

        return List.copyOf(orderedCandidates);
    }

    private CoachExpressionUsageDto createSelfDiscoveredUsage(String candidate, String usageTip) {
        String sanitizedCandidate = sanitizeExtractedExpression(candidate);
        if (!isValidSelfDiscoveredFallbackSegment(sanitizedCandidate)) {
            return null;
        }

        return new CoachExpressionUsageDto(
                sanitizedCandidate,
                true,
                EXPRESSION_SOURCE_SELF_DISCOVERED,
                sanitizedCandidate,
                EXPRESSION_SOURCE_SELF_DISCOVERED,
                null,
                null,
                usageTip == null || usageTip.isBlank() ? SELF_DISCOVERED_USAGE_TIP : usageTip
        );
    }

    private List<String> extractPreservedSegments(AnswerAttemptEntity attempt) {
        if (attempt == null || attempt.getFeedbackPayloadJson() == null || attempt.getFeedbackPayloadJson().isBlank()) {
            return List.of();
        }

        try {
            FeedbackResponseDto feedback = objectMapper.readValue(attempt.getFeedbackPayloadJson(), FeedbackResponseDto.class);
            if (feedback.inlineFeedback() == null || feedback.inlineFeedback().isEmpty()) {
                return List.of();
            }

            return feedback.inlineFeedback().stream()
                    .filter(segment -> "KEEP".equalsIgnoreCase(segment.type()))
                    .map(InlineFeedbackSegmentDto::originalText)
                    .map(text -> text == null ? "" : text.trim())
                    .filter(text -> text.split("\\s+").length >= 2)
                    .toList();
        } catch (Exception ignored) {
            return List.of();
        }
    }

    private boolean isPreservedCandidate(String candidate, List<String> preservedSegments) {
        if (preservedSegments.isEmpty()) {
            return true;
        }

        String normalizedCandidate = normalizeExpressionCore(candidate);
        if (normalizedCandidate.isBlank()) {
            return false;
        }

        for (String segment : preservedSegments) {
            if (normalizeText(segment).contains(normalizedCandidate)) {
                return true;
            }
        }

        return false;
    }

    private List<String> extractSelfExpressionCandidatesFromSegments(List<String> preservedSegments) {
        if (preservedSegments.isEmpty()) {
            return List.of();
        }

        LinkedHashSet<String> candidates = new LinkedHashSet<>();
        for (String segment : preservedSegments) {
            extractSelfExpressionCandidates(segment).forEach(candidates::add);
        }
        return List.copyOf(candidates);
    }

    private List<String> extractSelfExpressionCandidates(String answer) {
        if (answer == null || answer.isBlank()) {
            return List.of();
        }

        LinkedHashSet<String> candidates = new LinkedHashSet<>();
        for (Pattern pattern : SELF_DISCOVERED_EXPRESSION_PATTERNS) {
            Matcher matcher = pattern.matcher(answer);
            while (matcher.find()) {
                String candidate = sanitizeExtractedExpression(matcher.group());
                if (candidate.isBlank()) {
                    continue;
                }

                if (!isValidSelfDiscoveredFallbackSegment(candidate)) {
                    continue;
                }

                candidates.add(candidate);
            }
        }

        return List.copyOf(candidates);
    }

    private String sanitizeExtractedExpression(String candidate) {
        if (candidate == null) {
            return "";
        }

        String sanitized = candidate.trim()
                .replaceAll("\\s+", " ")
                .replaceAll("^[^\\p{L}\\p{N}']+|[^\\p{L}\\p{N}']+$", "");
        Matcher clauseBreakMatcher = SELF_DISCOVERED_CLAUSE_BREAK_PATTERN.matcher(sanitized);
        if (clauseBreakMatcher.find()) {
            String prefix = sanitized.substring(0, clauseBreakMatcher.start()).trim();
            if (extractMeaningfulTokens(normalizeExpressionCore(prefix)).size() >= 2) {
                sanitized = prefix;
            }
        }

        String[] tokens = sanitized.split("\\s+");
        int end = tokens.length;
        while (end > 0 && TRAILING_WEAK_TOKENS.contains(tokens[end - 1].toLowerCase(Locale.ROOT))) {
            end -= 1;
        }

        if (end <= 0) {
            return "";
        }

        return String.join(" ", Arrays.copyOf(tokens, end)).trim();
    }

    private boolean isValidSelfDiscoveredFallbackSegment(String candidate) {
        String normalizedCandidate = normalizeExpressionCore(candidate);
        if (normalizedCandidate.isBlank()) {
            return false;
        }

        int meaningfulTokenCount = extractMeaningfulTokens(normalizedCandidate).size();
        int totalTokenCount = normalizedCandidate.split("\\s+").length;
        if (meaningfulTokenCount >= 2) {
            return true;
        }

        return meaningfulTokenCount >= 1 && totalTokenCount >= 4 && totalTokenCount <= 10;
    }

    private boolean isAcceptableSelfDiscoveredConfidence(String confidence) {
        if (confidence == null || confidence.isBlank()) {
            return true;
        }

        return !"LOW".equalsIgnoreCase(confidence.trim());
    }

    private List<String> normalizeExpressions(List<String> expressions) {
        if (expressions == null) {
            return List.of();
        }

        return expressions.stream()
                .map(value -> value == null ? "" : Normalizer.normalize(value, Normalizer.Form.NFKC).trim())
                .filter(value -> !value.isBlank())
                .map(value -> value.replaceAll("\\s+", " "))
                .distinct()
                .toList();
    }

    private String buildUsageReply(List<CoachExpressionUsageDto> usedExpressions, List<CoachExpressionUsageDto> unusedExpressions) {
        List<CoachExpressionUsageDto> recommendedExpressions = usedExpressions.stream()
                .filter(expression -> EXPRESSION_SOURCE_RECOMMENDED.equalsIgnoreCase(expression.source()))
                .toList();
        List<CoachExpressionUsageDto> selfDiscoveredExpressions = usedExpressions.stream()
                .filter(expression -> EXPRESSION_SOURCE_SELF_DISCOVERED.equalsIgnoreCase(expression.source()))
                .toList();

        if (!recommendedExpressions.isEmpty()) {
            String highlight = recommendedExpressions.stream()
                    .limit(2)
                    .map(CoachExpressionUsageDto::expression)
                    .toList()
                    .toString();
            return "좋아요. 추천한 표현을 실제로 썼어요: " + highlight + ". 다음엔 같은 흐름으로 다른 표현도 하나 더 붙여볼 수 있어요.";
        }

        if (!selfDiscoveredExpressions.isEmpty()) {
            String highlight = selfDiscoveredExpressions.stream()
                    .limit(2)
                    .map(CoachExpressionUsageDto::expression)
                    .toList()
                    .toString();
            return "좋아요. 답변 안에서 스스로 만든 표현도 잘 살렸어요: " + highlight + ". 이 흐름을 다음 답변에서도 다시 써보세요.";
        }

        if (!usedExpressions.isEmpty()) {
            String highlight = usedExpressions.stream()
                    .limit(2)
                    .map(CoachExpressionUsageDto::expression)
                    .toList()
                    .toString();
            return "좋아요. 추천한 표현을 실제로 썼어요: " + highlight + ". 다음엔 같은 흐름으로 다른 표현도 하나 더 붙여볼 수 있어요.";
        }

        if (!unusedExpressions.isEmpty()) {
            return "아직 추천 표현이 잘 보이지 않아요. 다음 답변에서는 표현 하나를 먼저 넣고 문장을 이어가 보세요.";
        }

        return "좋아요. 표현을 자연스럽게 써볼 준비가 잘 되어 있어요.";
    }

    private List<String> suggestPromptIds(PromptDto currentPrompt, String answer, Set<String> usedCategories) {
        List<PromptDto> prompts = promptService.findAll();
        List<ScoredPrompt> scoredPrompts = new ArrayList<>();

        Set<String> currentCategories = new LinkedHashSet<>(inferCategories(
                currentPrompt.questionEn() + " " + currentPrompt.questionKo() + " " + currentPrompt.tip() + " " + currentPrompt.topic()
        ));
        currentCategories.addAll(usedCategories);
        String currentTopicCategory = normalizePromptTopicKey(currentPrompt.topicCategory());
        String currentTopicDetail = normalizePromptTopicKey(currentPrompt.topicDetail());

        Set<String> answerTokens = tokenize(answer);
        Set<String> currentTokens = currentPrompt == NOW_IN_ENGLISH_PROMPT ? NOW_IN_ENGLISH_TERMS : promptTokens(currentPrompt);

        for (int i = 0; i < prompts.size(); i++) {
            PromptDto prompt = prompts.get(i);
            if (prompt.id().equals(currentPrompt.id())) {
                continue;
            }

            TopicMatch topicMatch = matchPromptTopics(
                    currentTopicCategory,
                    currentTopicDetail,
                    normalizePromptTopicKey(prompt.topicCategory()),
                    normalizePromptTopicKey(prompt.topicDetail())
            );
            int score = 0;
            if (prompt.difficulty().equalsIgnoreCase(currentPrompt.difficulty())) {
                score += 4;
            }
            if (topicMatch.sameTopicDetail()) {
                score += 12;
            } else if (topicMatch.sameCategory()) {
                score += 7;
            }

            Set<String> promptCategories = inferCategories(
                    prompt.questionEn() + " " + prompt.questionKo() + " " + prompt.tip() + " " + prompt.topic()
            );
            for (String category : promptCategories) {
                if (currentCategories.contains(category)) {
                    score += 5;
                }
            }

            Set<String> promptTokens = promptTokens(prompt);
            for (String token : promptTokens) {
                if (answerTokens.contains(token)) {
                    score += 2;
                }
                if (currentTokens.contains(token)) {
                    score += 1;
                }
            }

            if (score > 0) {
                scoredPrompts.add(new ScoredPrompt(
                        prompt.id(),
                        score,
                        i,
                        topicMatch.sameTopicDetail(),
                        topicMatch.sameCategory(),
                        prompt.difficulty().equalsIgnoreCase(currentPrompt.difficulty())
                ));
            }
        }

        scoredPrompts.sort((left, right) -> {
            int leftPriority = left.score()
                    + (left.sameTopicDetail() ? 1_000 : 0)
                    + (left.sameCategory() ? 100 : 0)
                    + (left.sameDifficulty() ? 10 : 0);
            int rightPriority = right.score()
                    + (right.sameTopicDetail() ? 1_000 : 0)
                    + (right.sameCategory() ? 100 : 0)
                    + (right.sameDifficulty() ? 10 : 0);
            if (rightPriority != leftPriority) {
                return Integer.compare(rightPriority, leftPriority);
            }
            return Integer.compare(left.order(), right.order());
        });

        List<String> suggested = new ArrayList<>();
        List<ScoredPrompt> sameTopicDetailPrompts = scoredPrompts.stream()
                .filter(ScoredPrompt::sameTopicDetail)
                .toList();
        List<ScoredPrompt> sameCategoryPrompts = scoredPrompts.stream()
                .filter(prompt -> prompt.sameCategory() && !prompt.sameTopicDetail())
                .toList();
        List<ScoredPrompt> otherPrompts = scoredPrompts.stream()
                .filter(prompt -> !prompt.sameCategory())
                .toList();

        addFirstSuggestedPrompt(suggested, sameTopicDetailPrompts);
        addFirstSuggestedPrompt(suggested, sameCategoryPrompts);
        addSuggestedPrompts(suggested, sameTopicDetailPrompts);
        addSuggestedPrompts(suggested, sameCategoryPrompts);
        addSuggestedPrompts(suggested, otherPrompts);

        if (suggested.size() < 3) {
            for (PromptDto prompt : prompts) {
                if (!prompt.id().equals(currentPrompt.id()) && !suggested.contains(prompt.id())) {
                    suggested.add(prompt.id());
                }
                if (suggested.size() >= 3) {
                    break;
                }
            }
        }

        return suggested;
    }

    private void addFirstSuggestedPrompt(List<String> suggested, List<ScoredPrompt> candidates) {
        if (suggested.size() >= 3 || candidates.isEmpty()) {
            return;
        }

        ScoredPrompt candidate = candidates.get(0);
        if (!suggested.contains(candidate.promptId())) {
            suggested.add(candidate.promptId());
        }
    }

    private void addSuggestedPrompts(List<String> suggested, List<ScoredPrompt> candidates) {
        if (suggested.size() >= 3) {
            return;
        }

        for (ScoredPrompt candidate : candidates) {
            if (!suggested.contains(candidate.promptId())) {
                suggested.add(candidate.promptId());
            }
            if (suggested.size() >= 3) {
                return;
            }
        }
    }

    private String normalizePromptTopicKey(String value) {
        if (value == null) {
            return "";
        }
        return value.trim().toUpperCase(Locale.ROOT);
    }

    private TopicMatch matchPromptTopics(
            String currentCategory,
            String currentDetail,
            String candidateCategory,
            String candidateDetail
    ) {
        if (currentCategory.isBlank() || candidateCategory.isBlank()) {
            return new TopicMatch(false, false);
        }

        boolean sameCategory = currentCategory.equals(candidateCategory);
        boolean sameTopicDetail = sameCategory
                && !currentDetail.isBlank()
                && !candidateDetail.isBlank()
                && currentDetail.equals(candidateDetail);
        return new TopicMatch(sameCategory, sameTopicDetail);
    }

    private ExpressionMatch matchExpression(String answer, String expression) {
        String normalizedRawExpression = normalizeText(expression);
        String normalizedExpression = normalizeExpressionCore(expression);
        if (normalizedExpression.isBlank()) {
            return new ExpressionMatch(false, "UNUSED", null);
        }

        String normalizedAnswer = normalizeText(answer);
        if (!normalizedRawExpression.isBlank() && normalizedAnswer.contains(normalizedRawExpression)) {
            return new ExpressionMatch(true, "EXACT", normalizedRawExpression);
        }

        if (!normalizedRawExpression.equals(normalizedExpression) && normalizedAnswer.contains(normalizedExpression)) {
            return new ExpressionMatch(true, "NORMALIZED", normalizedExpression);
        }

        List<String> answerTokens = extractMeaningfulTokenSequence(answer);
        List<String> expressionTokens = extractMeaningfulTokenSequence(normalizedExpression);
        TokenWindow tokenWindow = findCompactOrderedTokenWindow(answerTokens, expressionTokens);
        if (tokenWindow != null) {
            return new ExpressionMatch(
                    true,
                    "PARAPHRASED",
                    String.join(" ", answerTokens.subList(tokenWindow.start(), tokenWindow.end() + 1))
            );
        }

        return new ExpressionMatch(false, "UNUSED", null);
    }

    private static Set<String> promptTokens(PromptDto prompt) {
        return tokenize(prompt.topic() + " " + prompt.questionEn() + " " + prompt.questionKo() + " " + prompt.tip());
    }

    private static Set<String> tokenize(String value) {
        String normalized = normalizeText(value);
        if (normalized.isBlank()) {
            return Set.of();
        }

        return new LinkedHashSet<>(Arrays.asList(normalized.split("\\s+")));
    }

    private List<String> tokenizeOrdered(String value) {
        String normalized = normalizeText(value);
        if (normalized.isBlank()) {
            return List.of();
        }

        return Arrays.asList(normalized.split("\\s+"));
    }

    private Set<String> extractMeaningfulTokens(String value) {
        return tokenize(value).stream()
                .filter(token -> token.length() >= 3)
                .filter(token -> !PARAPHRASE_STOPWORDS.contains(token))
                .collect(LinkedHashSet::new, LinkedHashSet::add, LinkedHashSet::addAll);
    }

    private List<String> extractMeaningfulTokenSequence(String value) {
        return tokenizeOrdered(value).stream()
                .filter(token -> token.length() >= 3)
                .filter(token -> !PARAPHRASE_STOPWORDS.contains(token))
                .toList();
    }

    private TokenWindow findCompactOrderedTokenWindow(List<String> answerTokens, List<String> expressionTokens) {
        if (expressionTokens.size() < 3 || answerTokens.size() < expressionTokens.size()) {
            return null;
        }

        int maxSpan = expressionTokens.size() + 1;
        for (int start = 0; start < answerTokens.size(); start++) {
            if (!answerTokens.get(start).equals(expressionTokens.get(0))) {
                continue;
            }

            int expressionIndex = 1;
            int end = start;
            while (expressionIndex < expressionTokens.size() && end + 1 < answerTokens.size()) {
                end += 1;
                if (answerTokens.get(end).equals(expressionTokens.get(expressionIndex))) {
                    expressionIndex += 1;
                }

                if (end - start + 1 > maxSpan) {
                    break;
                }
            }

            if (expressionIndex == expressionTokens.size() && end - start + 1 <= maxSpan) {
                return new TokenWindow(start, end);
            }
        }

        return null;
    }

    private record ExpressionMatch(boolean matched, String matchType, String matchedText) {
    }

    private record TokenWindow(int start, int end) {
    }

    private record TopicMatch(boolean sameCategory, boolean sameTopicDetail) {
    }

    private record ScoredPrompt(
            String promptId,
            int score,
            int order,
            boolean sameTopicDetail,
            boolean sameCategory,
            boolean sameDifficulty
    ) {
    }
}
