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
        assertThat(assembled.response().coachMove().deferredGrammarCount()).isNull();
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
    void languageFixShowsThreeOfSevenValidatedCorrections() {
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

        assertThat(assembled.response().coachMove().languageCorrections()).hasSize(3);
        assertThat(assembled.response().corrections()).hasSize(3);
        assertThat(assembled.response().grammarFeedback()).hasSize(3);
        assertThat(assembled.response().coachMove().deferredLanguageFixCount()).isEqualTo(4);
        assertThat(assembled.response().revisedAnswer()).isEqualTo(revisionSteps.get(2).answerAfter());
        assertThat(assembled.response().rewriteWorkspace().seedText()).isEqualTo(answer);
        assertThat(assembled.response().rewriteWorkspace().clearInput()).isNull();
    }

    @Test
    void focusesBlockingThenLeftmostGrammarEvenWhenValidatedPhrasesDependOnDeferredEdits() {
        String answer = "we hav appls and walks home.";
        String focused = "We have the appls and walk home.";
        var steps = List.of(patch(LanguageIssueKind.GRAMMAR_BLOCKING, "walks", "walk"),
                patch(LanguageIssueKind.GRAMMAR_LOCAL, "appls", "apples"),
                patch(LanguageIssueKind.GRAMMAR_LOCAL, "hav apples", "have the apples"),
                patch(LanguageIssueKind.GRAMMAR_LOCAL, "we", "We"));
        var output = output(diagnosis(null, StructureStatus.COMPLETE, steps), null, List.of(),
                Map.of("ACTION", new SlotAssessmentValue("home", SlotAssessmentStatus.SATISFIED)));
        var tagged = new CanonicalLlmOutput(output.diagnosis(), output.content(), output.slotAssessments(),
                List.of("SUBJECT_VERB_AGREEMENT", "NOUN_NUMBER", "ARTICLE", "WORD_CHOICE"));
        var first = assembler.assemble("internal", grammarPrompt(), answer, 1, tagged);
        var move = first.response().coachMove();
        assertThat(move.focus()).isEqualTo("문장 3곳 바로잡기");
        assertThat(move.languageCorrections()).extracting("reason").containsExactly("walks", "we", "hav apples");
        assertThat(move.languageCorrections()).extracting("after").containsExactly("walk", "We", "have the");
        assertThat(move.deferredLanguageFixCount()).isOne();
        assertThat(move.deferredGrammarCount()).isNull();
        assertThat(first.response().revisedAnswer()).isEqualTo(focused);
        assertThat(move.after()).isEqualTo(focused);
        assertThat(first.response().inlineFeedback()).extracting("revisedText", String.class)
                .satisfies(parts -> assertThat(String.join("", parts)).isEqualTo(focused));
        assertThat(first.response().inlineFeedback()).extracting("originalText", String.class)
                .satisfies(parts -> assertThat(String.join("", parts)).isEqualTo(answer));
        assertThat(first.evidence().errors()).containsOnlyKeys(LearningTag.SUBJECT_VERB_AGREEMENT,
                LearningTag.NOUN_NUMBER, LearningTag.ARTICLE, LearningTag.WORD_CHOICE);
        assertThat(first.evidence().eligible()).contains(LearningTag.NOUN_NUMBER);
        assertThat(first.evidence().focusedErrors()).containsExactlyInAnyOrder(
                LearningTag.SUBJECT_VERB_AGREEMENT, LearningTag.ARTICLE, LearningTag.WORD_CHOICE);

        var personalized = assembler.assemble("internal", grammarPrompt(), answer, 1, tagged.content(), tagged.tags(),
                assembler.resolve(grammarPrompt(), answer, tagged, null),
                new LearnerFeedbackProfile(List.of(LearningTag.NOUN_NUMBER), List.of(), "STEADY"));
        assertThat(personalized.response().coachMove().languageCorrections()).extracting("reason")
                .containsExactly("walks", "appls", "we");

        var remaining = output(diagnosis(null, StructureStatus.COMPLETE, List.of(steps.get(1))), null, List.of(),
                output.slotAssessments().values());
        var second = assembler.assemble("internal", grammarPrompt(), focused, 2, remaining,
                new PreviousAttemptContext(answer, MissionKind.LANGUAGE_FIX, null, List.of(), 2, true, move));
        assertThat(second.response().loopComplete()).isTrue();
        assertThat(second.response().coachMove()).isNull();
        assertThat(second.response().revisedAnswer()).isNull();
        assertThat(second.response().completion().minorTips()).singleElement().satisfies(tip -> {
            assertThat(tip.kind()).isEqualTo("GRAMMAR_LOCAL");
            assertThat(tip.before()).isEqualTo("appls");
            assertThat(tip.after()).isEqualTo("apples");
        });
        var previous = PreviousMissionEvaluator.evaluate(move, answer, focused, second.diagnosis(), Map.of());
        assertThat(previous.totalCount()).isEqualTo(3);
        assertThat(previous.appliedCount()).isEqualTo(3);
        assertThat(previous.status()).isEqualTo("RESOLVED");
        var onlyBlockingApplied = PreviousMissionEvaluator.evaluate(move, answer, "we hav apples and walk home.",
                first.diagnosis(), Map.of());
        assertThat(onlyBlockingApplied.appliedCount()).isOne();
        assertThat(onlyBlockingApplied.totalCount()).isEqualTo(3);
    }

    @Test
    void multiPartCorrectionCannotCopyDeferredTextBetweenItsEdits() {
        String answer = "we see bad catt her and walks home.";
        var steps = List.of(patch(LanguageIssueKind.GRAMMAR_BLOCKING, "walks", "walk"),
                patch(LanguageIssueKind.GRAMMAR_LOCAL, "catt", "cat"),
                patch(LanguageIssueKind.GRAMMAR_LOCAL, "bad cat her", "a cat here"),
                patch(LanguageIssueKind.GRAMMAR_LOCAL, "we", "We"));
        var output = output(diagnosis(null, StructureStatus.COMPLETE, steps), null, List.of(),
                Map.of("ACTION", new SlotAssessmentValue("home", SlotAssessmentStatus.SATISFIED)));
        var response = assembler.assemble("internal", grammarPrompt(), answer, 1, output).response();
        assertThat(response.coachMove().languageCorrections().getLast().before()).isEqualTo("bad catt her");
        assertThat(response.coachMove().languageCorrections().getLast().after()).isEqualTo("a catt here");
        assertThat(response.revisedAnswer()).isEqualTo("We see a catt here and walk home.");
        assertThat(response.inlineFeedback()).filteredOn(segment -> segment.originalText().contains("catt"))
                .singleElement().satisfies(segment -> assertThat(segment.type()).isEqualTo("KEEP"));
    }

    @Test
    void highlightsTheVerifiedDeletionWhenAdjacentWordsAreIdentical() {
        String answer = "We play play now.";
        var output = output(diagnosis(null, StructureStatus.COMPLETE,
                        List.of(patch(LanguageIssueKind.GRAMMAR_LOCAL, "We play ", "We "))), null, List.of(),
                Map.of("ACTION", new SlotAssessmentValue("now", SlotAssessmentStatus.SATISFIED)));
        var response = assembler.assemble("internal", grammarPrompt(), answer, 1, output).response();
        assertThat(response.inlineFeedback()).extracting("originalText").containsExactly("We ", "play ", "play now.");
        assertThat(response.inlineFeedback()).extracting("type").containsExactly("KEEP", "REMOVE", "KEEP");
    }

    @Test
    void keepsFourStructureStepsAndSeedsTheWorkspaceWithTheOriginalFragments() {
        String answer = "At home. At school. At work. At lunch. She walk.";
        var steps = List.of(patch(LanguageIssueKind.STRUCTURE, "At lunch", "I eat at lunch"),
                patch(LanguageIssueKind.STRUCTURE, "At work", "I write at work"),
                patch(LanguageIssueKind.STRUCTURE, "At school", "I study at school"),
                patch(LanguageIssueKind.STRUCTURE, "At home", "I rest at home"),
                patch(LanguageIssueKind.GRAMMAR_BLOCKING, "walk", "walks"));
        var output = output(diagnosis(null, StructureStatus.FRAGMENT, steps), null, List.of(),
                Map.of("ACTION", new SlotAssessmentValue("home", SlotAssessmentStatus.SATISFIED)));
        var response = assembler.assemble("internal", grammarPrompt(), answer, 1, output).response();
        assertThat(response.coachMove().languageCorrections()).extracting("kind").containsOnly("STRUCTURE").hasSize(4);
        assertThat(response.coachMove().focus()).isEqualTo("문장 4곳 바로잡기");
        assertThat(response.coachMove().deferredLanguageFixCount()).isOne();
        assertThat(response.revisedAnswer()).isEqualTo("I rest at home. I study at school. I write at work. I eat at lunch. She walk.");
        assertThat(response.rewriteWorkspace().clearInput()).isNull();
        assertThat(response.rewriteWorkspace().seedText()).isEqualTo(answer);
    }

    @Test
    void chronicGrammarWinsOnlyWithinItsOwnTierAndCardsMatchTheReplayedAnswer() {
        for (var kind : List.of(LanguageIssueKind.GRAMMAR_BLOCKING, LanguageIssueKind.GRAMMAR_LOCAL)) {
            String answer = "At work. We walkd and talkd and writed.";
            var steps = List.of(patch(LanguageIssueKind.STRUCTURE, "At work", "We meet at work"),
                    patch(kind, "walkd", "walked"), patch(kind, "talkd", "talked"), patch(kind, "writed", "wrote"));
            var output = output(diagnosis(null, StructureStatus.FRAGMENT, steps), null, List.of(),
                    Map.of("ACTION", new SlotAssessmentValue("work", SlotAssessmentStatus.SATISFIED)));
            var tags = List.of("SENTENCE_CORE", "VERB_FORM", "VERB_FORM", "VERB_TENSE");
            var profile = new LearnerFeedbackProfile(List.of(LearningTag.VERB_TENSE), List.of(), "DEVELOPING");
            var resolution = assembler.resolve(grammarPrompt(), answer, output, null);
            var feedback = assembler.assemble("internal", grammarPrompt(), answer, 1, output.content(), tags, resolution, profile);
            assertThat(feedback.response().coachMove().languageCorrections()).extracting("reason")
                    .containsExactly("At work", "writed", "walkd");
            assertThat(feedback.response().revisedAnswer()).isEqualTo("We meet at work. We walked and talkd and wrote.");
            assertThat(feedback.evidence().visibleCorrectionTags()).containsExactly(
                    LearningTag.SENTENCE_CORE, LearningTag.VERB_TENSE, LearningTag.VERB_FORM);
        }
    }

    @Test
    void profileCodesStayInternalEvenWhenTheModelEchoesThemInPraiseAndCorrectionAdvice() throws Exception {
        var mapper = new com.fasterxml.jackson.databind.ObjectMapper();
        var output = new CanonicalFeedbackContract(mapper).parse("""
                {"topicAssessment":{"status":"ON_TOPIC","reason":"Responds directly."},
                 "structureAssessment":{"status":"COMPLETE"},
                 "languageAssessment":{"revisionSteps":[{"kind":"GRAMMAR_LOCAL","before":"apple","after":"an apple",
                   "reasonKo":"ARTICLE 하나를 떠올려 보세요.","errorTag":"ARTICLE"}]},
                 "slotAssessments":[{"slot":"ACTION","evidence":"buy","verdict":"SATISFIED"}],
                 "strengths":["VERB_TENSE와 SUBJECT_VERB_AGREEMENT를 잘 썼어요."]}
                """);
        var assembled = assembler.assemble("internal", grammarPrompt(), "I buy apple.", 1, output);
        assertThat(assembled.evidence().focusedErrors()).containsExactly(LearningTag.ARTICLE);
        assertThat(mapper.writeValueAsString(assembled.response())).contains(LearningTag.ARTICLE.label,
                LearningTag.VERB_TENSE.label, LearningTag.SUBJECT_VERB_AGREEMENT.label)
                .doesNotContain("ARTICLE", "VERB_TENSE", "SUBJECT_VERB_AGREEMENT");
    }

    private LanguageRevisionStep patch(LanguageIssueKind kind, String before, String after) {
        return new LanguageRevisionStep(kind, before, after, null, before);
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
                new CanonicalLlmOutput(output.diagnosis(), output.content(), output.slotAssessments(),
                        List.of("SUBJECT_VERB_AGREEMENT"))
        );

        assertThat(assembled.sections().missionDecision().missionKind()).isEqualTo(MissionKind.SLOT);
        assertThat(assembled.evidence().errors()).containsOnlyKeys(LearningTag.REASON_SUPPORT, LearningTag.SUBJECT_VERB_AGREEMENT);
        assertThat(assembled.evidence().focusedErrors()).containsExactly(LearningTag.REASON_SUPPORT);
        assertThat(assembled.response().revisedAnswer()).isNull();
        assertThat(assembled.response().grammarFeedback()).isEmpty();
        assertThat(assembled.response().coachMove().languageCorrections()).isEmpty();
        assertThat(assembled.response().coachMove().before()).isNull();
        assertThat(assembled.response().coachMove().after()).isNull();
        assertThat(assembled.response().coachMove().deferredGrammarCount()).isOne();
        assertThat(assembled.response().coachMove().deferredLanguageFixCount()).isNull();
        assertThat(assembled.response().rewriteWorkspace().seedText()).isEqualTo("I goes home.");
        assertThat(assembled.response().rewriteWorkspace().clearInput()).isNull();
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
        assertThat(assembled.response().completion()).isNull();
    }

    @Test
    void depthSlotMissionDefersLocalGrammarAndReportsDeferredGrammarCount() {
        PromptDto depthPrompt = new PromptDto(
                "prompt-depth-1",
                "Daily life",
                "Daily life",
                "Routine",
                "A",
                "What do you do after work?",
                "퇴근 후 무엇을 하나요?",
                "",
                null,
                new PromptTaskMetaDto("ROUTINE", List.of("ACTION"), List.of("REASON"), null, null, 1)
        );
        CanonicalLlmOutput output = output(
                diagnosis("I go home.", StructureStatus.COMPLETE,
                        List.of(patch(LanguageIssueKind.GRAMMAR_LOCAL, "goes", "go"))),
                null,
                List.of(),
                Map.of(
                        "ACTION", new SlotAssessmentValue("goes home", SlotAssessmentStatus.SATISFIED),
                        "REASON", new SlotAssessmentValue(null, SlotAssessmentStatus.MISSING)
                ),
                new MissionSupport("REASON", support())
        );

        AssembledFeedback assembled = assembler.assemble("internal", depthPrompt, "I goes home.", 1, output);

        assertThat(assembled.sections().missionDecision().missionKind()).isEqualTo(MissionKind.SLOT);
        assertThat(assembled.response().coachMove().targetSlot()).isEqualTo("REASON");
        assertThat(assembled.response().coachMove().deferredGrammarCount()).isOne();
        assertThat(assembled.response().revisedAnswer()).isNull();
    }

    @Test
    void softPassPopulatesTopTwoMinorTipsOrderedByFocusedLanguageRevisionAndKeepsEnrichment() {
        String answer = "i buy apple and read two book after dinner.";
        var steps = List.of(
                patch(LanguageIssueKind.GRAMMAR_LOCAL, "i buy", "I buy"),
                patch(LanguageIssueKind.GRAMMAR_LOCAL, "buy apple", "buy an apple"),
                patch(LanguageIssueKind.GRAMMAR_LOCAL, "two book", "two books")
        );
        var enrichment = new MissionSupport("PLACE", new SlotFeedbackSupport(
                "장소를 넣어 더 풍부하게 써 보세요",
                "어디인지 쓰면 장면이 또렷해져요.",
                "장소를 한 곳 더해 보세요.",
                "I read ____ after dinner.",
                "저녁 후에 ____에서 책을 읽어요.",
                List.of(
                        new FeedbackSuggestedPhraseDto("in my room", "내 방에서"),
                        new FeedbackSuggestedPhraseDto("at a cafe", "카페에서")
                )
        ));
        var output = new CanonicalLlmOutput(
                diagnosis(null, StructureStatus.COMPLETE, steps),
                new GeneratedContent(List.of("구체적으로 잘 썼어요."), List.of(),
                        "I buy an apple and read two books after dinner.", "저녁 후에 사과를 사고 책 두 권을 읽어요."),
                new SlotAssessments(
                        Map.of(
                                "ACTION", new SlotAssessmentValue("buy apple", SlotAssessmentStatus.SATISFIED),
                                "PLACE", new SlotAssessmentValue(null, SlotAssessmentStatus.MISSING)
                        ),
                        null,
                        enrichment
                ),
                List.of("WORD_CHOICE", "ARTICLE", "NOUN_NUMBER")
        );
        var previousAttempt = new PreviousAttemptContext("I buying apple.", MissionKind.LANGUAGE_FIX, null, List.of());
        var profile = new LearnerFeedbackProfile(List.of(LearningTag.NOUN_NUMBER), List.of(), "STEADY");
        var resolution = assembler.resolve(enrichmentPrompt(), answer, output, previousAttempt, 2);

        AssembledFeedback assembled = assembler.assemble(
                "internal", enrichmentPrompt(), answer, 2, output.content(), output.tags(), resolution, profile
        );

        assertThat(assembled.response().loopComplete()).isTrue();
        assertThat(assembled.response().revisedAnswer()).isNull();
        assertThat(assembled.response().coachMove()).isNull();
        assertThat(assembled.response().completion().enrichment().targetSlot()).isEqualTo("PLACE");
        assertThat(assembled.response().completion().minorTips()).hasSize(2);
        // chronicWeakTags(NOUN_NUMBER) 우선 -> 그다음 원문 왼쪽 우선(i buy)
        assertThat(assembled.response().completion().minorTips())
                .extracting("reason")
                .containsExactly("two book", "i buy");
        assertThat(assembled.response().completion().minorTips())
                .extracting("kind")
                .containsOnly("GRAMMAR_LOCAL");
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
