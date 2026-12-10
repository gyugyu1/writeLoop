package com.writeloop.service;

import com.writeloop.dto.FeedbackCoachMissionDto;
import com.writeloop.dto.FeedbackSuggestedPhraseDto;
import com.writeloop.dto.RefinementExpressionDto;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

enum TopicRelevance {
    ON_TOPIC,
    OFF_TOPIC;

    static TopicRelevance fromCode(String value) {
        if (value == null || value.isBlank()) {
            return OFF_TOPIC;
        }
        try {
            return valueOf(value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ignored) {
            return OFF_TOPIC;
        }
    }
}

enum StructureStatus {
    COMPLETE,
    FRAGMENT;

    static StructureStatus fromCode(String value) {
        if (value == null || value.isBlank()) {
            return FRAGMENT;
        }
        try {
            return valueOf(value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ignored) {
            return FRAGMENT;
        }
    }
}

enum GrammarImpact {
    NONE,
    LOCAL,
    BLOCKING;

    static GrammarImpact fromCode(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return valueOf(value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ignored) {
            return null;
        }
    }

}

enum LanguageIssueKind {
    STRUCTURE,
    GRAMMAR_BLOCKING,
    GRAMMAR_LOCAL;

    static LanguageIssueKind fromCode(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return valueOf(value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ignored) {
            return null;
        }
    }

    GrammarImpact grammarImpact() {
        return switch (this) {
            case GRAMMAR_BLOCKING -> GrammarImpact.BLOCKING;
            case GRAMMAR_LOCAL -> GrammarImpact.LOCAL;
            case STRUCTURE -> GrammarImpact.NONE;
        };
    }
}

record LanguageRevisionStep(
        LanguageIssueKind kind,
        String before,
        String after,
        // Only historical diagnoses carry a cumulative answer instead of a patch.
        String answerAfter,
        String reasonKo
) {
    LanguageRevisionStep(LanguageIssueKind kind, String answerAfter, String reasonKo) {
        this(kind, null, null, answerAfter, reasonKo);
    }

    LanguageRevisionStep(
            String kind,
            String answerAfter,
            String reasonKo
    ) {
        this(LanguageIssueKind.fromCode(kind), answerAfter, reasonKo);
    }

    LanguageRevisionStep {
        answerAfter = normalize(answerAfter);
        reasonKo = normalize(reasonKo);
    }

    boolean isComplete() {
        return kind != null
                && (answerAfter != null || before != null && !before.isEmpty() && after != null)
                && reasonKo != null;
    }

    private static String normalize(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}

record LanguageAssessment(
        List<LanguageRevisionStep> revisionSteps
) {
    LanguageAssessment {
        revisionSteps = revisionSteps == null
                ? List.of()
                : revisionSteps.stream().filter(step -> step != null).toList();
    }
}

record StructureAssessment(
        StructureStatus status
) {
    StructureAssessment(String status) {
        this(StructureStatus.fromCode(status));
    }

    StructureAssessment {
        status = status == null ? StructureStatus.FRAGMENT : status;
    }
}

record TopicAssessment(
        TopicRelevance status,
        String reasonKo
) {
    TopicAssessment {
        status = status == null ? TopicRelevance.OFF_TOPIC : status;
        reasonKo = reasonKo == null || reasonKo.isBlank() ? null : reasonKo.trim();
    }
}

record FeedbackDiagnosisResult(
        TopicAssessment topicAssessment,
        StructureAssessment structureAssessment,
        LanguageAssessment languageAssessment
) {
    FeedbackDiagnosisResult {
        topicAssessment = topicAssessment == null
                ? new TopicAssessment(TopicRelevance.OFF_TOPIC, null)
                : topicAssessment;
        structureAssessment = structureAssessment == null
                ? new StructureAssessment(StructureStatus.FRAGMENT)
                : structureAssessment;
        languageAssessment = languageAssessment == null
                ? new LanguageAssessment(List.of())
                : languageAssessment;
    }

    TopicRelevance topicRelevance() {
        return topicAssessment.status();
    }

    GrammarImpact strongestGrammarImpact() {
        GrammarImpact strongest = GrammarImpact.NONE;
        for (LanguageRevisionStep step : languageAssessment.revisionSteps()) {
            if (step.kind() == null) {
                continue;
            }
            GrammarImpact impact = step.kind().grammarImpact();
            if (impact.ordinal() > strongest.ordinal()) {
                strongest = impact;
            }
        }
        return strongest;
    }

}

enum SlotAssessmentStatus {
    SATISFIED,
    GENERIC,
    MISSING;

    static SlotAssessmentStatus fromCode(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return valueOf(value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ignored) {
            return null;
        }
    }
}

// LLM이 슬롯마다 근거와 판정만 돌려준다. 학습 지원 내용은 미션으로 보여 줄 슬롯 하나에만 MissionSupport로 따로 받는다.
record SlotAssessmentValue(
        String evidence,
        SlotAssessmentStatus status
) {
    SlotAssessmentValue {
        evidence = normalize(evidence);
    }

    boolean isSatisfied() {
        return status == SlotAssessmentStatus.SATISFIED;
    }

    private static String normalize(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}

record SlotFeedbackSupport(
        String title,
        String whyKo,
        String instructionKo,
        String skeletonEn,
        String skeletonKo,
        List<FeedbackSuggestedPhraseDto> suggestedPhrases
) {
    SlotFeedbackSupport {
        title = normalize(title);
        whyKo = normalize(whyKo);
        instructionKo = normalize(instructionKo);
        skeletonEn = normalize(skeletonEn);
        skeletonKo = normalize(skeletonKo);
        suggestedPhrases = suggestedPhrases == null
                ? List.of()
                : suggestedPhrases.stream()
                .filter(item -> item != null && item.phrase() != null)
                .distinct()
                .limit(4)
                .toList();
    }

    boolean isComplete() {
        return title != null
                && whyKo != null
                && instructionKo != null
                && skeletonEn != null
                && skeletonKo != null
                && suggestedPhrases.size() >= 2;
    }

    FeedbackCoachMissionDto toCoachMission(String missionType) {
        return new FeedbackCoachMissionDto(
                missionType,
                title,
                null,
                null,
                whyKo,
                instructionKo,
                skeletonEn,
                skeletonKo,
                suggestedPhrases,
                skeletonEn,
                null,
                List.of()
        );
    }

    private static String normalize(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}

enum MissionKind {
    SLOT,
    TASK_RESET,
    LANGUAGE_FIX,
    COMPLETE
}

record MissionSupport(
        String slot,
        SlotFeedbackSupport support
) {
    MissionSupport {
        slot = slot == null || slot.isBlank() ? null : slot.trim();
    }
}

record SlotAssessments(
        Map<String, SlotAssessmentValue> values,
        MissionSupport missionSupport,
        MissionSupport enrichmentSupport
) {
    SlotAssessments {
        Map<String, SlotAssessmentValue> normalized = new LinkedHashMap<>();
        if (values != null) {
            values.forEach((slot, assessment) -> {
                if (slot != null && assessment != null) {
                    normalized.put(slot, assessment);
                }
            });
        }
        values = Collections.unmodifiableMap(normalized);
        if (missionSupport != null && (missionSupport.slot() == null || missionSupport.support() == null)) {
            missionSupport = null;
        }
        if (enrichmentSupport != null && (enrichmentSupport.slot() == null || enrichmentSupport.support() == null)) {
            enrichmentSupport = null;
        }
    }

    SlotAssessments(Map<String, SlotAssessmentValue> values) {
        this(values, null, null);
    }

    SlotAssessments(Map<String, SlotAssessmentValue> values, MissionSupport missionSupport) {
        this(values, missionSupport, null);
    }
}

record MissionDecision(
        MissionKind missionKind,
        List<String> presentSlots,
        List<String> missingSlots,
        String chosenSlot,
        Map<String, SlotAssessmentValue> slotAssessments,
        SlotFeedbackSupport chosenSupport,
        MissionSupport enrichment
) {
    MissionDecision {
        presentSlots = normalizeSlots(presentSlots);
        missingSlots = normalizeSlots(missingSlots);
        chosenSlot = normalizeCode(chosenSlot);
        slotAssessments = slotAssessments == null
                ? Map.of()
                : Collections.unmodifiableMap(new LinkedHashMap<>(slotAssessments));
    }

    boolean isComplete() {
        return missionKind == MissionKind.COMPLETE;
    }

    MissionDecision withEnrichment(MissionSupport nextEnrichment) {
        return new MissionDecision(
                missionKind,
                presentSlots,
                missingSlots,
                chosenSlot,
                slotAssessments,
                chosenSupport,
                nextEnrichment
        );
    }

    private static List<String> normalizeSlots(List<String> values) {
        if (values == null || values.isEmpty()) {
            return List.of();
        }
        return values.stream()
                .map(MissionDecision::normalizeCode)
                .filter(value -> value != null)
                .distinct()
                .toList();
    }

    private static String normalizeCode(String value) {
        return value == null || value.isBlank()
                ? null
                : value.trim().toUpperCase(Locale.ROOT).replace('-', '_').replaceAll("\\s+", "_");
    }
}

record GeneratedContent(
        List<String> strengths,
        List<RefinementExpressionDto> refinementExpressions,
        String modelAnswer,
        String modelAnswerKo,
        String answerKo
) {
    GeneratedContent {
        strengths = strengths == null ? List.of() : strengths.stream().filter(value -> value != null).limit(1).toList();
        Map<String, RefinementExpressionDto> distinct = new LinkedHashMap<>();
        if (refinementExpressions != null) {
            for (var item : refinementExpressions) {
                if (item != null && item.expression() != null && item.meaningKo() != null
                        && item.guidanceKo() != null && item.exampleEn() != null) {
                    distinct.putIfAbsent(item.expression().toLowerCase(Locale.ROOT), item);
                }
            }
        }
        refinementExpressions = distinct.values().stream().limit(3).toList();
        modelAnswer = normalize(modelAnswer);
        modelAnswerKo = normalize(modelAnswerKo);
        answerKo = normalize(answerKo);
    }

    GeneratedContent(
            List<String> strengths,
            List<RefinementExpressionDto> refinementExpressions,
            String modelAnswer,
            String modelAnswerKo
    ) {
        this(strengths, refinementExpressions, modelAnswer, modelAnswerKo, null);
    }

    boolean needsReferences() {
        return modelAnswer == null || modelAnswerKo == null || refinementExpressions.size() < 2;
    }

    GeneratedContent supplement(GeneratedContent extra) {
        var expressions = new java.util.ArrayList<>(refinementExpressions);
        if (expressions.size() < 2) {
            expressions.addAll(extra.refinementExpressions());
        }
        return new GeneratedContent(strengths, expressions,
                modelAnswer == null ? extra.modelAnswer() : modelAnswer,
                modelAnswerKo == null ? extra.modelAnswerKo() : modelAnswerKo, answerKo);
    }

    private static String normalize(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}

record GeneratedSections(
        List<String> strengths,
        List<RefinementExpressionDto> refinementExpressions,
        String modelAnswer,
        String modelAnswerKo,
        MissionDecision missionDecision,
        FeedbackCoachMissionDto coachMission
) {
    GeneratedSections {
        strengths = strengths == null ? List.of() : strengths.stream().filter(value -> value != null).limit(1).toList();
        refinementExpressions = refinementExpressions == null
                ? List.of()
                : refinementExpressions.stream().filter(value -> value != null).toList();
        modelAnswer = normalize(modelAnswer);
        modelAnswerKo = normalize(modelAnswerKo);
    }

    private static String normalize(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
