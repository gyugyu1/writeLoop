package com.writeloop.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.List;

@JsonInclude(JsonInclude.Include.NON_EMPTY)
@JsonIgnoreProperties(ignoreUnknown = true)
public record FeedbackCompletionDto(
        String headline,
        String improvedPoint,
        String encouragement,
        String nextTinyGoal,
        // 완성된 답변을 더 풍부하게 만드는 선택 제안. 선택 슬롯 하나에 대한 뼈대 문장과 표현을 담는다.
        FeedbackCoachMoveDto enrichment,
        // 관용 통과(Soft Pass) 시 남은 경미한 GRAMMAR_LOCAL 교정 팁(최대 2개). 일반 완료일 때는 빈 리스트/생략.
        List<FeedbackLanguageCorrectionDto> minorTips
) {
    public FeedbackCompletionDto(
            String headline,
            String improvedPoint,
            String encouragement,
            String nextTinyGoal,
            FeedbackCoachMoveDto enrichment
    ) {
        this(headline, improvedPoint, encouragement, nextTinyGoal, enrichment, List.of());
    }

    public FeedbackCompletionDto {
        headline = normalize(headline);
        improvedPoint = normalize(improvedPoint);
        encouragement = normalize(encouragement);
        nextTinyGoal = normalize(nextTinyGoal);
        minorTips = normalizeMinorTips(minorTips);
    }

    private static List<FeedbackLanguageCorrectionDto> normalizeMinorTips(
            List<FeedbackLanguageCorrectionDto> values
    ) {
        if (values == null || values.isEmpty()) {
            return List.of();
        }
        return values.stream()
                .filter(value -> value != null && value.kind() != null)
                .limit(2)
                .toList();
    }

    private static String normalize(String value) {
        if (value == null) {
            return null;
        }

        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
