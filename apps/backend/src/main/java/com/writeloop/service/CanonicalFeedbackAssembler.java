package com.writeloop.service;

import com.writeloop.dto.CorrectionDto;
import com.writeloop.dto.FeedbackCoachMissionDto;
import com.writeloop.dto.FeedbackCoachMoveDto;
import com.writeloop.dto.FeedbackCompletionDto;
import com.writeloop.dto.FeedbackLanguageCorrectionDto;
import com.writeloop.dto.FeedbackResponseDto;
import com.writeloop.dto.FeedbackRewriteWorkspaceDto;
import com.writeloop.dto.FeedbackUiDto;
import com.writeloop.dto.GrammarFeedbackItemDto;
import com.writeloop.dto.InlineFeedbackSegmentDto;
import com.writeloop.dto.RefinementExpressionDto;
import com.writeloop.dto.PromptDto;

import java.util.List;

final class CanonicalFeedbackAssembler {

    // 완성 화면의 "더 풍부하게 써 보기" 제안. 미션 종류가 아니라 선택 제안이라는 표시로 쓴다.
    static final String ENRICHMENT_MISSION_TYPE = "ENRICHMENT";
    private static final int MINOR_TIPS_LIMIT = 2;

    private final FeedbackLearningContractPolicy policy = new FeedbackLearningContractPolicy();

    AssembledFeedback assemble(
            String internalSessionId,
            PromptDto prompt,
            String learnerAnswer,
            int attemptIndex,
            CanonicalLlmOutput output
    ) {
        return assemble(internalSessionId, prompt, learnerAnswer, attemptIndex, output, null);
    }

    AssembledFeedback assemble(
            String internalSessionId,
            PromptDto prompt,
            String learnerAnswer,
            int attemptIndex,
            CanonicalLlmOutput output,
            PreviousAttemptContext previousAttempt
    ) {
        var resolution = resolve(prompt, learnerAnswer, output, previousAttempt, attemptIndex);
        return assemble(internalSessionId, prompt, learnerAnswer, attemptIndex, output.content(), output.tags(), resolution, null);
    }

    LearningContractResolution resolve(PromptDto prompt, String learnerAnswer, CanonicalLlmOutput output,
                                       PreviousAttemptContext previousAttempt) {
        return resolve(prompt, learnerAnswer, output, previousAttempt, 1);
    }

    LearningContractResolution resolve(PromptDto prompt, String learnerAnswer, CanonicalLlmOutput output,
                                       PreviousAttemptContext previousAttempt, int attemptIndex) {
        return policy.resolveContract(prompt, learnerAnswer, output.diagnosis(), output.slotAssessments(),
                previousAttempt, attemptIndex, output.tags());
    }

    AssembledFeedback assemble(String internalSessionId, PromptDto prompt, String learnerAnswer, int attemptIndex,
                               GeneratedContent generated, List<String> tags, LearningContractResolution resolution,
                               LearnerFeedbackProfile profile) {
        FeedbackDiagnosisResult diagnosis = resolution.diagnosis();
        MissionDecision decision = resolution.decision();

        boolean languageMission = decision.missionKind() == MissionKind.LANGUAGE_FIX;
        var focused = languageMission
                ? FocusedLanguageRevision.select(learnerAnswer, resolution, tags,
                        profile == null ? List.of() : profile.chronicWeakTags())
                : FocusedLanguageRevision.EMPTY;
        String revisedAnswer = focused.revisedAnswer();
        var visible = focused.corrections();
        List<FeedbackLanguageCorrectionDto> languageCorrections = buildLanguageCorrections(visible);
        if (languageMission && (revisedAnswer == null
                || revisedAnswer.equals(learnerAnswer == null ? null : learnerAnswer.trim())
                || languageCorrections.isEmpty())) {
            throw new FeedbackContractException(
                    "LANGUAGE_FIX requires one to 25 explained changes and a distinct revised answer"
            );
        }
        List<GrammarFeedbackItemDto> grammarFeedback = visible.stream()
                .filter(correction -> correction.step().kind() != LanguageIssueKind.STRUCTURE)
                .map(correction -> new GrammarFeedbackItemDto(
                        correction.displayBefore(),
                        correction.displayAfter(),
                        correction.step().reasonKo()
                ))
                .toList();
        List<CorrectionDto> corrections = visible.stream()
                .map(correction -> new CorrectionDto(
                        correction.step().reasonKo(),
                        correction.edit().displayRevisedText()
                ))
                .toList();
        List<InlineFeedbackSegmentDto> inlineFeedback = focused.inlineFeedback();

        FeedbackCoachMissionDto coachMission = buildCoachMission(
                decision,
                learnerAnswer,
                revisedAnswer,
                languageCorrections
        );
        boolean completeDecision = decision.isComplete();
        List<RefinementExpressionDto> refinementExpressions = completeDecision
                ? generated.refinementExpressions()
                : List.of();
        String modelAnswer = completeDecision ? generated.modelAnswer() : null;
        String modelAnswerKo = completeDecision ? generated.modelAnswerKo() : null;
        GeneratedSections finalSections = new GeneratedSections(
                generated.strengths(),
                refinementExpressions,
                modelAnswer,
                modelAnswerKo,
                decision,
                coachMission
        );
        String targetSlot = FeedbackSlotCatalog.targetSlotForUi(decision);
        int diagnosedCount = resolution.languageCorrections().size();
        FeedbackCoachMoveDto coachMove = coachMission == null ? null : coachMission.toCoachMove(targetSlot,
                languageMission ? diagnosedCount - visible.size() : null,
                decision.missionKind() == MissionKind.SLOT ? diagnosedCount : null);
        boolean clearInput = decision.missionKind() == MissionKind.TASK_RESET
                || diagnosis.structureAssessment().status() == StructureStatus.FRAGMENT
                || visible.stream().anyMatch(row -> row.step().kind() == LanguageIssueKind.STRUCTURE);
        FeedbackRewriteWorkspaceDto rewriteWorkspace = coachMission == null
                ? null
                : coachMission.toRewriteWorkspace(learnerAnswer, clearInput);
        boolean complete = decision.isComplete();
        String completionMessage = complete ? "좋아요. 이 답변은 여기까지 완성됐어요." : null;
        String summary = firstNonBlank(
                generated.strengths().stream().findFirst().orElse(null),
                coachMission == null ? null : coachMission.title(),
                complete ? completionMessage : "한 가지만 더 다듬어 볼게요."
        );
        FeedbackUiDto ui = new FeedbackUiDto(null, List.of(), null, null);
        FeedbackCoachMoveDto enrichment = complete && decision.enrichment() != null
                ? decision.enrichment().support()
                .toCoachMission(ENRICHMENT_MISSION_TYPE)
                .toCoachMove(decision.enrichment().slot())
                : null;
        List<FeedbackLanguageCorrectionDto> minorTips = complete && !resolution.languageCorrections().isEmpty()
                ? buildLanguageCorrections(FocusedLanguageRevision.select(
                        learnerAnswer,
                        resolution,
                        tags,
                        profile == null ? List.of() : profile.chronicWeakTags(),
                        MINOR_TIPS_LIMIT
                ).corrections().stream()
                        .filter(correction -> correction.step().kind() == LanguageIssueKind.GRAMMAR_LOCAL)
                        .toList())
                : List.of();
        FeedbackCompletionDto completion = enrichment == null && minorTips.isEmpty()
                ? null
                : new FeedbackCompletionDto(null, null, null, null, enrichment, minorTips);

        // 학습자 답의 해석은 완료 여부와 관계없이 매 차수에 싣는다. 비어 있으면 화면이 해석 줄을 숨긴다.
        FeedbackResponseDto response = new FeedbackResponseDto(
                prompt == null ? null : prompt.id(),
                internalSessionId,
                Math.max(1, attemptIndex),
                complete,
                completionMessage,
                summary,
                generated.strengths(),
                corrections,
                inlineFeedback,
                grammarFeedback,
                revisedAnswer,
                refinementExpressions,
                modelAnswer,
                modelAnswerKo,
                coachMission == null ? null : coachMission.instructionKo(),
                ui,
                null,
                coachMove,
                rewriteWorkspace,
                completion,
                null
        ).withAnswerKo(generated.answerKo());
        return new AssembledFeedback(response, diagnosis, finalSections,
                LearningEvidence.question(prompt == null ? null : prompt.taskMeta(), resolution, tags, visible));
    }

    private FeedbackCoachMissionDto buildCoachMission(
            MissionDecision decision,
            String learnerAnswer,
            String revisedAnswer,
            List<FeedbackLanguageCorrectionDto> languageCorrections
    ) {
        if (decision.missionKind() == MissionKind.SLOT || decision.missionKind() == MissionKind.TASK_RESET) {
            SlotFeedbackSupport support = supportFor(decision, decision.chosenSlot());
            return support == null ? null : support.toCoachMission(decision.missionKind().name());
        }
        if (decision.missionKind() == MissionKind.LANGUAGE_FIX) {
            int correctionCount = languageCorrections.size();
            String title = correctionCount == 1
                    ? "문장 한 곳 바로잡기"
                    : "문장 " + correctionCount + "곳 바로잡기";
            return new FeedbackCoachMissionDto(
                    "LANGUAGE_FIX",
                    title,
                    learnerAnswer,
                    revisedAnswer,
                    null,
                    "위 교정들을 반영해 문장 전체를 다시 써 보세요.",
                    revisedAnswer,
                    null,
                    List.of(),
                    revisedAnswer,
                    "표시된 교정이 모두 문장에 반영되면 돼요.",
                    languageCorrections
            );
        }
        return null;
    }

    private SlotFeedbackSupport supportFor(MissionDecision decision, String slot) {
        if (slot == null || !slot.equals(decision.chosenSlot())) {
            return null;
        }
        return decision.chosenSupport();
    }

    private List<FeedbackLanguageCorrectionDto> buildLanguageCorrections(
            List<ValidatedLanguageCorrection> validatedCorrections
    ) {
        return validatedCorrections.stream()
                .map(correction -> new FeedbackLanguageCorrectionDto(
                        correction.step().kind().name(),
                        displayLabel(correction.step().kind()),
                        correction.displayBefore(),
                        correction.displayAfter(),
                        correction.step().reasonKo()
                ))
                .toList();
    }

    private String displayLabel(LanguageIssueKind kind) {
        return switch (kind) {
            case STRUCTURE -> "문장 구조";
            case GRAMMAR_BLOCKING -> "핵심 교정";
            case GRAMMAR_LOCAL -> "세부 교정";
        };
    }

    private String firstNonBlank(String... values) {
        for (String value : values) {
            if (value != null && !value.isBlank()) {
                return value.trim();
            }
        }
        return null;
    }
}

record AssembledFeedback(
        FeedbackResponseDto response,
        FeedbackDiagnosisResult diagnosis,
        GeneratedSections sections,
        LearningEvidence evidence
) {
}
