package com.writeloop.dto;

import java.util.List;
import java.util.Objects;
import java.util.function.Predicate;

public record ReviewContext(Integer version, List<Long> prefilledExpressionIds, List<Long> revealedExpressionIds,
                            List<String> revealedHintIds) {
    private static final int LIMIT = 64;

    public ReviewContext {
        if (!valid(prefilledExpressionIds, id -> id > 0) || !valid(revealedExpressionIds, id -> id > 0)
                || !valid(revealedHintIds, id -> !id.isBlank() && id.length() <= 64)) version = null;
        prefilledExpressionIds = bounded(prefilledExpressionIds);
        revealedExpressionIds = bounded(revealedExpressionIds);
        revealedHintIds = bounded(revealedHintIds);
    }

    private static <T> boolean valid(List<T> values, Predicate<T> valid) {
        return values == null || (values.size() <= LIMIT && values.stream().allMatch(v -> v != null && valid.test(v)));
    }

    private static <T> List<T> bounded(List<T> values) {
        return values == null ? List.of() : values.stream().limit(LIMIT).filter(Objects::nonNull).distinct().toList();
    }
}
