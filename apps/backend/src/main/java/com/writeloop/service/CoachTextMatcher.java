package com.writeloop.service;

import java.text.Normalizer;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

final class CoachTextMatcher {

    private CoachTextMatcher() {
    }

    private static final Pattern NON_WORD_PATTERN = Pattern.compile("[^\\p{L}\\p{N}\\s']");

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

    static String blankToNull(String value) {
        if (value == null) {
            return null;
        }

        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    static ExpressionMatch matchExpression(String answer, String expression) {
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

    static String normalizeExpressionCore(String expression) {
        String normalized = normalizeText(expression);
        normalized = normalized.replace("...", "");
        normalized = normalized.replace("…", "");
        return normalized.replaceAll("\\s+", " ").trim();
    }

    static String normalizeKey(String value) {
        return normalizeExpressionCore(value);
    }

    static String normalizeText(String value) {
        if (value == null) {
            return "";
        }

        String normalized = Normalizer.normalize(value, Normalizer.Form.NFKC);
        normalized = normalized.toLowerCase(Locale.ROOT);
        normalized = NON_WORD_PATTERN.matcher(normalized).replaceAll(" ");
        normalized = normalized.replaceAll("\\s+", " ").trim();
        return normalized;
    }

    static Set<String> inferCategories(String text) {
        String normalized = normalizeText(text);
        Set<String> categories = new LinkedHashSet<>();

        if (containsAny(normalized,
                "why", "reason", "because", "since", "so that", "one reason is that",
                "이유", "왜", "왜냐하면", "때문", "근거")) {
            categories.add("reason");
        }
        if (containsAny(normalized,
                "example", "for instance", "for example", "such as", "specifically",
                "예시", "예를 들어", "예를들어", "예로", "경험")) {
            categories.add("example");
        }
        if (containsAny(normalized,
                "think", "opinion", "believe", "i feel", "in my opinion", "i think",
                "의견", "생각", "입장", "주장")) {
            categories.add("opinion");
        }
        if (containsAny(normalized,
                "compare", "different", "similar", "on the other hand", "whereas",
                "비교", "차이", "반면", "반대로")) {
            categories.add("comparison");
        }
        if (containsAny(normalized,
                "usually", "every day", "habit", "routine", "often",
                "습관", "루틴", "평소", "주말", "보통", "자주", "매일")) {
            categories.add("habit");
        }
        if (containsAny(normalized,
                "future", "plan", "goal", "long run", "in the long run", "this year",
                "계획", "목표", "앞으로", "장기", "장기적")) {
            categories.add("future");
        }
        if (containsAny(normalized,
                "detail", "specific", "specifically", "more clearly", "explain",
                "구체", "자세히", "설명", "풀어서")) {
            categories.add("detail");
        }
        if (containsAny(normalized,
                "balance", "on the one hand", "on the other hand", "overall",
                "균형", "한편", "다른 한편", "전체적으로", "종합")) {
            categories.add("balance");
        }

        if (containsAny(normalized,
                "\uC65C", "\uC774\uC720", "\uB54C\uBB38", "\uADF8\uB798\uC11C",
                "why", "reason", "because")) {
            categories.add("reason");
        }
        if (containsAny(normalized,
                "\uC608\uC2DC", "\uC608\uB97C \uB4E4\uC5B4", "\uC0AC\uB840", "\uACBD\uD5D8",
                "example", "for example", "for instance", "case", "sample")) {
            categories.add("example");
        }
        if (containsAny(normalized,
                "\uAC1C\uC778\uC801\uC73C\uB85C", "\uB0B4 \uC0DD\uAC01", "\uC81C \uC0DD\uAC01",
                "personally", "from my perspective", "in my opinion", "i think", "opinion")) {
            categories.add("opinion");
        }
        if (containsAny(normalized,
                "\uBE44\uAD50", "\uCC28\uC774", "\uBC18\uBA74", "\uBC18\uB300\uB85C",
                "compare", "difference", "similar", "on the other hand", "whereas")) {
            categories.add("comparison");
        }
        if (containsAny(normalized,
                "\uC2B5\uAD00", "\uB8E8\uD2F4", "\uC77C\uC0C1", "\uB9E4\uC77C", "\uC790\uC8FC",
                "habit", "routine", "usually", "every day", "often")) {
            categories.add("habit");
        }
        if (containsAny(normalized,
                "\uACC4\uD68D", "\uBAA9\uD45C", "\uC55E\uC73C\uB85C", "\uC62C\uD574", "\uC7A5\uAE30\uC801",
                "future", "plan", "goal", "long run", "in the long run", "this year")) {
            categories.add("future");
        }
        if (containsAny(normalized,
                "\uAD6C\uCCB4", "\uC790\uC138\uD788", "\uC124\uBA85", "\uD55C \uBC88 \uB354", "\uB354 \uAD6C\uCCB4",
                "detail", "specific", "specifically", "more clearly", "explain")) {
            categories.add("detail");
        }
        if (containsAny(normalized,
                "\uAD6C\uC870", "\uD750\uB984", "\uC815\uB9AC", "\uBB50\uBD80\uD130", "\uC21C\uC11C",
                "structure", "flow", "organize", "order", "what to write first")) {
            categories.add("structure");
        }
        if (containsAny(normalized,
                "\uC7A5\uB2E8\uC810", "\uCC2C\uBC18", "\uD55C\uD3B8", "\uB2E4\uB978 \uD55C\uD3B8",
                "pros and cons", "advantage", "disadvantage", "on the one hand", "overall")) {
            categories.add("balance");
        }

        return categories;
    }

    static boolean containsAny(String source, String... tokens) {
        for (String token : tokens) {
            if (source.contains(token)) {
                return true;
            }
        }
        return false;
    }

    static Set<String> tokenize(String value) {
        String normalized = normalizeText(value);
        if (normalized.isBlank()) {
            return Set.of();
        }

        return new LinkedHashSet<>(Arrays.asList(normalized.split("\\s+")));
    }

    private static List<String> tokenizeOrdered(String value) {
        String normalized = normalizeText(value);
        if (normalized.isBlank()) {
            return List.of();
        }

        return Arrays.asList(normalized.split("\\s+"));
    }

    static Set<String> extractMeaningfulTokens(String value) {
        return tokenize(value).stream()
                .filter(token -> token.length() >= 3)
                .filter(token -> !PARAPHRASE_STOPWORDS.contains(token))
                .collect(LinkedHashSet::new, LinkedHashSet::add, LinkedHashSet::addAll);
    }

    private static List<String> extractMeaningfulTokenSequence(String value) {
        return tokenizeOrdered(value).stream()
                .filter(token -> token.length() >= 3)
                .filter(token -> !PARAPHRASE_STOPWORDS.contains(token))
                .toList();
    }

    private static TokenWindow findCompactOrderedTokenWindow(List<String> answerTokens, List<String> expressionTokens) {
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

    record ExpressionMatch(boolean matched, String matchType, String matchedText) {
    }

    private record TokenWindow(int start, int end) {
    }
}
