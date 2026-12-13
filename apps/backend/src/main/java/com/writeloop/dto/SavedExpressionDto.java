package com.writeloop.dto;

import com.writeloop.persistence.PromptEntity;
import com.writeloop.persistence.SavedExpressionEntity;
import com.writeloop.persistence.SavedExpressionSourceType;
import com.writeloop.util.ExpressionTagSupport;
import com.writeloop.util.UsedExpressionSanitizer;

import java.time.Instant;
import java.util.List;

public record SavedExpressionDto(
        Long id,
        String expression,
        String meaningKo,
        String usageTipKo,
        String exampleEn,
        SavedExpressionSourceType sourceType,
        String promptId,
        String promptDifficulty,
        String promptTopic,
        String promptQuestionEn,
        String promptQuestionKo,
        List<String> tags,
        Integer saveCount,
        Instant lastSavedAt,
        Instant createdAt,
        Integer practiceCount,
        Instant lastPracticedAt,
        String lastPracticedSourceType,
        String lastPracticedSnippet,
        Integer practiceRank,
        boolean reviewCandidate
) {
    public SavedExpressionDto(
            Long id, String expression, String meaningKo, String usageTipKo,
            String exampleEn, SavedExpressionSourceType sourceType, String promptId,
            String promptDifficulty, String promptTopic, String promptQuestionEn, String promptQuestionKo,
            List<String> tags, Integer saveCount, Instant lastSavedAt, Instant createdAt
    ) {
        this(
                id, expression, meaningKo, usageTipKo, exampleEn, sourceType, promptId,
                promptDifficulty, promptTopic, promptQuestionEn, promptQuestionKo, tags, saveCount,
                lastSavedAt, createdAt, 0, null, null, null, null, false);
    }

    public static SavedExpressionDto from(SavedExpressionEntity entity, PromptEntity prompt) {
        return from(entity, prompt, null, false);
    }

    public static String displayExpression(SavedExpressionEntity entity) {
        return entity.getSourceType() == SavedExpressionSourceType.USED_EXPRESSION
                ? UsedExpressionSanitizer.sanitizeCandidate(entity.getExpression())
                : entity.getExpression();
    }

    public static SavedExpressionDto from(SavedExpressionEntity entity, PromptEntity prompt, Integer rank, boolean candidate) {
        String displayExpression = displayExpression(entity);
        List<String> displayTags = ExpressionTagSupport.withSavedExpressionDefaults(
                ExpressionTagSupport.fromJson(entity.getTagsJson()),
                entity.getSourceType(),
                displayExpression
        );
        return new SavedExpressionDto(
                entity.getId(),
                displayExpression,
                entity.getMeaningKo(),
                entity.getUsageTipKo(),
                entity.getExampleEn(),
                entity.getSourceType(),
                entity.getPromptId(),
                prompt == null ? null : prompt.getDifficulty(),
                prompt == null ? null : prompt.getTopic(),
                prompt == null ? null : prompt.getQuestionEn(),
                prompt == null ? null : prompt.getQuestionKo(),
                displayTags,
                entity.getSaveCount(),
                entity.getLastSavedAt(),
                entity.getCreatedAt(),
                entity.getPracticeCount(),
                entity.getLastPracticedAt(),
                entity.getLastPracticedSourceType(),
                entity.getLastPracticedSnippet(),
                rank,
                candidate
        );
    }
}
