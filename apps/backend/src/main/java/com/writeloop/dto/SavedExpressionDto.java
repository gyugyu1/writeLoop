package com.writeloop.dto;

import com.writeloop.persistence.ExpressionPracticeSource;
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
        int practiceCount,
        Instant lastPracticedAt,
        ExpressionPracticeSource lastPracticedSourceType,
        String lastPracticedSnippet,
        @lombok.With Review review
) {
    public record Review(Instant nextReviewAt, java.time.LocalDate planDate, Integer practiceRank, boolean petCandidate) {}

    public static SavedExpressionDto from(SavedExpressionEntity entity, PromptEntity prompt) {
        String displayExpression = UsedExpressionSanitizer.displayExpression(entity.getExpression(), entity.getSourceType());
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
                entity.getLastPracticedSnippet(), null
        );
    }
}
