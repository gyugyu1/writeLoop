package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.LanguageRevealContext;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

import java.time.*;
import java.util.*;

import static com.writeloop.service.LearningTag.*;
import static org.assertj.core.api.Assertions.assertThat;

class LearningEvidenceTest {
    @Test
    void nowRequiresFourEnglishWordsAndMeaningAndAssessesOnlyLanguage() {
        var tags = List.of("ARTICLE", "REASON_SUPPORT", "VERB_TENSE", "VERB_FORM", "CLAUSE_LINK");
        assertThat(LearningEvidence.nowInEnglish("I'm at home 오늘 123", "", true, tags)).isNull();
        assertThat(LearningEvidence.nowInEnglish("I am at home", "", false, tags)).isNull();
        var clean = LearningEvidence.nowInEnglish("I am at home", "I AM at home!", true, tags);
        assertThat(clean.eligible()).hasSize(12).allMatch(tag -> tag.group != LearningTag.Group.CONTENT_DEVELOPMENT);
        assertThat(clean.errors()).isEmpty();
        var corrected = LearningEvidence.nowInEnglish("I go to school", "I went to school.", true, tags);
        assertThat(corrected.errors()).containsOnlyKeys(LearningTag.VERB_TENSE, LearningTag.VERB_FORM);
        assertThat(corrected.errors().values()).containsOnly("I went to school.");
    }

    private final ObjectMapper mapper = new ObjectMapper();
    private final OpenAiDiaryFeedbackEngine diary = new OpenAiDiaryFeedbackEngine(mapper,"","","","",1);
    private final DiaryFeedbackPromptContext context = new DiaryFeedbackPromptContext("id",1,"",LocalDate.now(),"",
            "I walk to park. I buy milk.",null);
    private final String point = """
            {"kind":"GRAMMAR","originalText":"I walk to park.","revisedText":"I walk to the park.","reasonKo":"장소를 가리켜요."}
            """.strip();

    private DiaryReview review(String band,String points) throws Exception {
        return diary.parseReview("""
                {"diaryAnswerBand":"%s","fixPoints":[%s],"rewriteIdeas":[]}
                """.formatted(band,points),context);
    }

    @Test
    void internalTagCanChangeOrDisappearWithoutChangingPublicDiary() throws Exception {
        var untagged = review("DIARY_FLOW_THIN",point);
        for (String code : List.of("null","\"UNKNOWN\"","\"SENTENCE_CORE\"","\"TASK_REQUIREMENT\"","\"ARTICLE\"")) {
            var tagged = review("DIARY_FLOW_THIN",point.replace("}",",\"errorTag\":"+code+"}"));
            assertThat(tagged.feedback()).isEqualTo(untagged.feedback());
            assertThat(mapper.writeValueAsString(tagged.feedback())).doesNotContain("errorTag");
            if (code.equals("\"ARTICLE\"")) {
                assertThat(tagged.evidence().errors()).containsOnlyKeys(ARTICLE);
                assertThat(tagged.evidence().eligible()).hasSize(12);
            } else assertThat(tagged.evidence().eligible()).isEmpty();
        }
        assertThat(review("DIARY_TOO_SHORT","").evidence()).isNull();
        assertThat(review("DIARY_NOT_ENGLISH","").evidence()).isNull();
        assertThat(review("DIARY_FLOW_THIN","").evidence().errors()).isEmpty();
    }

    @Test
    void optionalSuggestionsConflictingRowsAndTruncatedCoverageDoNotBecomeFalseSuccess() throws Exception {
        var tagged = point.replace("}",",\"errorTag\":\"ARTICLE\"}");
        var optional = tagged.replace("GRAMMAR","NATURALNESS");
        assertThat(review("DIARY_CLEAR_BASIC",optional).evidence().errors()).isEmpty();
        assertThat(review("DIARY_CLEAR_BASIC",tagged+","+tagged).evidence().eligible()).isEmpty();
        assertThat(review("DIARY_CLEAR_BASIC",tagged.replace("I walk to park.","Invented.")).evidence().eligible()).isEmpty();
        var cap = tagged + (","+optional.replace("I walk to park.","I buy milk.")).repeat(4);
        var filtered = review("DIARY_CLEAR_BASIC",cap).evidence();
        assertThat(filtered.eligible()).containsExactly(ARTICLE);
        assertThat(filtered.visibleCorrectionTags()).containsExactly(ARTICLE, null);
        var untagged = point.replace("I walk to park.", "I buy milk.");
        assertThat(review("DIARY_CLEAR_BASIC", untagged + "," + tagged).evidence().visibleCorrectionTags())
                .containsExactly(null, ARTICLE);
    }

    @Test
    void threeSelectedDiarySentencesLeaveOtherPatternsUnevaluated() throws Exception {
        var context = new DiaryFeedbackPromptContext("id", 1, "", null, "", "I go home. We walk. They swim.", null);
        var payload = mapper.createObjectNode();
        var points = payload.putArray("fixPoints");
        for (var pair : new String[][] {{"I go home.", "I went home."}, {"We walk.", "We walked."}, {"They swim.", "They swam."}}) {
            points.addObject().put("kind", "GRAMMAR").put("errorTag", "VERB_TENSE")
                    .put("originalText", pair[0]).put("revisedText", pair[1]);
        }
        var evidence = diary.parseReview(payload.toString(), context).evidence();
        assertThat(evidence.eligible()).containsExactly(VERB_TENSE);
    }

    @Test
    void diaryFlowWordOrderKeepsFullLanguageCoverage() throws Exception {
        var flowContext = new DiaryFeedbackPromptContext("id", 1, "", LocalDate.now(), "",
                "I bought yesterday some milk.", null);
        var evidence = diary.parseReview("""
                {"diaryAnswerBand":"DIARY_CLEAR_BASIC","fixPoints":[
                  {"kind":"FLOW","originalText":"I bought yesterday some milk.",
                   "revisedText":"I bought some milk yesterday.","reasonKo":"시간 표현의 위치를 옮겨요.",
                   "errorTag":"WORD_ORDER"}],"rewriteIdeas":[]}
                """, flowContext).evidence();

        assertThat(evidence.errors()).containsOnlyKeys(WORD_ORDER);
        assertThat(evidence.eligible()).hasSize(12);
    }

    @Test
    void groupHasOneVoteAndOnlyEvaluablePriorErrorsCanResolve() {
        var both = new LearningEvidence(1,Set.of(ARTICLE,VERB_FORM),Map.of(ARTICLE,"a park",VERB_FORM,"walk"));
        var partial = new LearningEvidence(1,Set.of(ARTICLE),Map.of());
        var rows = LearningObservation.dimensions(both,true,null);
        assertThat(rows.stream().filter(r -> r.level().equals("GROUP"))).singleElement().satisfies(r -> {
            assertThat(r.error()).isOne();
            assertThat(r.exposure()).isOne();
        });
        var rewrite = LearningObservation.dimensions(partial,false,both);
        assertThat(rewrite.stream().filter(r -> r.code().equals("ARTICLE"))).singleElement().satisfies(r -> assertThat(r.resolved()).isOne());
        assertThat(rewrite.stream().filter(r -> r.level().equals("GROUP"))).singleElement().satisfies(r -> assertThat(r.resolved()).isZero());
        assertThat(LearningObservation.comparable("I swim. I goes home.","I swim.")).isFalse();
        assertThat(LearningObservation.comparable("I swim.","  I  swim.")).isFalse();
        assertThat(LearningObservation.comparable("I swim. I goes home.","I swim. I go home.")).isTrue();
    }

    @Test
    void onlyShownErrorsCountTowardRewriteEvenWhenTheirGroupStillHasADeferredError() throws Exception {
        var draft = new LearningEvidence(1, Set.of(ARTICLE, VERB_FORM),
                Map.of(ARTICLE, "the", VERB_FORM, "walk"), Set.of(ARTICLE));
        var persisted = mapper.readValue(mapper.writeValueAsString(draft), LearningEvidence.class);
        var current = new LearningEvidence(1, draft.eligible(), Map.of(VERB_FORM, "walk"), Set.of(VERB_FORM));
        var rows = LearningObservation.dimensions(current, false, persisted);
        assertThat(rows).filteredOn(r -> r.code().equals("ARTICLE") || r.code().equals("GRAMMAR_ACCURACY"))
                .hasSize(2).allSatisfy(r -> {
                    assertThat(r.evaluated()).isOne();
                    assertThat(r.resolved()).isOne();
                });
        assertThat(rows).filteredOn(r -> r.code().equals("VERB_FORM")).singleElement().satisfies(r -> {
            assertThat(r.error()).isOne();
            assertThat(r.evaluated()).isZero();
            assertThat(r.resolved()).isZero();
        });
        var unshown = new LearningEvidence(1, draft.eligible(), draft.errors(), Set.of());
        var empty = mapper.readValue(mapper.writeValueAsString(unshown), LearningEvidence.class);
        assertThat(empty.effectiveFocusedErrors()).isEmpty();
        assertThat(LearningObservation.dimensions(current, false, empty)).allSatisfy(r -> assertThat(r.evaluated()).isZero());
        var legacy = mapper.readValue("""
                {"version":1,"eligible":["ARTICLE","VERB_FORM"],"errors":{"ARTICLE":"the","VERB_FORM":"walk"}}
                """, LearningEvidence.class);
        assertThat(legacy.focusedErrors()).isNull();
        assertThat(legacy.effectiveFocusedErrors()).containsExactlyInAnyOrder(ARTICLE, VERB_FORM);
        assertThat(LearningObservation.dimensions(current, false, legacy)).allSatisfy(r -> assertThat(r.evaluated()).isOne());
    }

    @Test
    void revealsUseVisibleIndexesAndOnlyResolvedTargetsCanCount() throws Exception {
        var prior = mapper.readValue("""
                {"version":1,"eligible":["ARTICLE","VERB_FORM"],"errors":{"ARTICLE":"the","VERB_FORM":"walk"},
                 "visibleCorrectionTags":[null,"VERB_FORM","ARTICLE","ARTICLE"],"futureField":true}
                """, LearningEvidence.class);
        var current = new LearningEvidence(1, prior.eligible(), Map.of(VERB_FORM, "walk"));
        var partial = current.withReveal(new LanguageRevealContext(false, Arrays.asList(null,-1,0,2,2,10)), prior);
        var full = current.withReveal(new LanguageRevealContext(true, null), prior);
        assertThat(partial.revealedTags()).containsExactly(ARTICLE);
        assertThat(full.revealedTags()).containsExactlyInAnyOrder(ARTICLE, VERB_FORM);
        assertThat(full.revealedFullSentence()).isTrue();
        for (var evidence : List.of(partial, full)) {
            var rows = LearningObservation.dimensions(evidence, false, prior);
            assertThat(rows).filteredOn(r -> r.assisted() == 1).extracting(LearningObservation::code).containsExactly("ARTICLE");
            assertThat(rows).allSatisfy(r -> assertThat(r.assisted()).isLessThanOrEqualTo(r.resolved()));
        }
        assertThat(current.withReveal(new LanguageRevealContext(true, null), current).revealedTags()).isNull();
        // 배포 전 1차 일기 시도(visibleCorrectionTags == null)를 재작성할 때는 revealTracked를 true로 올리지 않는다.
        var legacyPrior = new LearningEvidence(LearningEvidence.VERSION, Set.of(ARTICLE), Map.of(ARTICLE, "the park"));
        var rewrittenAfterLegacy = current.withReveal(new LanguageRevealContext(false, List.of(0)), legacyPrior);
        assertThat(rewrittenAfterLegacy.revealedTags()).isNull();
        assertThat(rewrittenAfterLegacy.revealTracked()).isNull();
    }

    @Test
    void mergedSentencesAreComparableWhenBothEarlierSentencesSurvive() {
        assertThat(LearningObservation.comparable("I stayed home. Because it rained.",
                "I stayed home because it rained.")).isTrue();
        assertThat(LearningObservation.comparable("I stayed home. I stayed inside.",
                "I stayed home.")).isFalse();
        assertThat(LearningObservation.comparable("I stayed inside. I stayed home.",
                "I stayed home.")).isFalse();
        assertThat(LearningObservation.comparable("I stayed home. Because it rained. The streets flooded.",
                "The streets flooded. I stayed home because it rained.")).isFalse();
    }

    @Test
    void contentUsesOnlyVerifiedRequiredSlotsAndOneSelectedDepthSlot() {
        var meta = new com.writeloop.dto.PromptTaskMetaDto("ROUTINE",List.of("ACTION","CHANGE_CAUSE"),
                List.of("DETAIL","EXAMPLE","PLACE"),null,null,1);
        var slots = Map.of("ACTION",new SlotAssessmentValue("go home",SlotAssessmentStatus.SATISFIED),
                "CHANGE_CAUSE",new SlotAssessmentValue("because",SlotAssessmentStatus.GENERIC),
                "DETAIL",new SlotAssessmentValue(null,SlotAssessmentStatus.MISSING),
                "EXAMPLE",new SlotAssessmentValue(null,SlotAssessmentStatus.MISSING),
                "PLACE",new SlotAssessmentValue(null,SlotAssessmentStatus.MISSING));
        var diagnosis = new FeedbackDiagnosisResult(new TopicAssessment(TopicRelevance.ON_TOPIC,""),
                new StructureAssessment(StructureStatus.COMPLETE),new LanguageAssessment(List.of()));
        var decision = new MissionDecision(MissionKind.SLOT,List.of("ACTION"),List.of("CHANGE_CAUSE","DETAIL","EXAMPLE","PLACE"),
                "EXAMPLE",slots,null,null);
        var evidence = LearningEvidence.question(meta,new LearningContractResolution(decision,diagnosis,"",List.of()),List.of(),List.of());
        assertThat(evidence.errors()).containsOnlyKeys(REASON_SUPPORT,SPECIFIC_DETAIL);
        assertThat(evidence.focusedErrors()).containsExactly(SPECIFIC_DETAIL);
        var requiredOnly = new MissionDecision(MissionKind.SLOT,List.of("ACTION","DETAIL"),List.of("CHANGE_CAUSE"),
                "CHANGE_CAUSE",slots,null,null);
        var second = LearningEvidence.question(meta,new LearningContractResolution(requiredOnly,diagnosis,"",List.of()),List.of(),List.of());
        assertThat(second.errors()).containsOnlyKeys(REASON_SUPPORT);
        assertThat(second.eligible()).doesNotContain(SPECIFIC_DETAIL);
    }

    @Test
    void questionAtRowLimitOnlyCreditsConfirmedLanguageTags() {
        var step = new LanguageRevisionStep(LanguageIssueKind.GRAMMAR_LOCAL,"I go.","설명");
        var edit = new LanguageRevisionEdit(2,6,2,4,"goes","go");
        var correction = new ValidatedLanguageCorrection(step,edit,0,"I goes.", "I go.");
        var diagnosis = new FeedbackDiagnosisResult(new TopicAssessment(TopicRelevance.ON_TOPIC,""),
                new StructureAssessment(StructureStatus.COMPLETE),new LanguageAssessment(List.of(step)));
        var result = new LearningContractResolution(null,diagnosis,"I go.",Collections.nCopies(25,correction));
        var evidence = LearningEvidence.question(null,result,List.of("SUBJECT_VERB_AGREEMENT"),List.of(correction));
        assertThat(evidence.eligible()).containsExactly(SUBJECT_VERB_AGREEMENT);
        assertThat(evidence.errors()).containsOnlyKeys(SUBJECT_VERB_AGREEMENT);
    }

    @ParameterizedTest
    @EnumSource(value = LanguageIssueKind.class, names = {"GRAMMAR_LOCAL", "GRAMMAR_BLOCKING"})
    void completeQuestionWithWordOrderAndClauseLinkKeepsFullLanguageCoverage(LanguageIssueKind kind) {
        var before = "I bought yesterday some milk, I needed it.";
        var reordered = "I bought some milk yesterday, I needed it.";
        var linked = "I bought some milk yesterday because I needed it.";
        var orderStep = new LanguageRevisionStep(kind, reordered, "시간 표현의 위치를 옮겨요.");
        var linkStep = new LanguageRevisionStep(kind, linked, "이유를 나타내는 절을 연결해요.");
        var orderEdit = FeedbackRevisionDiffSupport.enclosingEdit(before, reordered,
                FeedbackRevisionDiffSupport.compareForValidation(before, reordered));
        var linkEdit = FeedbackRevisionDiffSupport.enclosingEdit(reordered, linked,
                FeedbackRevisionDiffSupport.compareForValidation(reordered, linked));
        var diagnosis = new FeedbackDiagnosisResult(new TopicAssessment(TopicRelevance.ON_TOPIC, ""),
                new StructureAssessment(StructureStatus.COMPLETE), new LanguageAssessment(List.of(orderStep, linkStep)));
        var result = new LearningContractResolution(null, diagnosis, linked, List.of(
                new ValidatedLanguageCorrection(orderStep, orderEdit, 0, before, reordered),
                new ValidatedLanguageCorrection(linkStep, linkEdit, 1, reordered, linked)));

        var evidence = LearningEvidence.question(null, result, List.of("WORD_ORDER", "CLAUSE_LINK"), result.languageCorrections());

        assertThat(evidence.errors()).containsOnlyKeys(WORD_ORDER, CLAUSE_LINK);
        assertThat(evidence.eligible()).hasSize(12);
    }

    @Test
    void mondayBeginsAtMidnightInSeoul() {
        var monday = Instant.parse("2026-12-06T15:00:00Z");
        assertThat(LearningProjection.week(monday)).isEqualTo(LocalDate.of(2026,12,7));
        assertThat(LearningProjection.week(monday.minusNanos(1))).isEqualTo(LocalDate.of(2026,11,30));
    }
}
