package com.writeloop.dto;

public record NowInEnglishCoachFeedbackResponseDto(
        String originalText,
        String headlineKo,
        String praiseKo,
        String suggestionEn,
        String suggestionTranslationKo,
        String suggestionKo,
        String nextQuestionKo,
        String expression,
        String expressionMeaningKo,
        String expressionExampleEn,
        String suggestionKind
) {
    public NowInEnglishCoachFeedbackResponseDto(String originalText, String headlineKo, String praiseKo,
            String suggestionEn, String suggestionTranslationKo, String suggestionKo, String nextQuestionKo,
            String expression, String expressionMeaningKo, String expressionExampleEn) {
        this(originalText, headlineKo, praiseKo, suggestionEn, suggestionTranslationKo, suggestionKo,
                nextQuestionKo, expression, expressionMeaningKo, expressionExampleEn, "");
    }

    public NowInEnglishCoachFeedbackResponseDto {
        originalText = normalize(originalText);
        headlineKo = normalize(headlineKo);
        praiseKo = normalize(praiseKo);
        suggestionEn = normalize(suggestionEn);
        suggestionTranslationKo = normalize(suggestionTranslationKo);
        suggestionKo = normalize(suggestionKo);
        nextQuestionKo = normalize(nextQuestionKo);
        expression = normalize(expression);
        expressionMeaningKo = normalize(expressionMeaningKo);
        expressionExampleEn = normalize(expressionExampleEn);
        suggestionKind = "FIX".equals(suggestionKind) || "NATURAL_ALTERNATIVE".equals(suggestionKind)
                ? suggestionKind : "";
    }

    private static String normalize(String value) {
        return value == null ? "" : value.trim();
    }
}
