package com.writeloop.dto;

import java.util.List;

public record ReviewContext(Integer version, List<Long> prefilledExpressionIds, List<Long> revealedExpressionIds) {
    public ReviewContext {
        prefilledExpressionIds = prefilledExpressionIds == null ? List.of() : prefilledExpressionIds;
        revealedExpressionIds = revealedExpressionIds == null ? List.of() : revealedExpressionIds;
    }
}
