package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.time.*;
import java.util.*;

import static com.writeloop.service.LearningTag.*;
import static org.assertj.core.api.Assertions.assertThat;

class LearningEvidenceTest {
    private final ObjectMapper mapper = new ObjectMapper();
    private final OpenAiDiaryFeedbackEngine diary = new OpenAiDiaryFeedbackEngine(mapper,"","","","",1);
    private final DiaryFeedbackPromptContext context = new DiaryFeedbackPromptContext("id",1,"",LocalDate.now(),"",
            "I walk to park. I buy milk.",null,false);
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
        assertThat(review("DIARY_CLEAR_BASIC",cap).evidence().eligible()).containsExactly(ARTICLE);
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
        var evidence = LearningEvidence.question(meta,new LearningContractResolution(decision,diagnosis,"",List.of()),List.of());
        assertThat(evidence.errors()).containsOnlyKeys(REASON_SUPPORT,SPECIFIC_DETAIL);
        var requiredOnly = new MissionDecision(MissionKind.SLOT,List.of("ACTION","DETAIL"),List.of("CHANGE_CAUSE"),
                "CHANGE_CAUSE",slots,null,null);
        var second = LearningEvidence.question(meta,new LearningContractResolution(requiredOnly,diagnosis,"",List.of()),List.of());
        assertThat(second.errors()).containsOnlyKeys(REASON_SUPPORT);
        assertThat(second.eligible()).doesNotContain(SPECIFIC_DETAIL);
    }

    @Test
    void questionAtRowLimitOnlyCreditsConfirmedLanguageTags() {
        var step = new LanguageRevisionStep(LanguageIssueKind.GRAMMAR_LOCAL,"I go.","설명");
        var edit = new LanguageRevisionEdit(2,6,2,4,"goes","go");
        var correction = new ValidatedLanguageCorrection(step,edit,0,"I goes.");
        var diagnosis = new FeedbackDiagnosisResult(new TopicAssessment(TopicRelevance.ON_TOPIC,""),
                new StructureAssessment(StructureStatus.COMPLETE),new LanguageAssessment(List.of(step)));
        var result = new LearningContractResolution(null,diagnosis,"I go.",Collections.nCopies(25,correction));
        var evidence = LearningEvidence.question(null,result,List.of("SUBJECT_VERB_AGREEMENT"));
        assertThat(evidence.eligible()).containsExactly(SUBJECT_VERB_AGREEMENT);
        assertThat(evidence.errors()).containsOnlyKeys(SUBJECT_VERB_AGREEMENT);
    }

    @Test
    void mondayBeginsAtMidnightInSeoul() {
        var monday = Instant.parse("2026-12-06T15:00:00Z");
        assertThat(LearningProjection.week(monday)).isEqualTo(LocalDate.of(2026,12,7));
        assertThat(LearningProjection.week(monday.minusNanos(1))).isEqualTo(LocalDate.of(2026,11,30));
    }
}
