package com.writeloop.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;

public record SavedExpressionPracticeDto(
        List<Match> expressions,
        @JsonInclude(JsonInclude.Include.NON_NULL) LoopPointsRewardDto reward
) {
    public record Match(Long id, String expression) {}
}
