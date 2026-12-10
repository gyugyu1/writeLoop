package com.writeloop.service;

import com.writeloop.dto.FeedbackCoachMoveDto;
import com.writeloop.dto.FeedbackSuggestedPhraseDto;
import com.writeloop.dto.PromptDto;
import com.writeloop.dto.PromptTaskMetaDto;
import com.writeloop.dto.RefinementExpressionDto;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class CanonicalFeedbackAssemblerTest {

    private final CanonicalFeedbackAssembler assembler = new CanonicalFeedbackAssembler();

    @Test
    void backendChoosesMissingSlotAndDropsTheCompletionOnlyModelAnswer() {
        SlotFeedbackSupport reasonSupport = support();
        CanonicalLlmOutput output = output(
                diagnosis("I take a walk.", StructureStatus.COMPLETE, List.of()),
                "I usually take a walk after work because it helps me relax.",
                List.of(),
                Map.of(
                        "ACTION", new SlotAssessmentValue("take a walk", SlotAssessmentStatus.SATISFIED),
                        "REASON", new SlotAssessmentValue(null, SlotAssessmentStatus.MISSING)
                ),
                new MissionSupport("REASON", reasonSupport)
        );

        AssembledFeedback assembled = assembler.assemble(
                "internal",
                requiredReasonPrompt(),
                "I take a walk.",
                1,
                output
        );

        assertThat(assembled.evidence().errors()).containsOnlyKeys(LearningTag.REASON_SUPPORT);
        assertThat(assembled.evidence().eligible()).contains(LearningTag.TASK_REQUIREMENT);
        assertThat(assembled.sections().missionDecision().missionKind()).isEqualTo(MissionKind.SLOT);
        assertThat(assembled.sections().missionDecision().chosenSlot()).isEqualTo("REASON");
        assertThat(assembled.response().loopComplete()).isFalse();
        assertThat(assembled.response().coachMove().targetSlot()).isEqualTo("REASON");
        assertThat(assembled.response().modelAnswer()).isNullOrEmpty();
        assertThat(assembled.response().modelAnswerKo()).isNullOrEmpty();
    }

    @Test
    void learnerAnswerTranslationIsKeptEvenWhenTheAnswerIsNotComplete() {
        CanonicalLlmOutput output = new CanonicalLlmOutput(
                diagnosis("I take a walk.", StructureStatus.COMPLETE, List.of()),
                new GeneratedContent(
                        List.of(),
                        List.of(),
                        "I usually take a walk after work because it helps me relax.",
                        "Reference translation",
                        "저는 산책해요."
                ),
                new SlotAssessments(
                        Map.of(
                                "ACTION", new SlotAssessmentValue("take a walk", SlotAssessmentStatus.SATISFIED),
                                "REASON", new SlotAssessmentValue(null, SlotAssessmentStatus.MISSING)
                        ),
                        new MissionSupport("REASON", support()),
                        null
                )
        );

        AssembledFeedback assembled = assembler.assemble(
                "internal",
                requiredReasonPrompt(),
                "I take a walk.",
                2,
                output
        );

        assertThat(assembled.response().loopComplete()).isFalse();
        assertThat(assembled.response().modelAnswerKo()).isNull();
        assertThat(assembled.response().answerKo()).isEqualTo("저는 산책해요.");
    }

    @Test
    void backendUsesFullRevisedAnswerAndDerivesOneCorrectionPerDiffSpan() {
        CanonicalLlmOutput output = output(
                diagnosis(
                        "I go home.",
                        StructureStatus.COMPLETE,
                        List.of(languageStep(
                                LanguageIssueKind.GRAMMAR_LOCAL,
                                "I go home."
                        ))
                ),
                "I go home after work.",
                List.of(),
                Map.of("ACTION", new SlotAssessmentValue("goes home", SlotAssessmentStatus.SATISFIED))
        );

        AssembledFeedback assembled = assembler.assemble(
                "internal",
                grammarPrompt(),
                "I goes home.",
                1,
                output
        );

        assertThat(assembled.sections().missionDecision().missionKind()).isEqualTo(MissionKind.LANGUAGE_FIX);
        for (var tag : List.of("SUBJECT_VERB_AGREEMENT", "UNKNOWN", "TASK_REQUIREMENT", "SENTENCE_CORE")) {
            var tagged = new CanonicalLlmOutput(output.diagnosis(), output.content(), output.slotAssessments(), List.of(tag));
            var result = assembler.assemble("internal", grammarPrompt(), "I goes home.", 1, tagged);
            assertThat(result.response()).isEqualTo(assembled.response());
            assertThat(FeedbackResponseAssembler.buildVisibleFeedback(result.response()))
                    .isEqualTo(FeedbackResponseAssembler.buildVisibleFeedback(assembled.response()));
            if ("SUBJECT_VERB_AGREEMENT".equals(tag)) {
                assertThat(result.evidence().errors()).containsOnlyKeys(LearningTag.SUBJECT_VERB_AGREEMENT);
            } else {
                assertThat(result.evidence().errors()).isEmpty();
                assertThat(result.evidence().eligible()).containsExactly(LearningTag.TASK_REQUIREMENT);
            }
        }
        assertThat(assembled.response().revisedAnswer()).isEqualTo("I go home.");
        assertThat(assembled.response().grammarFeedback()).singleElement()
                .satisfies(item -> {
                    assertThat(item.originalText()).isEqualTo("goes");
                    assertThat(item.revisedText()).isEqualTo("go");
                });
    }

    @Test
    void repeatedTextDoesNotNeedAUniqueSubstringMatch() {
        String answer = "I drink makgeolli, and I enjoy makgeolli.";
        String revised = "I drink makgeolli, and I enjoy Makgeolli.";
        CanonicalLlmOutput output = output(
                diagnosis(
                        revised,
                        StructureStatus.COMPLETE,
                        List.of(languageStep(
                                LanguageIssueKind.GRAMMAR_LOCAL,
                                revised
                        ))
                ),
                revised,
                List.of(),
                Map.of("ACTION", new SlotAssessmentValue("drink makgeolli", SlotAssessmentStatus.SATISFIED))
        );

        AssembledFeedback assembled = assembler.assemble(
                "internal",
                grammarPrompt(),
                answer,
                1,
                output
        );

        assertThat(assembled.response().revisedAnswer()).isEqualTo(revised);
        assertThat(assembled.response().coachMove().languageCorrections()).singleElement()
                .satisfies(correction -> {
                    assertThat(correction.before()).isEqualTo("makgeolli.");
                    assertThat(correction.after()).isEqualTo("Makgeolli.");
                });
    }

    @Test
    void languageCorrectionsArePairedInSourceOrderThenSortedForDisplay() {
        String answer = "After work, go home because work no today, and she eat rice.";
        String revised = "After work, I go home because I do not work today, and she eats rice.";
        CanonicalLlmOutput output = output(
                diagnosis(
                        revised,
                        StructureStatus.FRAGMENT,
                        List.of(
                                languageStep(
                                        LanguageIssueKind.STRUCTURE,
                                        "After work, I go home because work no today, and she eat rice."
                                ),
                                languageStep(
                                        LanguageIssueKind.GRAMMAR_BLOCKING,
                                        "After work, I go home because I do not work today, and she eat rice."
                                ),
                                languageStep(
                                        LanguageIssueKind.GRAMMAR_LOCAL,
                                        revised
                                )
                        )
                ),
                revised,
                List.of(),
                Map.of("ACTION", new SlotAssessmentValue("go home", SlotAssessmentStatus.SATISFIED))
        );

        AssembledFeedback assembled = assembler.assemble(
                "internal",
                grammarPrompt(),
                answer,
                1,
                output
        );

        assertThat(assembled.response().coachMove().languageCorrections())
                .extracting("kind")
                .containsExactly("STRUCTURE", "GRAMMAR_BLOCKING", "GRAMMAR_LOCAL");
        assertThat(assembled.response().revisedAnswer()).isEqualTo(revised);
    }

    @Test
    void languageFixPreservesMoreThanFourValidatedCorrections() {
        String answer = "i keep hav anchor appl bridge banan middle eat later thre near pear.";
        String revised = "I keep have anchor apple bridge bananas middle eats later three near pears.";
        List<LanguageRevisionStep> revisionSteps = List.of(
                languageStep(
                        LanguageIssueKind.GRAMMAR_LOCAL,
                        "I keep hav anchor appl bridge banan middle eat later thre near pear."
                ),
                languageStep(
                        LanguageIssueKind.GRAMMAR_LOCAL,
                        "I keep have anchor appl bridge banan middle eat later thre near pear."
                ),
                languageStep(
                        LanguageIssueKind.GRAMMAR_LOCAL,
                        "I keep have anchor apple bridge banan middle eat later thre near pear."
                ),
                languageStep(
                        LanguageIssueKind.GRAMMAR_LOCAL,
                        "I keep have anchor apple bridge bananas middle eat later thre near pear."
                ),
                languageStep(
                        LanguageIssueKind.GRAMMAR_LOCAL,
                        "I keep have anchor apple bridge bananas middle eats later thre near pear."
                ),
                languageStep(
                        LanguageIssueKind.GRAMMAR_LOCAL,
                        "I keep have anchor apple bridge bananas middle eats later three near pear."
                ),
                languageStep(
                        LanguageIssueKind.GRAMMAR_LOCAL,
                        revised
                )
        );
        CanonicalLlmOutput output = output(
                diagnosis(revised, StructureStatus.COMPLETE, revisionSteps),
                revised,
                List.of(),
                Map.of("ACTION", new SlotAssessmentValue("eat later", SlotAssessmentStatus.SATISFIED))
        );

        AssembledFeedback assembled = assembler.assemble(
                "internal",
                grammarPrompt(),
                answer,
                1,
                output
        );

        assertThat(assembled.response().coachMove().languageCorrections()).hasSize(7);
        assertThat(assembled.response().revisedAnswer()).isEqualTo(revised);
    }

    @Test
    void requiredSlotMissionDoesNotExposeAHiddenLocalGrammarRevision() {
        CanonicalLlmOutput output = output(
                diagnosis(
                        "I go home.",
                        StructureStatus.COMPLETE,
                        List.of(languageStep(
                                LanguageIssueKind.GRAMMAR_LOCAL,
                                "I go home."
                        ))
                ),
                "I go home because I need to rest.",
                List.of(),
                Map.of(
                        "ACTION", new SlotAssessmentValue("goes home", SlotAssessmentStatus.SATISFIED),
                        "REASON", new SlotAssessmentValue(null, SlotAssessmentStatus.MISSING)
                ),
                new MissionSupport("REASON", support())
        );

        AssembledFeedback assembled = assembler.assemble(
                "internal",
                requiredReasonPrompt(),
                "I goes home.",
                1,
                output
        );

        assertThat(assembled.sections().missionDecision().missionKind()).isEqualTo(MissionKind.SLOT);
        assertThat(assembled.response().revisedAnswer()).isNull();
        assertThat(assembled.response().grammarFeedback()).isEmpty();
        assertThat(assembled.response().coachMove().languageCorrections()).isEmpty();
    }

    @Test
    void optionalNaturalnessRefinementDoesNotBlockCompletion() {
        RefinementExpressionDto refinement = new RefinementExpressionDto(
                "practice having a five-minute conversation",
                "원문도 맞고, 이렇게도 말할 수 있어요.",
                "I practice having a five-minute conversation every evening.",
                "5분 동안 대화하는 연습을 하다"
        );
        RefinementExpressionDto secondRefinement = new RefinementExpressionDto(
                "make it a habit",
                "습관이라는 점을 드러낼 수 있어요.",
                "I make it a habit to practice a five-minute conversation every evening.",
                "습관으로 삼다"
        );
        String answer = "I practice a five-minute conversation every evening.";
        CanonicalLlmOutput output = output(
                diagnosis(answer, StructureStatus.COMPLETE, List.of()),
                answer,
                List.of(refinement, secondRefinement),
                Map.of(
                        "ACTION",
                        new SlotAssessmentValue("practice a five-minute conversation", SlotAssessmentStatus.SATISFIED)
                )
        );

        AssembledFeedback assembled = assembler.assemble(
                "internal",
                grammarPrompt(),
                answer,
                1,
                output
        );

        assertThat(assembled.sections().missionDecision().missionKind()).isEqualTo(MissionKind.COMPLETE);
        assertThat(assembled.response().loopComplete()).isTrue();
        assertThat(assembled.response().refinementExpressions()).containsExactly(refinement, secondRefinement);
    }

    private CanonicalLlmOutput output(
            FeedbackDiagnosisResult diagnosis,
            String modelAnswer,
            List<RefinementExpressionDto> refinements,
            Map<String, SlotAssessmentValue> slotAssessments
    ) {
        return output(diagnosis, modelAnswer, refinements, slotAssessments, null, null);
    }

    private CanonicalLlmOutput output(
            FeedbackDiagnosisResult diagnosis,
            String modelAnswer,
            List<RefinementExpressionDto> refinements,
            Map<String, SlotAssessmentValue> slotAssessments,
            MissionSupport missionSupport
    ) {
        return output(diagnosis, modelAnswer, refinements, slotAssessments, missionSupport, null);
    }

    private CanonicalLlmOutput output(
            FeedbackDiagnosisResult diagnosis,
            String modelAnswer,
            List<RefinementExpressionDto> refinements,
            Map<String, SlotAssessmentValue> slotAssessments,
            MissionSupport missionSupport,
            MissionSupport enrichmentSupport
    ) {
        return new CanonicalLlmOutput(
                diagnosis,
                new GeneratedContent(
                        List.of(),
                        refinements,
                        modelAnswer,
                        "Reference translation"
                ),
                new SlotAssessments(slotAssessments, missionSupport, enrichmentSupport)
        );
    }

    private FeedbackDiagnosisResult diagnosis(
            String revisedAnswer,
            StructureStatus structureStatus,
            List<LanguageRevisionStep> revisionSteps
    ) {
        return new FeedbackDiagnosisResult(
                new TopicAssessment(TopicRelevance.ON_TOPIC, "Relevant answer"),
                new StructureAssessment(structureStatus),
                new LanguageAssessment(revisionSteps)
        );
    }

    private LanguageRevisionStep languageStep(
            LanguageIssueKind kind,
            String answerAfter
    ) {
        return new LanguageRevisionStep(
                kind,
                answerAfter,
                "이 변경이 필요한 이유예요."
        );
    }

    private SlotFeedbackSupport support() {
        return new SlotFeedbackSupport(
                "이유를 더해 보세요",
                "구체적인 이유가 필요해요.",
                "실제 경험에서 이유 하나를 더하세요.",
                "I take a walk because ____.",
                "나는 ____ 때문에 산책해요.",
                List.of(
                        new FeedbackSuggestedPhraseDto("it helps me relax", "긴장을 풀어 줘요"),
                        new FeedbackSuggestedPhraseDto("I need fresh air", "신선한 공기가 필요해요")
                )
        );
    }

    private PromptDto grammarPrompt() {
        return new PromptDto(
                "prompt-2",
                "Daily life",
                "Daily life",
                "Routine",
                "A",
                "What do you do after work?",
                "퇴근 후 무엇을 하나요?",
                "",
                null,
                new PromptTaskMetaDto("ROUTINE", List.of("ACTION"), List.of(), null, null, 0)
        );
    }

    @Test
    void completeAnswerCarriesOneEnrichmentSuggestionInTheCompletion() {
        CanonicalLlmOutput output = output(
                diagnosis("I take a walk after dinner.", StructureStatus.COMPLETE, List.of()),
                "I usually take a walk in the park after dinner.",
                List.of(
                        new RefinementExpressionDto(
                                "take a stroll",
                                "산책을 조금 더 여유 있게 표현할 수 있어요.",
                                "I like to take a stroll after dinner.",
                                "산책하다"
                        ),
                        new RefinementExpressionDto(
                                "get some fresh air",
                                "산책하는 이유를 자연스럽게 덧붙일 수 있어요.",
                                "I take a walk after dinner to get some fresh air.",
                                "바람을 쐬다"
                        )
                ),
                Map.of(
                        "ACTION", new SlotAssessmentValue("take a walk", SlotAssessmentStatus.SATISFIED),
                        "PLACE", new SlotAssessmentValue(null, SlotAssessmentStatus.MISSING)
                ),
                null,
                new MissionSupport("PLACE", new SlotFeedbackSupport(
                        "장소를 넣어 더 풍부하게 써 보세요",
                        "어디에서 산책하는지 넣으면 장면이 더 또렷해져요.",
                        "산책하는 장소를 한 곳 덧붙여 보세요.",
                        "I take a walk ____ after dinner.",
                        "저는 저녁 식사 후에 ____에서 산책해요.",
                        List.of(
                                new FeedbackSuggestedPhraseDto("in the park", "공원에서"),
                                new FeedbackSuggestedPhraseDto("around my neighborhood", "동네 주변을")
                        )
                ))
        );

        AssembledFeedback assembled = assembler.assemble(
                "internal",
                enrichmentPrompt(),
                "I take a walk after dinner.",
                1,
                output
        );

        assertThat(assembled.response().loopComplete()).isTrue();
        assertThat(assembled.response().coachMove()).isNull();
        FeedbackCoachMoveDto enrichment = assembled.response().completion().enrichment();
        assertThat(enrichment.focusType()).isEqualTo("ENRICHMENT");
        assertThat(enrichment.targetSlot()).isEqualTo("PLACE");
        assertThat(enrichment.focus()).isEqualTo("장소를 넣어 더 풍부하게 써 보세요");
        assertThat(enrichment.skeletonEn()).isEqualTo("I take a walk ____ after dinner.");
        assertThat(enrichment.suggestedPhrases()).hasSize(2);
    }

    private PromptDto enrichmentPrompt() {
        return new PromptDto(
                "prompt-4",
                "Daily life",
                "Daily life",
                "Routine",
                "A",
                "What do you usually do after dinner?",
                "저녁 식사 후에 보통 무엇을 하나요?",
                "",
                null,
                new PromptTaskMetaDto("ROUTINE", List.of("ACTION"), List.of("PLACE"), null, null, 0)
        );
    }

    private PromptDto requiredReasonPrompt() {
        return new PromptDto(
                "prompt-3",
                "Daily life",
                "Daily life",
                "Routine",
                "A",
                "What do you do after work, and why?",
                "퇴근 후 무엇을 하고, 왜 그렇게 하나요?",
                "",
                null,
                new PromptTaskMetaDto(
                        "ROUTINE",
                        List.of("ACTION", "REASON"),
                        List.of(),
                        null,
                        null,
                        0
                )
        );
    }
}
