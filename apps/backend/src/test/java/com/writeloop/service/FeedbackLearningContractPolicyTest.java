package com.writeloop.service;

import com.writeloop.dto.FeedbackSuggestedPhraseDto;
import com.writeloop.dto.PromptDto;
import com.writeloop.dto.PromptSlotContractDto;
import com.writeloop.dto.PromptTaskMetaDto;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class FeedbackLearningContractPolicyTest {

    private final FeedbackLearningContractPolicy policy = new FeedbackLearningContractPolicy();

    @Test
    void promptContractCombinesCommonDefinitionWithQuestionSpecificEnglishMetadata() {
        Map<String, Object> contract = policy.promptContract(prompt(List.of("ACTION"), List.of(), 0));

        assertThat(contract).containsEntry("requiredSlots", List.of("ACTION"));
        @SuppressWarnings("unchecked")
        Map<String, Map<String, String>> slots =
                (Map<String, Map<String, String>>) contract.get("slotContracts");
        assertThat(slots.get("ACTION"))
                .containsKeys("definition", "semanticRole", "satisfiedWhen");
    }

    @Test
    void promptContractRejectsMissingQuestionSpecificSlotMetadata() {
        PromptDto prompt = new PromptDto(
                "missing-contract",
                "Daily life",
                "Daily life",
                "Routine",
                "A",
                "What do you do?",
                "무엇을 하나요?",
                "",
                null,
                new PromptTaskMetaDto(
                        "ROUTINE",
                        List.of("ACTION"),
                        List.of(),
                        "PRESENT_SIMPLE",
                        "FIRST_PERSON",
                        0,
                        Map.of()
                )
        );

        assertThatThrownBy(() -> policy.promptContract(prompt))
                .isInstanceOf(FeedbackContractException.class)
                .hasMessageContaining("slot contracts");
    }

    @Test
    void choosesOffTopicResetBeforeSlots() {
        String answer = "I like baseball.";
        FeedbackDiagnosisResult diagnosis = diagnosis(
                TopicRelevance.OFF_TOPIC,
                StructureStatus.COMPLETE,
                answer,
                List.of()
        );

        MissionDecision decision = policy.resolve(
                prompt(List.of("ACTION"), List.of("REASON"), 1),
                answer,
                diagnosis,
                assessment(missing("ACTION"), missing("REASON"))
        );

        assertThat(decision.missionKind()).isEqualTo(MissionKind.TASK_RESET);
    }

    @Test
    void rejectsOffTopicDiagnosisThatChangesTheAnswer() {
        FeedbackDiagnosisResult diagnosis = diagnosis(
                TopicRelevance.OFF_TOPIC,
                StructureStatus.COMPLETE,
                "I enjoy baseball.",
                List.of(step(LanguageIssueKind.GRAMMAR_LOCAL, "I enjoy baseball."))
        );

        assertThatThrownBy(() -> policy.resolve(
                prompt(List.of("ACTION"), List.of(), 0),
                "I like baseball.",
                diagnosis,
                assessment(missing("ACTION"))
        ))
                .isInstanceOf(FeedbackContractException.class)
                .hasMessageContaining("OFF_TOPIC");
    }

    @Test
    void acceptsOneRevisionStepThatContainsSeveralLowLevelDiffSpans() {
        String answer = "i take phill to stay focus.";
        FeedbackDiagnosisResult diagnosis = diagnosis(
                TopicRelevance.ON_TOPIC,
                StructureStatus.COMPLETE,
                "I take a pill to stay focused.",
                List.of(step(LanguageIssueKind.GRAMMAR_LOCAL, "I take a pill to stay focused."))
        );

        LearningContractResolution resolution = policy.resolveContract(
                prompt(List.of("ACTION"), List.of(), 0),
                answer,
                diagnosis,
                assessment(satisfied("ACTION", "take phill"))
        );

        assertThat(resolution.languageCorrections()).singleElement()
                .satisfies(correction -> {
                    assertThat(correction.edit().originalText())
                            .isEqualTo("i take phill to stay focus.");
                    assertThat(correction.edit().revisedText())
                            .isEqualTo("I take a pill to stay focused.");
                });
    }

    @Test
    void acceptsCumulativeRevisionStepsInSourceOrder() {
        String answer = "i take phill to stay focus.";
        FeedbackDiagnosisResult diagnosis = diagnosis(
                TopicRelevance.ON_TOPIC,
                StructureStatus.COMPLETE,
                "I take a pill to stay focused.",
                List.of(
                        patch("i take", "I take"),
                        patch("phill", "a pill"),
                        patch("stay focus", "stay focused")
                )
        );

        LearningContractResolution resolution = policy.resolveContract(
                prompt(List.of("ACTION"), List.of(), 0),
                answer,
                diagnosis,
                assessment(satisfied("ACTION", "take phill"))
        );

        assertThat(resolution.languageCorrections()).hasSize(3);
        assertThat(resolution.languageCorrections())
                .extracting(correction -> correction.edit().sourceStart())
                .isSorted();
        assertThat(resolution.revisedAnswer()).isEqualTo("I take a pill to stay focused.");
    }

    @Test
    void repeatedWordsDoNotMakeARevisionAmbiguous() {
        String answer = "I drink makgeolli, and I enjoy makgeolli.";
        String revised = "I drink makgeolli, and I enjoy Makgeolli.";
        FeedbackDiagnosisResult diagnosis = diagnosis(
                TopicRelevance.ON_TOPIC,
                StructureStatus.COMPLETE,
                revised,
                List.of(patch("enjoy makgeolli", "enjoy Makgeolli"))
        );

        LearningContractResolution resolution = policy.resolveContract(
                prompt(List.of("ACTION"), List.of(), 0),
                answer,
                diagnosis,
                assessment(satisfied("ACTION", "drink makgeolli"))
        );

        assertThat(resolution.languageCorrections()).singleElement()
                .satisfies(correction -> assertThat(correction.edit().sourceStart()).isGreaterThan(20));
    }

    @Test
    void acceptsLanguageStepsThatMoveBackwardsWithinTheSameKindWhenCorrectionsArePreserved() {
        String answer = "i go hom.";
        FeedbackDiagnosisResult diagnosis = diagnosis(
                TopicRelevance.ON_TOPIC,
                StructureStatus.COMPLETE,
                "I go home.",
                List.of(
                        step(LanguageIssueKind.GRAMMAR_LOCAL, "i go home."),
                        step(LanguageIssueKind.GRAMMAR_LOCAL, "I go home.")
                )
        );

        LearningContractResolution resolution = policy.resolveContract(
                prompt(List.of("ACTION"), List.of(), 0),
                answer,
                diagnosis,
                assessment(satisfied("ACTION", "go"))
        );

        assertThat(resolution.revisedAnswer()).isEqualTo("I go home.");
        assertThat(resolution.languageCorrections()).hasSize(2);
        assertThat(resolution.languageCorrections().get(0).edit().sourceStart())
                .isGreaterThan(resolution.languageCorrections().get(1).edit().sourceStart());
    }

    @Test
    void acceptsRainyDayCorrectionsAroundEarlierStructureAndGrammarRepairs() {
        String answer = "I like to drink makgeolli on rainy Day. "
                + "Because it is korea traditional to drink makgeolli on rainy Day.";
        String structureRevision = "I like to drink makgeolli on rainy Day "
                + "because it is korea traditional to drink makgeolli on rainy Day.";
        String traditionRevision = "I like to drink makgeolli on rainy Day "
                + "because it is a Korean tradition to drink makgeolli on rainy Day.";
        String finalRevision = "I like to drink makgeolli on rainy days "
                + "because it is a Korean tradition to drink makgeolli on rainy days.";
        FeedbackDiagnosisResult diagnosis = diagnosis(
                TopicRelevance.ON_TOPIC,
                StructureStatus.FRAGMENT,
                finalRevision,
                List.of(
                        step(LanguageIssueKind.STRUCTURE, structureRevision),
                        step(LanguageIssueKind.GRAMMAR_LOCAL, traditionRevision),
                        step(LanguageIssueKind.GRAMMAR_LOCAL, finalRevision)
                )
        );

        LearningContractResolution resolution = policy.resolveContract(
                prompt(List.of("ACTION"), List.of(), 0),
                answer,
                diagnosis,
                assessment(satisfied("ACTION", "drink makgeolli"))
        );

        assertThat(resolution.revisedAnswer()).isEqualTo(finalRevision);
        assertThat(resolution.languageCorrections()).hasSize(3);
    }

    @Test
    void rejectsLaterLanguageStepThatChangesAnEarlierCorrection() {
        String answer = "I bad home.";
        FeedbackDiagnosisResult diagnosis = diagnosis(
                TopicRelevance.ON_TOPIC,
                StructureStatus.COMPLETE,
                "I went home.",
                List.of(
                        new LanguageRevisionStep(LanguageIssueKind.GRAMMAR_BLOCKING, "bad", "go", null, "동사를 고쳐요."),
                        patch("go", "went")
                )
        );

        assertThatThrownBy(() -> policy.resolve(
                prompt(List.of("ACTION"), List.of(), 0),
                answer,
                diagnosis,
                assessment(satisfied("ACTION", "bad home"))
        ))
                .isInstanceOfSatisfying(FeedbackContractException.class, exception -> {
                    assertThat(exception.retryable()).isTrue();
                    assertThat(exception).hasMessageContaining("earlier step");
                });
    }

    @Test
    void rejectsLanguageStepsThatReverseTheKindPriority() {
        String answer = "i work no today.";
        FeedbackDiagnosisResult diagnosis = diagnosis(
                TopicRelevance.ON_TOPIC,
                StructureStatus.COMPLETE,
                "I do not work today.",
                List.of(
                        step(LanguageIssueKind.GRAMMAR_LOCAL, "I work no today."),
                        step(LanguageIssueKind.GRAMMAR_BLOCKING, "I do not work today.")
                )
        );

        assertThatThrownBy(() -> policy.resolve(
                prompt(List.of("ACTION"), List.of(), 0),
                answer,
                diagnosis,
                assessment(satisfied("ACTION", "work no"))
        ))
                .isInstanceOfSatisfying(FeedbackContractException.class, exception -> {
                    assertThat(exception.retryable()).isTrue();
                    assertThat(exception).hasMessageContaining("ordered STRUCTURE");
                });
    }

    @Test
    void blockingGrammarPreemptsMissingRequiredSlot() {
        String answer = "I work no today.";
        FeedbackDiagnosisResult diagnosis = diagnosis(
                TopicRelevance.ON_TOPIC,
                StructureStatus.COMPLETE,
                "I do not work today.",
                List.of(step(LanguageIssueKind.GRAMMAR_BLOCKING, "I do not work today."))
        );

        MissionDecision decision = policy.resolve(
                prompt(List.of("ACTION", "REASON"), List.of(), 0),
                answer,
                diagnosis,
                assessment(satisfied("ACTION", "work no"), missing("REASON"))
        );

        assertThat(decision.missionKind()).isEqualTo(MissionKind.LANGUAGE_FIX);
    }

    @Test
    void fragmentRequiresAStructureIssueAndPreemptsGrammarAndSlots() {
        String answer = "After work, noodles.";
        FeedbackDiagnosisResult diagnosis = diagnosis(
                TopicRelevance.ON_TOPIC,
                StructureStatus.FRAGMENT,
                "After work, I eat noodles.",
                List.of(step(LanguageIssueKind.STRUCTURE, "After work, I eat noodles."))
        );

        MissionDecision decision = policy.resolve(
                prompt(List.of("ACTION", "REASON"), List.of(), 0),
                answer,
                diagnosis,
                assessment(satisfied("ACTION", "noodles"), missing("REASON"))
        );

        assertThat(decision.missionKind()).isEqualTo(MissionKind.LANGUAGE_FIX);
    }

    @Test
    void rejectsFragmentWithoutAStructureIssue() {
        FeedbackDiagnosisResult diagnosis = diagnosis(
                TopicRelevance.ON_TOPIC,
                StructureStatus.FRAGMENT,
                "I eat noodles.",
                List.of(step(LanguageIssueKind.GRAMMAR_LOCAL, "I eat noodles."))
        );

        assertThatThrownBy(() -> policy.resolve(
                prompt(List.of("ACTION"), List.of(), 0),
                "Eat noodles.",
                diagnosis,
                assessment(satisfied("ACTION", "Eat noodles"))
        ))
                .isInstanceOf(FeedbackContractException.class)
                .hasMessageContaining("STRUCTURE");
    }

    @Test
    void rejectsCompleteAssessmentWithAStructureIssue() {
        FeedbackDiagnosisResult diagnosis = diagnosis(
                TopicRelevance.ON_TOPIC,
                StructureStatus.COMPLETE,
                "I eat noodles.",
                List.of(step(LanguageIssueKind.STRUCTURE, "I eat noodles."))
        );

        assertThatThrownBy(() -> policy.resolve(
                prompt(List.of("ACTION"), List.of(), 0),
                "Eat noodles.",
                diagnosis,
                assessment(satisfied("ACTION", "Eat noodles"))
        ))
                .isInstanceOf(FeedbackContractException.class)
                .hasMessageContaining("COMPLETE");
    }

    @Test
    void missingRequiredSlotPreemptsLocalGrammar() {
        FeedbackDiagnosisResult diagnosis = diagnosis(
                TopicRelevance.ON_TOPIC,
                StructureStatus.COMPLETE,
                "I go home.",
                List.of(step(LanguageIssueKind.GRAMMAR_LOCAL, "I go home."))
        );

        MissionDecision decision = policy.resolve(
                prompt(List.of("ACTION", "REASON"), List.of(), 0),
                "I goes home.",
                diagnosis,
                assessment(satisfied("ACTION", "goes home"), missing("REASON"))
        );

        assertThat(decision.missionKind()).isEqualTo(MissionKind.SLOT);
        assertThat(decision.chosenSlot()).isEqualTo("REASON");
    }

    @Test
    void localGrammarRunsAfterRequiredSlotsAreSatisfied() {
        FeedbackDiagnosisResult diagnosis = diagnosis(
                TopicRelevance.ON_TOPIC,
                StructureStatus.COMPLETE,
                "I go home because I am tired.",
                List.of(step(
                        LanguageIssueKind.GRAMMAR_LOCAL,
                        "I go home because I am tired."
                ))
        );

        MissionDecision decision = policy.resolve(
                prompt(List.of("ACTION", "REASON"), List.of(), 0),
                "I goes home because I am tired.",
                diagnosis,
                assessment(
                        satisfied("ACTION", "goes home"),
                        satisfied("REASON", "because I am tired")
                )
        );

        assertThat(decision.missionKind()).isEqualTo(MissionKind.LANGUAGE_FIX);
    }

    @Test
    void acceptsUpToTwentyFiveLanguageCorrections() {
        RevisionCase revisionCase = revisionCase(25);
        FeedbackDiagnosisResult diagnosis = diagnosis(
                TopicRelevance.ON_TOPIC,
                StructureStatus.COMPLETE,
                revisionCase.revised(),
                revisionCase.steps()
        );

        LearningContractResolution resolution = policy.resolveContract(
                prompt(List.of("ACTION"), List.of(), 0),
                revisionCase.original(),
                diagnosis,
                assessment(satisfied("ACTION", "item0"))
        );

        assertThat(resolution.languageCorrections()).hasSize(25);
    }

    @Test
    void rejectsMoreThanTwentyFiveLanguageCorrections() {
        RevisionCase revisionCase = revisionCase(26);
        FeedbackDiagnosisResult diagnosis = diagnosis(
                TopicRelevance.ON_TOPIC,
                StructureStatus.COMPLETE,
                revisionCase.revised(),
                revisionCase.steps()
        );

        assertThatThrownBy(() -> policy.resolve(
                prompt(List.of("ACTION"), List.of(), 0),
                revisionCase.original(),
                diagnosis,
                assessment(satisfied("ACTION", "item0"))
        ))
                .isInstanceOf(FeedbackContractException.class)
                .hasMessageContaining("at most 25");
    }

    @Test
    void restoresSlotEvidenceFromThePositionedLanguageDiff() {
        FeedbackDiagnosisResult diagnosis = diagnosis(
                TopicRelevance.ON_TOPIC,
                StructureStatus.COMPLETE,
                "I usually wash the dishes.",
                List.of(step(
                        LanguageIssueKind.GRAMMAR_LOCAL,
                        "I usually wash the dishes."
                ))
        );

        LearningContractResolution resolution = policy.resolveContract(
                prompt(List.of("ACTION"), List.of(), 0),
                "I usually washes the dishes.",
                diagnosis,
                assessment(satisfied("ACTION", "wash the dishes"))
        );

        assertThat(resolution.decision().slotAssessments().get("ACTION").evidence())
                .isEqualTo("washes the dishes");
    }

    @Test
    void derivesGenericMissingAndSatisfiedSlotStates() {
        String answer = "I do something because it is useful.";
        MissionDecision decision = policy.resolve(
                prompt(List.of("ACTION", "REASON"), List.of("DETAIL"), 1),
                answer,
                diagnosis(TopicRelevance.ON_TOPIC, StructureStatus.COMPLETE, answer, List.of()),
                assessment(
                        generic("ACTION", "something"),
                        satisfied("REASON", "because it is useful"),
                        missing("DETAIL")
                )
        );

        assertThat(decision.slotAssessments().get("ACTION").status())
                .isEqualTo(SlotAssessmentStatus.GENERIC);
        assertThat(decision.slotAssessments().get("REASON").status())
                .isEqualTo(SlotAssessmentStatus.SATISFIED);
        assertThat(decision.slotAssessments().get("DETAIL").status())
                .isEqualTo(SlotAssessmentStatus.MISSING);
    }

    @Test
    void rejectsAssessmentWithoutAVerdict() {
        String answer = "I walk.";

        assertThatThrownBy(() -> policy.resolve(
                prompt(List.of("ACTION"), List.of(), 0),
                answer,
                diagnosis(TopicRelevance.ON_TOPIC, StructureStatus.COMPLETE, answer, List.of()),
                assessment(Map.entry("ACTION", new SlotAssessmentValue("walk", null)))
        ))
                .isInstanceOf(FeedbackContractException.class)
                .hasMessageContaining("verdict");
    }

    @Test
    void dropsEvidenceFromAMissingVerdictWithoutRetrying() {
        String answer = "I walk because it is good.";
        MissionDecision decision = policy.resolve(
                prompt(List.of("ACTION", "REASON"), List.of(), 0),
                answer,
                diagnosis(TopicRelevance.ON_TOPIC, StructureStatus.COMPLETE, answer, List.of()),
                assessment(
                        satisfied("ACTION", "walk"),
                        Map.entry("REASON", new SlotAssessmentValue("it is good", SlotAssessmentStatus.MISSING))
                )
        );

        assertThat(decision.chosenSlot()).isEqualTo("REASON");
        assertThat(decision.slotAssessments().get("REASON").evidence()).isNull();
    }

    @Test
    void rejectsMissionSupportThatTeachesADifferentSlot() {
        String answer = "I walk.";
        Map<String, SlotAssessmentValue> values = new LinkedHashMap<>();
        values.put("ACTION", new SlotAssessmentValue("walk", SlotAssessmentStatus.SATISFIED));
        values.put("REASON", new SlotAssessmentValue(null, SlotAssessmentStatus.MISSING));

        assertThatThrownBy(() -> policy.resolve(
                prompt(List.of("ACTION", "REASON"), List.of(), 0),
                answer,
                diagnosis(TopicRelevance.ON_TOPIC, StructureStatus.COMPLETE, answer, List.of()),
                new SlotAssessments(values, new MissionSupport("ACTION", support("ACTION")))
        ))
                .isInstanceOf(FeedbackContractException.class)
                .hasMessageContaining("missionSupport must teach the chosen slot REASON (returned: ACTION)");
    }

    @Test
    void rejectsASlotMissionWithoutMissionSupport() {
        String answer = "I walk.";
        Map<String, SlotAssessmentValue> values = new LinkedHashMap<>();
        values.put("ACTION", new SlotAssessmentValue("walk", SlotAssessmentStatus.SATISFIED));
        values.put("REASON", new SlotAssessmentValue(null, SlotAssessmentStatus.MISSING));

        assertThatThrownBy(() -> policy.resolve(
                prompt(List.of("ACTION", "REASON"), List.of(), 0),
                answer,
                diagnosis(TopicRelevance.ON_TOPIC, StructureStatus.COMPLETE, answer, List.of()),
                new SlotAssessments(values, null)
        ))
                .isInstanceOf(FeedbackContractException.class)
                .hasMessageContaining("(returned: none)");
    }

    @Test
    void ignoresMissionSupportWhenNoSlotMissionIsChosen() {
        String answer = "I walk.";
        Map<String, SlotAssessmentValue> values = new LinkedHashMap<>();
        values.put("ACTION", new SlotAssessmentValue("walk", SlotAssessmentStatus.SATISFIED));
        values.put("DETAIL", new SlotAssessmentValue(null, SlotAssessmentStatus.MISSING));

        MissionDecision decision = policy.resolve(
                prompt(List.of("ACTION"), List.of("DETAIL"), 0),
                answer,
                diagnosis(TopicRelevance.ON_TOPIC, StructureStatus.COMPLETE, answer, List.of()),
                new SlotAssessments(values, new MissionSupport("DETAIL", support("DETAIL")))
        );

        assertThat(decision.missionKind()).isEqualTo(MissionKind.COMPLETE);
        assertThat(decision.chosenSupport()).isNull();
    }

    @Test
    void completeAnswerKeepsEnrichmentForAnUnresolvedDepthSlot() {
        String answer = "I walk after dinner.";
        Map<String, SlotAssessmentValue> values = new LinkedHashMap<>();
        values.put("ACTION", new SlotAssessmentValue("walk", SlotAssessmentStatus.SATISFIED));
        values.put("PLACE", new SlotAssessmentValue(null, SlotAssessmentStatus.MISSING));
        values.put("FEELING", new SlotAssessmentValue(null, SlotAssessmentStatus.MISSING));

        MissionDecision decision = policy.resolve(
                prompt(List.of("ACTION"), List.of("PLACE", "FEELING"), 0),
                answer,
                diagnosis(TopicRelevance.ON_TOPIC, StructureStatus.COMPLETE, answer, List.of()),
                new SlotAssessments(values, null, new MissionSupport("PLACE", support("PLACE")))
        );

        assertThat(decision.missionKind()).isEqualTo(MissionKind.COMPLETE);
        assertThat(decision.enrichment()).isNotNull();
        assertThat(decision.enrichment().slot()).isEqualTo("PLACE");
    }

    @Test
    void dropsEnrichmentThatIsNotAnUnresolvedDepthSlotOfACompleteAnswer() {
        String answer = "I walk in the park after dinner.";
        PromptDto prompt = prompt(List.of("ACTION"), List.of("PLACE", "FEELING"), 0);
        Map<String, SlotAssessmentValue> values = new LinkedHashMap<>();
        values.put("ACTION", new SlotAssessmentValue("walk", SlotAssessmentStatus.SATISFIED));
        values.put("PLACE", new SlotAssessmentValue("in the park", SlotAssessmentStatus.SATISFIED));
        values.put("FEELING", new SlotAssessmentValue(null, SlotAssessmentStatus.MISSING));
        FeedbackDiagnosisResult complete = diagnosis(TopicRelevance.ON_TOPIC, StructureStatus.COMPLETE, answer, List.of());

        MissionDecision satisfiedTarget = policy.resolve(prompt, answer, complete,
                new SlotAssessments(values, null, new MissionSupport("PLACE", support("PLACE"))));
        MissionDecision requiredTarget = policy.resolve(prompt, answer, complete,
                new SlotAssessments(values, null, new MissionSupport("ACTION", support("ACTION"))));

        Map<String, SlotAssessmentValue> unfinished = new LinkedHashMap<>(values);
        unfinished.put("ACTION", new SlotAssessmentValue(null, SlotAssessmentStatus.MISSING));
        MissionDecision slotMission = policy.resolve(prompt, answer, complete, new SlotAssessments(
                unfinished,
                new MissionSupport("ACTION", support("ACTION")),
                new MissionSupport("FEELING", support("FEELING"))
        ));

        assertThat(satisfiedTarget.enrichment()).isNull();
        assertThat(requiredTarget.enrichment()).isNull();
        assertThat(slotMission.missionKind()).isEqualTo(MissionKind.SLOT);
        assertThat(slotMission.enrichment()).isNull();
    }

    @Test
    void rejectsEvidenceThatDoesNotQuoteTheLearnerAnswer() {
        String answer = "I walk.";

        assertThatThrownBy(() -> policy.resolve(
                prompt(List.of("ACTION"), List.of(), 0),
                answer,
                diagnosis(TopicRelevance.ON_TOPIC, StructureStatus.COMPLETE, answer, List.of()),
                assessment(satisfied("ACTION", "take a walk"))
        ))
                .isInstanceOf(FeedbackContractException.class)
                .hasMessageContaining("evidence from the learner answer");
    }

    @Test
    void rejectsIncompleteScaffoldInsteadOfInventingBackendFallback() {
        String answer = "It is nice.";
        SlotFeedbackSupport incomplete = new SlotFeedbackSupport(
                "행동 말하기",
                "행동이 빠졌어요.",
                "행동을 넣어 보세요.",
                "I usually ____.",
                "저는 보통 ____해요.",
                List.of(new FeedbackSuggestedPhraseDto("take a walk", "산책하다"))
        );

        assertThatThrownBy(() -> policy.resolve(
                prompt(List.of("ACTION"), List.of(), 0),
                answer,
                diagnosis(TopicRelevance.ON_TOPIC, StructureStatus.COMPLETE, answer, List.of()),
                new SlotAssessments(
                        Map.of("ACTION", new SlotAssessmentValue(null, SlotAssessmentStatus.MISSING)),
                        new MissionSupport("ACTION", incomplete)
                )
        ))
                .isInstanceOf(FeedbackContractException.class)
                .hasMessageContaining("Incomplete mission support");
    }

    @Test
    void rejectsMissingRepeatedOverlappingAndUnchangedPatchAnchors() {
        for (var step : List.of(patch("I see", "We see"), patch("cat", "dog"),
                patch("aa", "bb"), patch("aaa", "aaa"))) {
            var diagnosis = diagnosis(TopicRelevance.ON_TOPIC, StructureStatus.COMPLETE, null, List.of(step));
            assertThatThrownBy(() -> policy.resolve(prompt(List.of(), List.of(), 0),
                    "I see aaa. I see it.", diagnosis, new SlotAssessments(Map.of(), null)))
                    .isInstanceOf(FeedbackContractException.class)
                    .hasMessageMatching(".*(exactly once|must change).*");
        }
    }

    @Test
    void cannotDeleteAProtectedWordEvenWhenItsNeighborIsIdentical() {
        String answer = "We pley play now.";
        var diagnosis = diagnosis(TopicRelevance.ON_TOPIC, StructureStatus.COMPLETE, null,
                List.of(patch("pley", "play"), patch("We play ", "We ")));
        assertThatThrownBy(() -> policy.resolve(prompt(List.of(), List.of(), 0), answer,
                diagnosis, new SlotAssessments(Map.of(), null)))
                .isInstanceOf(FeedbackContractException.class).hasMessageContaining("earlier step");
    }

    @Test
    void insertionPatchRetainsDisplayContextAndChecksArticleAgainstReconstructedAnswers() {
        String answer = "I bought book yesterday.";
        var diagnosis = diagnosis(TopicRelevance.ON_TOPIC, StructureStatus.COMPLETE, null,
                List.of(patch("bought", "bought a")));
        var resolution = policy.resolveContract(prompt(List.of(), List.of(), 0), answer, diagnosis,
                new SlotAssessments(Map.of(), null));
        assertThat(resolution.revisedAnswer()).isEqualTo("I bought a book yesterday.");
        var row = resolution.languageCorrections().getFirst();
        assertThat(row.displayBefore()).isEqualTo("bought book");
        assertThat(row.displayAfter()).isEqualTo("bought a book");
        assertThat(LearningEvidence.question(null, resolution, List.of("ARTICLE"), resolution.languageCorrections()).errors())
                .containsOnlyKeys(LearningTag.ARTICLE);
    }

    @Test
    void unresolvedDepthSlotPreemptsLocalGrammar() {
        String answer = "I goes home.";
        FeedbackDiagnosisResult diagnosis = diagnosis(
                TopicRelevance.ON_TOPIC,
                StructureStatus.COMPLETE,
                "I go home.",
                List.of(patch("goes", "go"))
        );

        MissionDecision decision = policy.resolve(
                prompt(List.of("ACTION"), List.of("REASON"), 1),
                answer,
                diagnosis,
                assessment(satisfied("ACTION", "goes home"), missing("REASON"))
        );

        assertThat(decision.missionKind()).isEqualTo(MissionKind.SLOT);
        assertThat(decision.chosenSlot()).isEqualTo("REASON");
    }

    @Test
    void localGrammarRunsOnFirstAttemptOnceRequiredAndMinimumDepthSlotsAreSatisfied() {
        String answer = "I buy apple because it is fresh.";
        FeedbackDiagnosisResult diagnosis = diagnosis(
                TopicRelevance.ON_TOPIC,
                StructureStatus.COMPLETE,
                null,
                List.of(patch("buy apple", "buy an apple"))
        );

        LearningContractResolution resolution = policy.resolveContract(
                prompt(List.of("ACTION"), List.of("REASON"), 1),
                answer,
                diagnosis,
                assessment(satisfied("ACTION", "buy apple"), satisfied("REASON", "because it is fresh")),
                null,
                1,
                List.of("ARTICLE")
        );

        assertThat(resolution.decision().missionKind()).isEqualTo(MissionKind.LANGUAGE_FIX);
    }

    @Test
    void softPassConditionACompletesAfterPriorLanguageFixWhenAtLeastOneFixWasApplied() {
        String previousAnswer = "I goes home and buy apple.";
        String currentAnswer = "I go home and buy apple.";
        var previousMove = new com.writeloop.dto.FeedbackCoachMoveDto(
                "문장 2곳 바로잡기", "LANGUAGE_FIX", null, previousAnswer, "I go home and buy an apple.",
                "다시 써 보세요.", null, null, List.of(), null, null,
                List.of(
                        new com.writeloop.dto.FeedbackLanguageCorrectionDto("GRAMMAR_LOCAL", "세부 교정", "goes", "go", "동사 모양"),
                        new com.writeloop.dto.FeedbackLanguageCorrectionDto("GRAMMAR_LOCAL", "세부 교정", "buy apple", "buy an apple", "관사")
                )
        );
        var previousAttempt = new PreviousAttemptContext(
                previousAnswer, MissionKind.LANGUAGE_FIX, null, List.of(), 2, true, previousMove
        );
        FeedbackDiagnosisResult diagnosis = diagnosis(
                TopicRelevance.ON_TOPIC,
                StructureStatus.COMPLETE,
                null,
                List.of(patch("buy apple", "buy an apple"))
        );

        LearningContractResolution resolution = policy.resolveContract(
                prompt(List.of("ACTION"), List.of(), 0),
                currentAnswer,
                diagnosis,
                assessment(satisfied("ACTION", "go home")),
                previousAttempt,
                2,
                List.of("VERB_FORM")
        );

        assertThat(resolution.decision().missionKind()).isEqualTo(MissionKind.COMPLETE);
        assertThat(resolution.languageCorrections()).hasSize(1);
    }

    @Test
    void softPassConditionACompletesOnAttemptThreeAfterSlotMissionsWithOnlyLocalGrammarLeft() {
        String answer = "I went home and sleep early because I was tired.";
        var previousAttempt = new PreviousAttemptContext(
                "I went home.", MissionKind.SLOT, "REASON", List.of(), 2, false, null
        );
        FeedbackDiagnosisResult diagnosis = diagnosis(
                TopicRelevance.ON_TOPIC,
                StructureStatus.COMPLETE,
                null,
                List.of(patch("sleep", "slept"))
        );

        LearningContractResolution resolution = policy.resolveContract(
                prompt(List.of("ACTION"), List.of("REASON"), 1),
                answer,
                diagnosis,
                assessment(satisfied("ACTION", "went home"), satisfied("REASON", "because I was tired")),
                previousAttempt,
                3,
                List.of("VERB_TENSE")
        );

        assertThat(resolution.decision().missionKind()).isEqualTo(MissionKind.COMPLETE);
    }

    @Test
    void softPassExcludesUnresolvedPreviousLanguageFixEvenOnAttemptThree() {
        String previousAnswer = "I goes home because I am tired.";
        var previousMove = new com.writeloop.dto.FeedbackCoachMoveDto(
                "문장 한 곳 바로잡기", "LANGUAGE_FIX", null, previousAnswer, "I go home because I am tired.",
                "다시 써 보세요.", null, null, List.of(), null, null,
                List.of(new com.writeloop.dto.FeedbackLanguageCorrectionDto(
                        "GRAMMAR_LOCAL", "세부 교정", "goes", "go", "동사 모양"
                ))
        );
        var previousAttempt = new PreviousAttemptContext(
                previousAnswer, MissionKind.LANGUAGE_FIX, null, List.of(), 3, true, previousMove
        );
        FeedbackDiagnosisResult sameAnswerDiagnosis = diagnosis(
                TopicRelevance.ON_TOPIC, StructureStatus.COMPLETE, null, List.of(patch("goes", "go"))
        );
        FeedbackDiagnosisResult unrelatedEditDiagnosis = diagnosis(
                TopicRelevance.ON_TOPIC, StructureStatus.COMPLETE, null, List.of(patch("goes", "go"))
        );

        LearningContractResolution unchanged = policy.resolveContract(
                prompt(List.of("ACTION"), List.of("REASON"), 1),
                previousAnswer,
                sameAnswerDiagnosis,
                assessment(satisfied("ACTION", "goes home"), satisfied("REASON", "because I am tired")),
                previousAttempt,
                3,
                List.of("SUBJECT_VERB_AGREEMENT")
        );
        LearningContractResolution stillUnresolved = policy.resolveContract(
                prompt(List.of("ACTION"), List.of("REASON"), 1),
                "I goes home now because I am tired.",
                unrelatedEditDiagnosis,
                assessment(satisfied("ACTION", "goes home"), satisfied("REASON", "because I am tired")),
                previousAttempt,
                3,
                List.of("SUBJECT_VERB_AGREEMENT")
        );

        assertThat(unchanged.decision().missionKind()).isEqualTo(MissionKind.LANGUAGE_FIX);
        assertThat(stillUnresolved.decision().missionKind()).isEqualTo(MissionKind.LANGUAGE_FIX);
    }

    @Test
    void softPassConditionBCompletesOnAttemptTwoForSingleArticleOrNounNumberLocalGrammar() {
        var previousSlot = new PreviousAttemptContext(
                "I buy apple.", MissionKind.SLOT, "REASON", List.of(), 2, false, null
        );
        var articleResolution = policy.resolveContract(
                prompt(List.of("ACTION"), List.of("REASON"), 1),
                "I buy apple because it is fresh.",
                diagnosis(TopicRelevance.ON_TOPIC, StructureStatus.COMPLETE, null,
                        List.of(patch("buy apple", "buy an apple"))),
                assessment(satisfied("ACTION", "buy apple"), satisfied("REASON", "because it is fresh")),
                previousSlot,
                2,
                List.of("ARTICLE")
        );
        var nounNumberResolution = policy.resolveContract(
                prompt(List.of("ACTION"), List.of("REASON"), 1),
                "I read two book because I love reading.",
                diagnosis(TopicRelevance.ON_TOPIC, StructureStatus.COMPLETE, null,
                        List.of(patch("two book", "two books"))),
                assessment(satisfied("ACTION", "read two book"), satisfied("REASON", "because I love reading")),
                previousSlot,
                2,
                List.of("NOUN_NUMBER")
        );
        var nonMinorResolution = policy.resolveContract(
                prompt(List.of("ACTION"), List.of("REASON"), 1),
                "I goes home because I am tired.",
                diagnosis(TopicRelevance.ON_TOPIC, StructureStatus.COMPLETE, null,
                        List.of(patch("goes", "go"))),
                assessment(satisfied("ACTION", "goes home"), satisfied("REASON", "because I am tired")),
                previousSlot,
                2,
                List.of("SUBJECT_VERB_AGREEMENT")
        );
        var twoMinorResolution = policy.resolveContract(
                prompt(List.of("ACTION"), List.of("REASON"), 1),
                "I buy apple and two book because I need them.",
                diagnosis(TopicRelevance.ON_TOPIC, StructureStatus.COMPLETE, null,
                        List.of(patch("buy apple", "buy an apple"), patch("two book", "two books"))),
                assessment(satisfied("ACTION", "buy apple"), satisfied("REASON", "because I need them")),
                previousSlot,
                2,
                List.of("ARTICLE", "NOUN_NUMBER")
        );

        assertThat(articleResolution.decision().missionKind()).isEqualTo(MissionKind.COMPLETE);
        assertThat(nounNumberResolution.decision().missionKind()).isEqualTo(MissionKind.COMPLETE);
        assertThat(nonMinorResolution.decision().missionKind()).isEqualTo(MissionKind.LANGUAGE_FIX);
        assertThat(twoMinorResolution.decision().missionKind()).isEqualTo(MissionKind.LANGUAGE_FIX);
    }

    @Test
    void softPassNeverAppliesToBlockingGrammarFragmentOrUnmetDepthSlots() {
        var previousAttempt = new PreviousAttemptContext(
                "I walked.", MissionKind.LANGUAGE_FIX, null, List.of(), 2, true, null
        );
        var blocking = policy.resolveContract(
                prompt(List.of("ACTION"), List.of(), 0),
                "I work no today.",
                diagnosis(TopicRelevance.ON_TOPIC, StructureStatus.COMPLETE, null,
                        List.of(new LanguageRevisionStep(LanguageIssueKind.GRAMMAR_BLOCKING, "work no", "do not work", null, "부정 표현"))),
                assessment(satisfied("ACTION", "work no")),
                previousAttempt,
                3,
                List.of("WORD_ORDER")
        );
        var unmetDepthAfterLanguageFix = policy.resolveContract(
                prompt(List.of("ACTION"), List.of("REASON"), 1),
                "I buy apple.",
                diagnosis(TopicRelevance.ON_TOPIC, StructureStatus.COMPLETE, null,
                        List.of(patch("buy apple", "buy an apple"))),
                assessment(satisfied("ACTION", "buy apple"), missing("REASON")),
                previousAttempt,
                3,
                List.of("ARTICLE")
        );
        var previousSlotAttempt = new PreviousAttemptContext(
                "I buy apple.", MissionKind.SLOT, "REASON", List.of(), 2, true, null
        );
        var unmetDepthAfterSlot = policy.resolveContract(
                prompt(List.of("ACTION"), List.of("REASON"), 1),
                "I buy apple.",
                diagnosis(TopicRelevance.ON_TOPIC, StructureStatus.COMPLETE, null,
                        List.of(patch("buy apple", "buy an apple"))),
                assessment(satisfied("ACTION", "buy apple"), missing("REASON")),
                previousSlotAttempt,
                3,
                List.of("ARTICLE")
        );

        assertThat(blocking.decision().missionKind()).isEqualTo(MissionKind.LANGUAGE_FIX);
        assertThat(unmetDepthAfterLanguageFix.decision().missionKind()).isEqualTo(MissionKind.LANGUAGE_FIX);
        assertThat(unmetDepthAfterSlot.decision().missionKind()).isEqualTo(MissionKind.SLOT);
        assertThat(unmetDepthAfterSlot.decision().chosenSlot()).isEqualTo("REASON");
    }

    private LanguageRevisionStep patch(String before, String after) {
        return new LanguageRevisionStep(LanguageIssueKind.GRAMMAR_LOCAL, before, after, null, "표현을 고쳐요.");
    }

    private PromptDto prompt(List<String> required, List<String> optional, int minimumDepth) {
        Map<String, PromptSlotContractDto> slotContracts = new LinkedHashMap<>();
        List<String> configuredSlots = new ArrayList<>(required);
        configuredSlots.addAll(optional);
        configuredSlots.forEach(slot -> slotContracts.put(
                slot,
                new PromptSlotContractDto(
                        "The question-specific role of " + slot + ".",
                        "The learner answer clearly fulfills " + slot + " for this question.",
                        "Korean role reference for " + slot + ".",
                        "Korean satisfaction reference for " + slot + "."
                )
        ));
        return new PromptDto(
                "prompt-1",
                "Daily life",
                "Daily life",
                "Routine",
                "A",
                "What do you usually do and why?",
                "보통 무엇을 하고 왜 하나요?",
                "",
                null,
                new PromptTaskMetaDto(
                        "ROUTINE",
                        required,
                        optional,
                        "PRESENT_SIMPLE",
                        "FIRST_PERSON",
                        minimumDepth,
                        slotContracts
                )
        );
    }

    private FeedbackDiagnosisResult diagnosis(
            TopicRelevance topic,
            StructureStatus structure,
            String revisedAnswer,
            List<LanguageRevisionStep> revisionSteps
    ) {
        return new FeedbackDiagnosisResult(
                new TopicAssessment(topic, "판정 근거"),
                new StructureAssessment(structure),
                new LanguageAssessment(revisionSteps)
        );
    }

    private LanguageRevisionStep step(LanguageIssueKind kind, String answerAfter) {
        return new LanguageRevisionStep(
                kind,
                answerAfter,
                "이 변경이 필요한 이유예요."
        );
    }

    private RevisionCase revisionCase(int count) {
        StringBuilder original = new StringBuilder();
        for (int index = 0; index < count; index++) {
            original.append("item").append(index).append(" anchor").append(index).append(' ');
        }
        String originalAnswer = original.toString().trim();
        String revisedAnswer = originalAnswer;
        List<LanguageRevisionStep> steps = new ArrayList<>();
        for (int index = 0; index < count; index++) {
            revisedAnswer = revisedAnswer.replace(
                    "item" + index + " ",
                    "fixed" + index + " "
            );
            steps.add(step(LanguageIssueKind.GRAMMAR_LOCAL, revisedAnswer));
        }
        return new RevisionCase(originalAnswer, revisedAnswer, List.copyOf(steps));
    }

    private Map.Entry<String, SlotAssessmentValue> satisfied(String slot, String evidence) {
        return Map.entry(slot, new SlotAssessmentValue(evidence, SlotAssessmentStatus.SATISFIED));
    }

    private Map.Entry<String, SlotAssessmentValue> generic(String slot, String evidence) {
        return Map.entry(slot, new SlotAssessmentValue(evidence, SlotAssessmentStatus.GENERIC));
    }

    private Map.Entry<String, SlotAssessmentValue> missing(String slot) {
        return Map.entry(slot, new SlotAssessmentValue(null, SlotAssessmentStatus.MISSING));
    }

    // 모델이 선택 규칙대로 쓴 것처럼, 첫 번째 미충족 슬롯에 지원 내용을 붙인다.
    // 이 테스트들의 슬롯 순서는 필수 슬롯이 앞에 오므로 백엔드가 고르는 슬롯과 같다.
    @SafeVarargs
    private final SlotAssessments assessment(Map.Entry<String, SlotAssessmentValue>... entries) {
        Map<String, SlotAssessmentValue> values = new LinkedHashMap<>();
        String firstUnresolved = null;
        for (Map.Entry<String, SlotAssessmentValue> entry : entries) {
            values.put(entry.getKey(), entry.getValue());
            if (firstUnresolved == null && !entry.getValue().isSatisfied()) {
                firstUnresolved = entry.getKey();
            }
        }
        return new SlotAssessments(
                values,
                firstUnresolved == null ? null : new MissionSupport(firstUnresolved, support(firstUnresolved))
        );
    }

    private SlotFeedbackSupport support(String slot) {
        return new SlotFeedbackSupport(
                slot + " 보강하기",
                "이 내용을 구체화하면 답이 또렷해져요.",
                "실제 내용을 한 가지 넣어 보세요.",
                "I usually ____.",
                "저는 보통 ____해요.",
                List.of(
                        new FeedbackSuggestedPhraseDto("take a walk", "산책하다"),
                        new FeedbackSuggestedPhraseDto("after dinner", "저녁 식사 후에")
                )
        );
    }

    private record RevisionCase(
            String original,
            String revised,
            List<LanguageRevisionStep> steps
    ) {
    }
}
