package com.writeloop.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.PromptDto;
import com.writeloop.dto.PromptHintDto;
import com.writeloop.dto.PromptHintItemDto;
import com.writeloop.dto.PromptSlotContractDto;
import com.writeloop.dto.PromptTaskMetaDto;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class CanonicalFeedbackContractTest {

    // 작업 053 명세: 슬롯 선택지는 질문과 관계없이 전체 슬롯 코드 20개(표시 순서)다.
    private static final List<String> ALL_SLOTS = List.of(
            "ACTION", "CHOICE", "GOAL", "PROBLEM", "OPINION", "PLAN", "SOLUTION", "ADVANTAGE", "DISADVANTAGE",
            "BEFORE_STATE", "NOW_STATE", "CHANGE_CAUSE", "ADDITIONAL_ACTION", "SPECIFIC_TIME", "PLACE", "REASON",
            "DETAIL", "EXAMPLE", "FEELING", "RESULT"
    );

    private final ObjectMapper objectMapper = new ObjectMapper();
    private final CanonicalFeedbackContract contract = new CanonicalFeedbackContract(objectMapper);

    @Test
    void schemaContainsOnlyCanonicalLlmResponsibilities() {
        JsonNode schema = objectMapper.valueToTree(contract.schema(prompt()));
        JsonNode properties = schema.path("properties");
        List<String> names = new ArrayList<>();
        properties.fieldNames().forEachRemaining(names::add);

        assertThat(names).containsExactlyInAnyOrder(
                "topicAssessment",
                "structureAssessment",
                "languageAssessment",
                "strengths",
                "refinementExpressions",
                "slotAssessments",
                "missionSupport",
                "enrichmentSupport",
                "modelAnswer",
                "modelAnswerKo",
                "answerKo"
        );
        assertThat(properties.path("enrichmentSupport").path("items").path("properties")
                .path("slot").path("enum"))
                .extracting(JsonNode::asText)
                .containsExactlyElementsOf(ALL_SLOTS);
        assertThat(properties.has("grammarIssues")).isFalse();
        assertThat(properties.has("correctedAnswer")).isFalse();
        assertThat(properties.has("missionDecision")).isFalse();
        assertThat(properties.path("structureAssessment").path("required"))
                .extracting(JsonNode::asText)
                .containsExactly("status");
        JsonNode languageAssessment = properties.path("languageAssessment");
        assertThat(languageAssessment.at("/properties/revisionSteps/items/properties/errorTag/type"))
                .extracting(JsonNode::asText).containsExactly("string", "null");
        assertThat(languageAssessment.at("/properties/revisionSteps/items/additionalProperties").booleanValue()).isFalse();
        assertThat(languageAssessment.path("required"))
                .extracting(JsonNode::asText)
                .containsExactly("revisionSteps");
        assertThat(languageAssessment.path("properties").path("revisionSteps").path("maxItems").asInt())
                .isEqualTo(25);
        assertThat(languageAssessment.path("properties").path("revisionSteps")
                .path("items").path("properties").path("kind").path("enum"))
                .extracting(JsonNode::asText)
                .containsExactly("STRUCTURE", "GRAMMAR_BLOCKING", "GRAMMAR_LOCAL");
        assertThat(languageAssessment.path("properties").path("revisionSteps")
                .path("items").path("required"))
                .extracting(JsonNode::asText)
                .containsExactlyInAnyOrder("kind", "before", "after", "reasonKo", "errorTag");
        assertThat(languageAssessment.path("properties").path("revisionSteps")
                .path("items").path("properties").has("code")).isFalse();
        assertThat(languageAssessment.path("properties").path("revisionSteps")
                .path("items").path("properties").has("instructionKo")).isFalse();
        assertThat(languageAssessment.path("properties").has("revisedAnswer")).isFalse();
        assertThat(languageAssessment.path("properties").has("issues")).isFalse();
        JsonNode refinementItem = properties.path("refinementExpressions").path("items");
        assertThat(refinementItem.path("required"))
                .extracting(JsonNode::asText)
                .containsExactlyInAnyOrder("expression", "meaningKo", "guidanceKo", "exampleEn");
        assertThat(refinementItem.path("properties").has("exampleKo")).isFalse();
        JsonNode slotSupportItem = properties.path("missionSupport").path("items");
        assertThat(properties.path("missionSupport").path("maxItems").asInt()).isEqualTo(1);
        assertThat(slotSupportItem.path("properties").path("slot").path("enum"))
                .extracting(JsonNode::asText)
                .containsExactlyElementsOf(ALL_SLOTS);
        assertThat(slotSupportItem.path("required"))
                .extracting(JsonNode::asText)
                .containsExactlyInAnyOrder(
                        "slot",
                        "title",
                        "whyKo",
                        "instructionKo",
                        "skeletonEn",
                        "skeletonKo",
                        "suggestedPhrases"
                );
        assertThat(slotSupportItem.path("properties").has("exampleEn")).isFalse();
        assertThat(slotSupportItem.path("properties").has("targetHintKo")).isFalse();
        assertThat(schema.path("required")).hasSize(names.size());
    }

    @Test
    void promptDefinesUniqueSequentialPatches() {
        assertThat(contract.developerPrompt().replaceAll("\\s+", " "))
                .contains("languageAssessment.revisionSteps is the only authoritative language revision")
                .contains("occurring exactly once")
                .contains("one or two surrounding words")
                .contains("Do not copy a whole sentence")
                .contains("preserve all earlier corrections exactly")
                .contains("at most 25 steps")
                .contains("Order steps by kind")
                .contains("\"I'm like eat\" -> \"I like eating\"");
    }

    @Test
    void promptKeepsNaturalnessOutOfRequiredLanguageCorrections() {
        assertThat(contract.developerPrompt().replaceAll("\\s+", " "))
                .contains("If it can, do not revise it")
                .contains("practice a five-minute conversation")
                .contains("optional alternative in refinementExpressions")
                .contains("They are optional for the learner to use and never block completion");
    }

    // 작업 057 결정 1(03-main-decision.md)로 고침: 추천 표현은 완료일 때 2~3개(스키마 최대 3), "2개에서 멈추지 말라" 대신 "two or three".
    @Test
    void schemaAndPromptRequireTwoOrThreeDiverseRefinementExpressions() {
        JsonNode refinementExpressions = objectMapper.valueToTree(contract.schema(prompt()))
                .path("properties")
                .path("refinementExpressions");

        assertThat(refinementExpressions.path("minItems").asInt(-1)).isEqualTo(0);
        assertThat(refinementExpressions.path("maxItems").asInt(-1)).isEqualTo(3);
        assertThat(contract.developerPrompt().replaceAll("\\s+", " "))
                .contains("two or three")
                .contains("one useful vocabulary, collocation, or phrasal expression")
                .contains("one sentence frame, connector, emphasis, contrast, reason, result, or detail-building expression")
                .doesNotContain("do not stop at two")
                .contains("without adding new facts")
                .contains("Do not recommend wording the learner already used");
    }

    @Test
    void promptKeepsStructureTopicAndSlotRules() {
        assertThat(contract.developerPrompt().replaceAll("\\s+", " "))
                .contains("An imperative sentence can be structurally complete")
                .contains("changes the actor to implicit \"you\"")
                .contains("skeletonKo must be a Korean-language scaffold containing Hangul")
                .contains("Fixed context already supplied by the question")
                .contains("smallest exact learner-answer span")
                .contains("preserve the learner's incorrect original wording in evidence");
    }

    // 쓰기 3개 모드 말투 통일: 학습자에게 보이는 한국어 설명은 해요체, 번역은 영어 원문을 따른다.
    @Test
    void promptAlignsLearnerFacingKoreanToTheSharedTone() {
        assertThat(contract.developerPrompt().replaceAll("\\s+", " "))
                .contains("Learner-facing Korean (reasonKo, whyKo, instructionKo, guidanceKo and strengths)")
                .contains("해요체 sentences ending in ~요 that fit a mobile card")
                .contains("Never use formal endings (~습니다, ~합니다, ~하십시오), 반말, empty praise")
                .contains("Translations and glosses (answerKo, modelAnswerKo, skeletonKo, meaningKo) follow the English instead");
    }

    @Test
    void promptAllowsBasicGrammarTermsAtEveryLevelWithoutGivingAwayTheMissingWord() {
        assertThat(contract.developerPrompt().replaceAll("\\s+", " "))
                .contains("At every level, you may use basic grammar terms (" + KoreanCoachingTone.BASIC_TERMS + ")")
                .contains("never use academic jargon (" + KoreanCoachingTone.ACADEMIC_TERMS + ") or the tone of an exam answer key")
                .contains("For \"look the sky\", write \"'look' 뒤에 대상을 붙일 때는 알맞은 전치사가 필요해요.\"")
                .contains("or \"과거 시제를 알맞게 고쳤어요.\"")
                .doesNotContain("without grammar terms", "At I,", "A, B or C", "짧은 말이 하나 더 필요해요",
                        "terminology rules for question.difficulty", "without grammar jargon or internal codes", "avoid grammar terminology",
                        "and grammar terms (동명사", "or grammar terms such as 부정사");
    }

    @Test
    void reasonKoGivesOneSpellingClueWithoutDisclosingTheAnswer() {
        assertThat(contract.developerPrompt().replaceAll("\\s+", " "))
                .containsSubsequence("By default (first attempt or scaffoldTier 1–2)",
                        "For spelling errors, give one short Korean sentence without revealing the full corrected word",
                        "when previousAttempt.scaffoldTier is 3 for a repeated LANGUAGE_FIX, nearly complete guidance is allowed")
                .contains("Never just say \"철자를 확인해 봐요.\"")
                .contains("Prefer a clear root, prefix, suffix, word family or spelling rule")
                .contains("Never invent or force an etymology")
                .contains("point out only the position, letter order, missing or doubled letters")
                .contains("For \"freind\", say \"가운데 'e'와 'i'의 순서가 바뀌었어요.\"");
    }

    @Test
    void schemaRequiresEveryConfiguredSlotAndTwoSuggestedPhrases() {
        JsonNode properties = objectMapper.valueToTree(contract.schema(prompt())).path("properties");
        JsonNode slotAssessments = properties.path("slotAssessments");

        assertThat(slotAssessments.path("type").asText()).isEqualTo("array");
        JsonNode slotAssessmentItem = slotAssessments.path("items");
        assertThat(slotAssessmentItem.path("required"))
                .extracting(JsonNode::asText)
                .containsExactlyInAnyOrder("slot", "evidence", "verdict");
        assertThat(slotAssessmentItem.path("properties").path("slot").path("enum"))
                .extracting(JsonNode::asText)
                .containsExactlyElementsOf(ALL_SLOTS);
        assertThat(slotAssessmentItem.path("properties").path("verdict").path("enum"))
                .extracting(JsonNode::asText)
                .containsExactly("SATISFIED", "GENERIC", "MISSING");
        assertThat(slotAssessmentItem.path("properties").has("support")).isFalse();
        assertThat(properties.path("missionSupport").path("items").path("properties")
                .path("suggestedPhrases").path("minItems").asInt()).isEqualTo(2);
    }

    @Test
    void userPromptCarriesQuestionMetadataAndNotBackendDecisions() throws Exception {
        JsonNode payload = objectMapper.readTree(contract.userPrompt(
                prompt(),
                "I take a walk.",
                List.of()
        ));

        assertThat(payload.path("question").has("id")).isFalse();
        assertThat(payload.path("learnerAnswer").asText()).isEqualTo("I take a walk.");
        assertThat(payload.path("question").path("questionEn").asText())
                .isEqualTo("What do you usually do after work and why?");
        assertThat(payload.path("questionContract").path("requiredSlots").get(0).asText())
                .isEqualTo("ACTION");
        assertThat(payload.path("questionContract").path("slotContracts").path("REASON")
                .path("semanticRole").asText())
                .isEqualTo("The learner's reason for the usual action.");
        assertThat(payload.has("attemptIndex")).isFalse();
        assertThat(payload.has("previousAnswer")).isFalse();
        assertThat(payload.has("previousCoachingSummary")).isFalse();
        assertThat(payload.has("missionDecision")).isFalse();
    }

    @Test
    void userPromptSendsOnlyTheReadableHintContent() throws Exception {
        JsonNode payload = objectMapper.readTree(contract.userPrompt(
                prompt(),
                "I take a walk.",
                List.of(new PromptHintDto(
                        "hint-1",
                        "prompt-1",
                        "VOCAB_PHRASE",
                        "Useful phrases",
                        1,
                        List.of(new PromptHintItemDto(
                                "item-1", "hint-1", "PHRASE", "take a walk", "산책하다", "tip", "I take a walk.", "walk", 1
                        ))
                ))
        ));

        JsonNode hint = payload.path("promptHints").get(0);
        assertThat(hint.path("type").asText()).isEqualTo("VOCAB_PHRASE");
        assertThat(hint.has("id")).isFalse();
        assertThat(hint.has("displayOrder")).isFalse();
        assertThat(hint.path("items").get(0).path("content").asText()).isEqualTo("take a walk");
        assertThat(hint.path("items").get(0).has("hintId")).isFalse();
    }

    @Test
    void promptExplainsDifficultyHintsAndEnrichment() {
        String prompt = contract.developerPrompt();

        assertThat(CanonicalFeedbackContract.REFERENCE_RULES).contains("- difficulty is the learner's level: I = beginner");
        assertThat(prompt).contains(CanonicalFeedbackContract.REFERENCE_RULES.strip());
        assertThat(prompt).contains("promptHints are the hints the learner could see while writing");
        assertThat(prompt).contains("never count as slot evidence");
        assertThat(prompt).contains("Enrichment support rules:");
    }

    @Test
    void contractRetryPromptIncludesDiffContractAndFailureReason() throws Exception {
        String originalPrompt = contract.userPrompt(
                prompt(),
                "i take phill to stay focus.",
                List.of()
        );
        String rejectedOutput = """
                {
                  "languageAssessment": {
                    "revisionSteps": [{
                      "kind": "GRAMMAR_LOCAL",
                      "answerAfter": "I take a pill to stay focused.",
                      "reasonKo": "철자를 고쳐야 합니다."
                    }]
                  }
                }
                """;

        JsonNode payload = objectMapper.readTree(contract.contractRetryPrompt(
                originalPrompt,
                rejectedOutput,
                "revision step 1 revises an earlier protected range"
        ));

        assertThat(payload.path("requestType").asText()).isEqualTo("CANONICAL_CONTRACT_RETRY");
        assertThat(payload.path("retryInstruction").path("validationError").asText())
                .contains("protected range");
        assertThat(payload.path("retryInstruction").path("requiredAction").asText())
                .contains("match the current answer exactly once")
                .contains("Preserve every earlier correction exactly");
        assertThat(payload.path("originalInput").path("learnerAnswer").asText())
                .isEqualTo("i take phill to stay focus.");
        assertThat(payload.path("rejectedOutput").path("languageAssessment")
                .path("revisionSteps").get(0).path("answerAfter").asText())
                .isEqualTo("I take a pill to stay focused.");
    }

    @Test
    void parsesCanonicalLanguagePatch() throws Exception {
        CanonicalLlmOutput output = contract.parse(canonicalJson("""
                "languageAssessment": {
                  "revisionSteps": [{
                    "kind": "GRAMMAR_LOCAL",
                    "before": "I goes", "after": "I go",
                    "reasonKo": "I 뒤에는 동사원형이 필요해요."
                  }]
                },
                """));

        assertThat(output.diagnosis().structureAssessment().status())
                .isEqualTo(StructureStatus.COMPLETE);
        assertThat(output.diagnosis().languageAssessment().revisionSteps()).singleElement()
                .satisfies(step -> {
                    assertThat(step.kind()).isEqualTo(LanguageIssueKind.GRAMMAR_LOCAL);
                    assertThat(step.before()).isEqualTo("I goes");
                    assertThat(step.after()).isEqualTo("I go");
                    assertThat(step.answerAfter()).isNull();
                });
        assertThat(output.diagnosis().strongestGrammarImpact()).isEqualTo(GrammarImpact.LOCAL);
    }

    @Test
    void derivesBlockingImpactFromUnifiedLanguageIssues() throws Exception {
        CanonicalLlmOutput output = contract.parse(canonicalJson("""
                "languageAssessment": {
                  "revisionSteps": [
                    {
                      "kind": "GRAMMAR_BLOCKING",
                      "answerAfter": "I do not work today.",
                      "reasonKo": "어순 때문에 의미가 막혀요."
                    }
                  ]
                },
                """));

        assertThat(output.diagnosis().strongestGrammarImpact()).isEqualTo(GrammarImpact.BLOCKING);
    }

    @Test
    void parsesFragmentWithUnifiedStructureIssue() throws Exception {
        CanonicalLlmOutput output = contract.parse("""
                {
                  "topicAssessment": {"status": "ON_TOPIC", "reasonKo": "질문에 관련된 답이에요."},
                  "structureAssessment": {"status": "FRAGMENT"},
                  "languageAssessment": {
                    "revisionSteps": [{
                      "kind": "STRUCTURE",
                      "answerAfter": "After work, I usually eat noodles.",
                      "reasonKo": "주어와 동사가 필요해요."
                    }]
                  },
                  "strengths": [],
                  "refinementExpressions": [],
                  "slotAssessments": [
                    {"slot": "ACTION", "evidence": "noodles", "verdict": "SATISFIED"},
                    {"slot": "REASON", "evidence": "", "verdict": "MISSING"}
                  ],
                  "missionSupport": [{
                    "slot": "REASON",
                    "title": "이유 더하기",
                    "whyKo": "이유가 필요해요.",
                    "instructionKo": "구체적인 이유를 쓰세요.",
                    "skeletonEn": "I eat noodles because ____.",
                    "skeletonKo": "저는 ____ 때문에 국수를 먹어요.",
                    "suggestedPhrases": [
                      {"phrase": "they are quick", "meaningKo": "빨리 준비돼요"},
                      {"phrase": "I like the taste", "meaningKo": "맛을 좋아해요"}
                    ]
                  }],
                  "modelAnswer": "After work, I usually eat noodles because they are quick.",
                  "modelAnswerKo": "퇴근 후에는 빨리 준비할 수 있어서 보통 국수를 먹어요."
                }
                """);

        assertThat(output.diagnosis().structureAssessment().status()).isEqualTo(StructureStatus.FRAGMENT);
        assertThat(output.diagnosis().languageAssessment().revisionSteps()).singleElement()
                .satisfies(step -> assertThat(step.kind()).isEqualTo(LanguageIssueKind.STRUCTURE));
        assertThat(output.slotAssessments().values().get("REASON").status())
                .isEqualTo(SlotAssessmentStatus.MISSING);
        assertThat(output.slotAssessments().missionSupport().slot()).isEqualTo("REASON");
        assertThat(output.slotAssessments().missionSupport().support().isComplete()).isTrue();
    }

    @Test
    void parsesLearnerAnswerTranslationAndTreatsMissingAsAbsent() throws Exception {
        CanonicalLlmOutput translated = contract.parse("""
                {
                  "topicAssessment": {"status": "ON_TOPIC", "reason": "Relevant answer"},
                  "structureAssessment": {"status": "COMPLETE"},
                  "languageAssessment": {"revisionSteps": []},
                  "strengths": [],
                  "refinementExpressions": [],
                  "slotAssessments": [],
                  "modelAnswer": "",
                  "modelAnswerKo": "",
                  "answerKo": "  퇴근 후에 피곤해서 집에 가요.  "
                }
                """);
        CanonicalLlmOutput withoutTranslation = contract.parse(canonicalJson("""
                "languageAssessment": {"revisionSteps": []},
                """));

        assertThat(translated.content().answerKo()).isEqualTo("퇴근 후에 피곤해서 집에 가요.");
        assertThat(withoutTranslation.content().answerKo()).isNull();
    }

    @Test
    void schemaWritesLearnerAnswerTranslationLastAndPromptAsksForEveryAttempt() {
        JsonNode schema = objectMapper.valueToTree(contract.schema(prompt()));
        List<String> names = new ArrayList<>();
        schema.path("properties").fieldNames().forEachRemaining(names::add);

        assertThat(names.get(names.size() - 1)).isEqualTo("answerKo");
        assertThat(schema.path("properties").path("answerKo").path("type").asText()).isEqualTo("string");
        assertThat(schema.path("required")).extracting(JsonNode::asText).contains("answerKo");
        assertThat(contract.developerPrompt().replaceAll("\\s+", " "))
                .contains("For every answer, write answerKo last")
                .contains("natural Korean translation of the untouched learnerAnswer");
    }

    private String canonicalJson(String languageAssessment) {
        return """
                {
                  "topicAssessment": {"status": "ON_TOPIC", "reasonKo": "Relevant answer"},
                  "structureAssessment": {"status": "COMPLETE"},
                  %s
                  "strengths": [],
                  "refinementExpressions": [],
                  "slotAssessments": [],
                  "modelAnswer": "I go home because I am tired.",
                  "modelAnswerKo": "피곤해서 집에 가요."
                }
                """.formatted(languageAssessment);
    }

    @Test
    void softPassHintFollowsRewriteEligibilityAndLeavesFirstDraftUnchanged() throws Exception {
        var language = new PreviousAttemptContext("I buys apple.", MissionKind.LANGUAGE_FIX, null, List.of());
        var slot = new PreviousAttemptContext("I buy apple.", MissionKind.SLOT, "REASON", List.of());
        String answer = "I buy apple because it is fresh.";
        String path = "/completionPolicy/localGrammarPass";

        assertThat(contract.userPrompt(prompt(), answer, List.of(), null, null, 1))
                .doesNotContain("completionPolicy");
        assertThat(contract.userPrompt(prompt(), " I buys apple. ", List.of(), language, null, 2))
                .doesNotContain("completionPolicy");
        assertThat(contract.userPrompt(prompt(), slot.answer(), List.of(), slot, null, 3))
                .doesNotContain("completionPolicy");
        assertThat(objectMapper.readTree(contract.userPrompt(prompt(), answer, List.of(), language, null, 2))
                .at(path).asText()).isEqualTo("ANY_LOCAL");
        assertThat(objectMapper.readTree(contract.userPrompt(prompt(), answer, List.of(), slot, null, 2))
                .at(path).asText()).isEqualTo("SINGLE_ARTICLE_OR_NOUN_NUMBER");
        assertThat(objectMapper.readTree(contract.userPrompt(prompt(), answer, List.of(), slot, null, 3))
                .at(path).asText()).isEqualTo("ANY_LOCAL");
    }

    @Test
    void developerPromptKeepsDiagnosisAndRequestsStepSevenMaterialOnSoftPass() {
        assertThat(contract.developerPrompt().replaceAll("\\s+", " "))
                .contains("Soft pass exception for steps 3 and 6", "go directly to step 7",
                        "all requiredSlots SATISFIED", "at least minimumDepthSlots depth slots SATISFIED",
                        "GRAMMAR_LOCAL steps with no STRUCTURE or GRAMMAR_BLOCKING",
                        "completionPolicy.localGrammarPass: ANY_LOCAL",
                        "SINGLE_ARTICLE_OR_NOUN_NUMBER allows exactly one step with errorTag ARTICLE or NOUN_NUMBER",
                        "Never omit or hide errors in languageAssessment.revisionSteps",
                        "backend decides final completion and minorTips",
                        "Only for a complete answer (step 7, including a soft pass), write enrichmentSupport for the first unresolved depth slot",
                        "modelAnswer, modelAnswerKo and at least two refinementExpressions in this same response");
    }

    @Test
    void omitsMissingProfileByteForByteAndKeepsTheQuestionPrefixForPersonalization() throws Exception {
        String legacy = """
                {"question":{"difficulty":"","questionEn":"","questionKo":"","topicCategory":"","topicDetail":""},\
                "questionContract":{"answerMode":"GENERAL_DESCRIPTION","requiredSlots":[],"depthSlots":[],\
                "minimumDepthSlots":0,"slotContracts":{}},"promptHints":[],"learnerAnswer":"I walk."}""";
        assertThat(contract.userPrompt(null, "I walk.", List.of(), null, null, 1)).isEqualTo(legacy);
        var profile = new LearnerFeedbackProfile(List.of(LearningTag.ARTICLE), List.of(LearningTag.VERB_TENSE), "STEADY");
        var prior = new PreviousAttemptContext("I walking.", MissionKind.LANGUAGE_FIX, null, List.of());
        String personalized = contract.userPrompt(null, "I walk.", List.of(), prior, profile, 2);
        assertThat(personalized).startsWith(legacy.substring(0, legacy.indexOf("\"learnerAnswer\"")) + "\"learnerProfile\":")
                .contains("\"chronicWeakTags\":[\"ARTICLE\"],\"recentlyImprovedTags\":[\"VERB_TENSE\"],\"exposureBand\":\"STEADY\"},\"previousAttempt\"")
                .endsWith(",\"learnerAnswer\":\"I walk.\"}");
        assertThat(contract.userPrompt(null, "I walk.", List.of(), null, profile, 2)).contains("\"attemptNo\":2");
        assertThat(contract.developerPrompt()).contains("ARTICLE=" + LearningTag.ARTICLE.label);
    }

    @Test
    void promptLeavesRoomForReusablePhrasesInTheBlank() {
        assertThat(contract.developerPrompt().replaceAll("\\s+", " "))
                .contains("Design the skeletonEn blank for a reusable phrase or collocation of 2-4 words")
                .contains("Avoid single-noun slots like \"at ____\" or \"with ____\"")
                .contains("For \"I eat lunch ____.\" use \"at a nearby cafe\" or \"with my coworkers\"")
                .contains("never repeat words around the blank")
                .doesNotContain("I eat lunch at ____.", "use \"home\"");
    }

    @Test
    void promptRequiresDistinctEverydayPhrasesEvenForBeginners() {
        assertThat(contract.developerPrompt().replaceAll("\\s+", " "))
                .contains("Even at I / A, never offer a basic noun alone")
                .contains("everyday expressions Korean learners can reuse across situations")
                .contains("Each chip must offer a distinct meaning or angle on the target slot")
                .contains("Never pad the list by joining earlier chips with \"and\" or \"or\"");
    }

    @Test
    void promptAlignsNonDisclosureReasonKoRetryStrengthsDifficultyScaffoldingAndContrastiveGuidance() {
        String normalized = contract.developerPrompt().replaceAll("\\s+", " ");
        assertThat(normalized)
                .contains("do not reveal the exact replacement answer word from after inside reasonKo")
                .contains("Exceptions: for STRUCTURE repairs or word-choice swaps")
                .contains("when previousAttempt.scaffoldTier is 3 for a repeated LANGUAGE_FIX, nearly complete guidance is allowed")
                .contains("When previousAttempt is present and the current answer improved over it, point out one concrete improvement")
                .contains("Fade scaffolding by question.difficulty for missionSupport and enrichmentSupport")
                .contains("I / A: provide a complete sentence frame")
                .contains("B: do not write the whole sentence for the learner")
                .contains("C: never give unstated arbitrary events, places, or object noun phrases")
                .contains("Exception: when previousAttempt.scaffoldTier >= 2 for a repeated slot mission")
                .contains("contrast the expression 1:1 with the learner's original wording");
        assertThat(CanonicalFeedbackContract.REFERENCE_RULES.replaceAll("\\s+", " "))
                .contains("contrast the expression 1:1 with the learner's original wording");
    }

    private PromptDto prompt() {
        return new PromptDto(
                "prompt-1",
                "Daily life",
                "Daily life",
                "Routine",
                "A",
                "What do you usually do after work and why?",
                "퇴근 후 보통 무엇을 하고 왜 그렇게 하나요?",
                "",
                null,
                new PromptTaskMetaDto(
                        "ROUTINE",
                        List.of("ACTION"),
                        List.of("REASON"),
                        "PRESENT_SIMPLE",
                        "FIRST_PERSON",
                        1,
                        Map.of(
                                "ACTION", new PromptSlotContractDto(
                                        "The learner's usual action after work.",
                                        "The answer states an action the learner usually performs after work.",
                                        "학습자가 퇴근 후 하는 행동.",
                                        "행동을 분명히 제시하면 충족."
                                ),
                                "REASON", new PromptSlotContractDto(
                                        "The learner's reason for the usual action.",
                                        "The answer gives a concrete motivation that explains why the learner performs the action.",
                                        "그 행동을 하는 이유.",
                                        "구체적인 이유를 제시하면 충족."
                                )
                        )
                )
        );
    }
}
