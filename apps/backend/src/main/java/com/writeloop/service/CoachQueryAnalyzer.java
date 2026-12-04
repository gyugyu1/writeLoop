package com.writeloop.service;

import com.writeloop.dto.PromptDto;
import org.springframework.stereotype.Component;

import java.util.EnumMap;
import java.util.EnumSet;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.stream.Collectors;

import static com.writeloop.service.CoachTextMatcher.containsAny;
import static com.writeloop.service.CoachTextMatcher.normalizeText;

@Component
class CoachQueryAnalyzer {

    enum QueryMode {
        WRITING_SUPPORT,
        IDEA_SUPPORT,
        MEANING_LOOKUP
    }

    enum IntentCategory {
        STARTER("starter"),
        REASON("reason"),
        EXAMPLE("example"),
        OPINION("opinion"),
        COMPARISON("comparison"),
        HABIT("habit"),
        FUTURE("future"),
        DETAIL("detail"),
        STRUCTURE("structure"),
        BALANCE("balance");

        private final String key;

        IntentCategory(String key) {
            this.key = key;
        }

        String key() {
            return key;
        }
    }

    enum ActionFamily {
        UNKNOWN,
        SOCIALIZE,
        LEARN,
        SLEEP,
        STUDY,
        REST,
        GROWTH_CAPABILITY,
        REDUCE_MANAGE,
        STATE_CHANGE,
        VISIT_INTEREST
    }

    enum MeaningSlot {
        TARGET,
        TOPIC,
        QUALIFIER
    }

    record LookupDetection(QueryMode mode, String cue) {
    }

    record MeaningFrame(
            ActionFamily family,
            String surfaceMeaning,
            EnumMap<MeaningSlot, String> sourceSlots
    ) {
    }

    record TranslationResult(String sourceText, String englishText, boolean resolved) {
    }

    record MeaningLookupSpec(
            LookupDetection detection,
            MeaningFrame frame,
            EnumMap<MeaningSlot, TranslationResult> translations
    ) {
    }

    record CoachQueryAnalysis(
            String rawQuestion,
            String normalizedQuestion,
            EnumSet<IntentCategory> intents,
            LookupDetection detection,
            Optional<MeaningLookupSpec> lookup
    ) {
        Set<String> intentKeys() {
            return intents.stream()
                    .map(IntentCategory::key)
                    .collect(Collectors.toCollection(LinkedHashSet::new));
        }

        QueryMode queryMode() {
            return detection.mode();
        }
    }

    CoachQueryAnalysis analyze(PromptDto prompt, String userQuestion) {
        String rawQuestion = userQuestion == null ? "" : userQuestion.trim();
        String normalizedQuestion = normalizeText(rawQuestion);
        EnumSet<IntentCategory> userIntents = CoachQueryPatterns.inferIntentCategories(rawQuestion);
        EnumSet<IntentCategory> intents = userIntents.isEmpty()
                ? CoachQueryPatterns.inferIntentCategories(prompt.questionEn() + " " + prompt.questionKo() + " " + prompt.tip())
                : userIntents;
        String promptContext = normalizeText(
                prompt.topic() + " " + prompt.questionEn() + " " + prompt.questionKo() + " " + prompt.tip()
        );
        LookupDetection detection = detectLookup(rawQuestion, normalizedQuestion, promptContext, userIntents);
        Optional<MeaningLookupSpec> lookup = detection.mode() == QueryMode.MEANING_LOOKUP
                ? Optional.of(buildLookupSpec(promptContext, rawQuestion, normalizedQuestion, detection))
                : Optional.empty();

        return new CoachQueryAnalysis(rawQuestion, normalizedQuestion, intents, detection, lookup);
    }

    EnumSet<IntentCategory> resolveIntentCategories(PromptDto prompt, String userQuestion) {
        EnumSet<IntentCategory> userIntents = CoachQueryPatterns.inferIntentCategories(userQuestion);
        if (!userIntents.isEmpty()) {
            return userIntents;
        }
        return CoachQueryPatterns.inferIntentCategories(prompt.questionEn() + " " + prompt.questionKo() + " " + prompt.tip());
    }

    private LookupDetection detectLookup(
            String rawQuestion,
            String normalizedQuestion,
            String promptContext,
            EnumSet<IntentCategory> intents
    ) {
        String compactQuestion = CoachQueryPatterns.compactText(rawQuestion);
        if (normalizedQuestion.isBlank()) {
            return new LookupDetection(QueryMode.WRITING_SUPPORT, "empty");
        }

        boolean structureCue = CoachQueryPatterns.hasExpandedStructureCue(normalizedQuestion, compactQuestion);
        boolean supportMeta = CoachQueryPatterns.hasSupportMetaCue(normalizedQuestion, compactQuestion);
        boolean ideaSupportCue = CoachQueryPatterns.hasExpandedIdeaSupportCue(normalizedQuestion, compactQuestion);
        boolean explicitLookup = CoachQueryPatterns.hasLookupSayCue(normalizedQuestion, compactQuestion);
        boolean meaningKeyword = CoachQueryPatterns.hasMeaningKeywordCue(normalizedQuestion, compactQuestion);
        boolean expressionLookupCue = CoachQueryPatterns.hasMeaningExpressionCue(normalizedQuestion, compactQuestion, intents);
        boolean implicitLookup = CoachQueryPatterns.looksLikeImplicitMeaningLookup(normalizedQuestion, compactQuestion, promptContext, intents);
        boolean hybridCompanionCue = CoachQueryPatterns.hasExpandedHybridCompanionCue(normalizedQuestion, compactQuestion);
        boolean meaningLikeCue = explicitLookup || meaningKeyword || expressionLookupCue || implicitLookup;
        boolean hybridRequest = ((supportMeta || structureCue) && meaningLikeCue)
                || (hybridCompanionCue && CoachQueryPatterns.hasSupportStyleIntent(intents) && meaningLikeCue);

        if (hybridRequest) {
            return new LookupDetection(QueryMode.MEANING_LOOKUP, "hybrid_meaning_support");
        }

        if (structureCue) {
            return new LookupDetection(QueryMode.WRITING_SUPPORT, "structure_override");
        }

        if (ideaSupportCue) {
            return new LookupDetection(QueryMode.IDEA_SUPPORT, "idea_support");
        }

        if (explicitLookup) {
            return new LookupDetection(QueryMode.MEANING_LOOKUP, "say_in_english");
        }

        if (meaningKeyword) {
            return new LookupDetection(QueryMode.MEANING_LOOKUP, "meaning_keyword");
        }

        if (supportMeta) {
            return new LookupDetection(QueryMode.WRITING_SUPPORT, "support_meta");
        }

        if (expressionLookupCue) {
            return new LookupDetection(QueryMode.MEANING_LOOKUP, "expression_lookup");
        }

        if (implicitLookup) {
            return new LookupDetection(QueryMode.MEANING_LOOKUP, "implicit_meaning_statement");
        }

        if (containsAny(normalizedQuestion, "\uD45C\uD604", "\uB2E8\uC5B4", "expression", "phrase", "word")
                && !CoachQueryPatterns.hasSupportStyleIntent(intents)
                && containsAny(
                        compactQuestion,
                        "\uB77C\uB294\uD45C\uD604", "\uB2E4\uB294\uD45C\uD604", "\uB77C\uACE0\uD45C\uD604", "\uB2E4\uACE0\uD45C\uD604",
                        "\uC774\uBB38\uC7A5", "\uC774\uB9D0", "\uC601\uC5B4\uD45C\uD604",
                        "\uD45C\uD604\uC880", "\uD45C\uD604\uC54C\uB824", "\uD45C\uD604\uCD94\uCC9C", "\uD45C\uD604\uC8FC\uB77C"
                )) {
            return new LookupDetection(QueryMode.MEANING_LOOKUP, "expression_keyword");
        }

        if (intents.isEmpty()
                && normalizedQuestion.split("\\s+").length <= 2
                && normalizedQuestion.matches(".*[\\uAC00-\\uD7A3].*")) {
            return new LookupDetection(QueryMode.MEANING_LOOKUP, "short_hangul");
        }

        return new LookupDetection(QueryMode.WRITING_SUPPORT, "default");
    }

    private MeaningLookupSpec buildLookupSpec(
            String promptContext,
            String rawQuestion,
            String normalizedQuestion,
            LookupDetection detection
    ) {
        String surfaceMeaning = extractMeaningLookupTarget(rawQuestion);
        MeaningFrame frame = classifyMeaningFrame(surfaceMeaning, normalizedQuestion, promptContext);
        return new MeaningLookupSpec(detection, frame, translateFrame(frame));
    }

    private String extractMeaningLookupTarget(String rawQuestion) {
        String normalized = normalizeText(rawQuestion);
        if (normalized.isBlank()) {
            return "";
        }

        Matcher quotedMatcher = CoachQueryPatterns.QUOTED_PHRASE_PATTERN.matcher(rawQuestion == null ? "" : rawQuestion);
        if (quotedMatcher.find()) {
            return quotedMatcher.group(1).trim();
        }

        String extracted = normalized
                .replace("\uC601\uC5B4\uB85C", " ")
                .replace("\uD45C\uD604", " ")
                .replace("\uB2E8\uC5B4", " ")
                .replace("\uBB38\uC7A5", " ")
                .replace("\uB9D0\uD558\uACE0 \uC2F6\uC5B4", " ")
                .replace("\uB9D0\uD558\uACE0 \uC2F6\uB2E4", " ")
                .replace("\uB9D0\uD558\uACE0 \uC2F6", " ")
                .replace("\uC5B4\uB5BB\uAC8C \uB9D0", " ")
                .replace("\uBB50\uB77C\uACE0", " ")
                .replace("\uB77C\uACE0 \uB9D0", " ")
                .replace("\uB77C\uACE0 \uD558\uACE0", " ")
                .replace("\uB73B\uC774 \uBB50\uC57C", " ")
                .replace("\uB73B\uC774 \uBB54\uC9C0", " ")
                .replace("\uBB34\uC2A8 \uB73B", " ")
                .replace("\uB73B", " ")
                .replace("\uC758\uBBF8", " ")
                .replace("how do i say", " ")
                .replace("how should i say", " ")
                .replace("want to say", " ")
                .replace("\uC54C\uB824\uC918", " ")
                .replace("\uC54C\uB824\uC8FC", " ")
                .replace("\uCD94\uCC9C", " ")
                .replace("\uC790\uC5F0\uC2A4\uB7FD", " ")
                .replace("\uBB50\uAC00", " ")
                .replace("\uC5B4\uB5A4", " ")
                .replace("expression", " ")
                .replace("phrase", " ")
                .replace("word", " ")
                .replace("natural", " ")
                .replace("recommend", " ")
                .replace("meaning", " ")
                .replace("means", " ")
                .replace("what is the meaning of", " ")
                .replace("what does", " ")
                .replaceAll("\\bmean\\b", " ")
                .replaceAll("\\s+", " ")
                .trim();

        return extracted.isBlank() ? normalized : extracted;
    }

    private MeaningFrame classifyMeaningFrame(
            String surfaceMeaning,
            String normalizedQuestion,
            String promptContext
    ) {
        String normalizedSurface = normalizeText(surfaceMeaning);
        String familyContext = (normalizedSurface + " " + normalizedQuestion).trim();
        EnumMap<MeaningSlot, String> slots = new EnumMap<>(MeaningSlot.class);
        slots.put(MeaningSlot.TARGET, surfaceMeaning);

        if (CoachQueryPatterns.looksLikeLearningMeaning(familyContext)) {
            String learningTarget = stripLearningScaffold(normalizedSurface.isBlank() ? familyContext : normalizedSurface);
            slots.put(MeaningSlot.TARGET, learningTarget.isBlank() ? surfaceMeaning : learningTarget);
            return new MeaningFrame(ActionFamily.LEARN, surfaceMeaning, slots);
        }

        if (CoachQueryPatterns.looksLikeGrowthMeaning(familyContext)) {
            String growthTarget = stripGrowthScaffold(normalizedSurface.isBlank() ? familyContext : normalizedSurface);
            slots.put(MeaningSlot.TARGET, growthTarget.isBlank() ? surfaceMeaning : growthTarget);
            return new MeaningFrame(ActionFamily.GROWTH_CAPABILITY, surfaceMeaning, slots);
        }

        if (CoachQueryPatterns.looksLikeReduceManageMeaning(familyContext)) {
            String manageTarget = stripReduceManageScaffold(normalizedSurface.isBlank() ? familyContext : normalizedSurface);
            slots.put(MeaningSlot.TARGET, manageTarget.isBlank() ? surfaceMeaning : manageTarget);
            return new MeaningFrame(ActionFamily.REDUCE_MANAGE, surfaceMeaning, slots);
        }

        if (CoachQueryPatterns.looksLikeSleepMeaning(familyContext)) {
            return new MeaningFrame(ActionFamily.SLEEP, surfaceMeaning, slots);
        }
        if (CoachQueryPatterns.looksLikeStudyMeaning(familyContext)) {
            return new MeaningFrame(ActionFamily.STUDY, surfaceMeaning, slots);
        }
        if (CoachQueryPatterns.looksLikeRestMeaning(familyContext)) {
            return new MeaningFrame(ActionFamily.REST, surfaceMeaning, slots);
        }

        if (CoachQueryPatterns.looksLikeStateChangeMeaning(familyContext, promptContext)) {
            slots.put(MeaningSlot.TOPIC, extractRelationshipTopic(familyContext));
            slots.put(MeaningSlot.QUALIFIER, extractStateQualifier(familyContext));
            return new MeaningFrame(ActionFamily.STATE_CHANGE, surfaceMeaning, slots);
        }

        if (CoachQueryPatterns.looksLikeSocializeMeaning(familyContext) || CoachQueryPatterns.looksLikeExpandedSocializeMeaning(familyContext)) {
            String socializeTarget = stripSocializeScaffold(normalizedSurface.isBlank() ? familyContext : normalizedSurface);
            slots.put(MeaningSlot.TARGET, socializeTarget.isBlank() ? surfaceMeaning : socializeTarget);
            return new MeaningFrame(ActionFamily.SOCIALIZE, surfaceMeaning, slots);
        }

        if (CoachQueryPatterns.looksLikeVisitInterestMeaning(familyContext)) {
            String visitTarget = stripVisitInterestScaffold(normalizedSurface.isBlank() ? familyContext : normalizedSurface);
            slots.put(MeaningSlot.TARGET, visitTarget.isBlank() ? surfaceMeaning : visitTarget);
            return new MeaningFrame(ActionFamily.VISIT_INTEREST, surfaceMeaning, slots);
        }

        return new MeaningFrame(ActionFamily.UNKNOWN, surfaceMeaning, slots);
    }

    private EnumMap<MeaningSlot, TranslationResult> translateFrame(MeaningFrame frame) {
        EnumMap<MeaningSlot, TranslationResult> translations = new EnumMap<>(MeaningSlot.class);

        switch (frame.family()) {
            case LEARN -> {
                String sourceTarget = frame.sourceSlots().getOrDefault(MeaningSlot.TARGET, "");
                String translatedTarget = translateLearnTarget(sourceTarget);
                translations.put(MeaningSlot.TARGET, new TranslationResult(
                        sourceTarget,
                        translatedTarget,
                        !translatedTarget.isBlank()
                ));
            }
            case GROWTH_CAPABILITY -> {
                String sourceTarget = frame.sourceSlots().getOrDefault(MeaningSlot.TARGET, "");
                String translatedTarget = translateGrowthTarget(sourceTarget);
                translations.put(MeaningSlot.TARGET, new TranslationResult(
                        sourceTarget,
                        translatedTarget,
                        !translatedTarget.isBlank()
                ));
            }
            case REDUCE_MANAGE -> {
                String sourceTarget = frame.sourceSlots().getOrDefault(MeaningSlot.TARGET, "");
                String translatedTarget = translateReduceTarget(sourceTarget);
                translations.put(MeaningSlot.TARGET, new TranslationResult(
                        sourceTarget,
                        translatedTarget,
                        !translatedTarget.isBlank()
                ));
            }
            case STATE_CHANGE -> {
                String sourceTopic = frame.sourceSlots().getOrDefault(MeaningSlot.TOPIC, "");
                String sourceQualifier = frame.sourceSlots().getOrDefault(MeaningSlot.QUALIFIER, "");
                String translatedTopic = translateRelationshipTopic(sourceTopic);
                String translatedQualifier = translateQualifier(sourceQualifier);
                translations.put(MeaningSlot.TOPIC, new TranslationResult(sourceTopic, translatedTopic, !translatedTopic.isBlank()));
                translations.put(MeaningSlot.QUALIFIER, new TranslationResult(sourceQualifier, translatedQualifier, !translatedQualifier.isBlank()));
            }
            case VISIT_INTEREST -> {
                String sourceTarget = frame.sourceSlots().getOrDefault(MeaningSlot.TARGET, "");
                String translatedTarget = translateVisitInterestTarget(sourceTarget);
                translations.put(MeaningSlot.TARGET, new TranslationResult(
                        sourceTarget,
                        translatedTarget,
                        !translatedTarget.isBlank()
                ));
            }
            default -> {
            }
        }

        return translations;
    }

    private String stripLearningScaffold(String normalizedText) {
        return stripTrailingParticles(
                normalizedText
                        .replaceAll("(?:\\uBC30\\uC6B0\\uACE0\\s*\\uC2F6(?:\\uC5B4|\\uB2E4)?(?:\\uACE0)?|\\uBC30\\uC6CC\\uC57C\\s*\\uD55C(?:\\uB2E4|\\uB2E4\\uACE0)?|\\uBC30\\uC6B0(?:\\uACE0|\\uB824\\uACE0|\\uB824|\\uB294|\\uB2E4|\\uAC8C)|\\uBC30\\uC6CC(?:\\uC57C|\\uC11C|\\uC9C0|\\uACE0)|\\uC775\\uD788(?:\\uACE0|\\uB2E4)|\\uC775\\uD600(?:\\uC57C|\\uC11C|\\uC9C0)|\\uC5F0\\uC2B5\\uD558(?:\\uACE0|\\uB2E4))", " ")
                        .replaceAll("\\b(?:want\\s+to\\s+learn|start\\s+learning|learn(?:ing)?)\\b", " ")
                        .replaceAll("(?:\\uB77C\\uACE0|\\uACE0|\\uC774\\uB77C\\uACE0)$", " ")
                        .replaceAll("\\s+", " ")
                        .trim()
        );
    }

    private String stripGrowthScaffold(String normalizedText) {
        return stripTrailingParticles(
                normalizedText
                        .replaceAll("(?:더\\s*)?(?:키우(?:고\\s*싶(?:어|다)?|려고|고|는|다)?|늘리(?:고\\s*싶(?:어|다)?|려고|고|는|다)?|높이(?:고\\s*싶(?:어|다)?|려고|고|는|다)?|기르(?:고\\s*싶(?:어|다)?|려고|고|는|다)?|강화(?:하(?:고\\s*싶(?:어|다)?|려고|고|는|다)?)|향상(?:시키(?:고\\s*싶(?:어|다)?|려고|고|는|다)?)|개선(?:하(?:고\\s*싶(?:어|다)?|려고|고|는|다)?)|발전(?:시키(?:고\\s*싶(?:어|다)?|려고|고|는|다)?)|발달(?:시키(?:고\\s*싶(?:어|다)?|려고|고|는|다)?)|build up|boost|increase|improve|develop)", " ")
                        .replaceAll("(?:\\uB77C\\uACE0|\\uACE0|\\uC774\\uB77C\\uACE0)$", " ")
                        .replaceAll("\\s+", " ")
                        .trim()
        );
    }

    private String stripReduceManageScaffold(String normalizedText) {
        return stripTrailingParticles(
                normalizedText
                        .replaceAll("(?:더\\s*)?(?:줄이(?:고\\s*싶(?:어|다)?|려고|고|는|다)?|낮추(?:고\\s*싶(?:어|다)?|려고|고|는|다)?|완화(?:하(?:고\\s*싶(?:어|다)?|려고|고|는|다)?)|관리(?:하(?:고\\s*싶(?:어|다)?|려고|고|는|다)?)|조절(?:하(?:고\\s*싶(?:어|다)?|려고|고|는|다)?)|통제(?:하(?:고\\s*싶(?:어|다)?|려고|고|는|다)?)|억제(?:하(?:고\\s*싶(?:어|다)?|려고|고|는|다)?)|cut down on|cut down|reduce|lower|manage|control)", " ")
                        .replaceAll("(?:\\uB77C\\uACE0|\\uACE0|\\uC774\\uB77C\\uACE0)$", " ")
                        .replaceAll("\\s+", " ")
                        .trim()
        );
    }

    private String stripSocializeScaffold(String normalizedText) {
        return stripTrailingParticles(
                normalizedText
                        .replaceAll("(?:\\uB9CC\\uB098(?:\\uACE0|\\uB294|\\uB2E4)?|\\uB9CC\\uB09C(?:\\uB2E4|\\uB2E4\\uACE0)?|\\uC5B4\\uC6B8(?:\\uB9AC|\\uACE0|\\uB9B0\\uB2E4)?|\\uB180(?:\\uACE0)?|\\uB17C(?:\\uB2E4|\\uB2E4\\uACE0)?|\\uBCF4\\uB0B4(?:\\uACE0|\\uB2E4)?|\\uC2DC\\uAC04\\uC744?\\s*\\uBCF4\\uB0B4(?:\\uACE0|\\uB2E4)?|\\uC5F0\\uB77D(?:\\uD558|\\uC744|\\uD55C\\uB2E4|\\uD55C\\uB2E4\\uACE0)?|\\uB300\\uD654(?:\\uD558|\\uB97C|\\uD55C\\uB2E4|\\uD55C\\uB2E4\\uACE0)?|\\uC5F0\\uACB0(?:\\uB418|\\uD558)?|\\uCE5C\\uD574\\uC9C0(?:\\uB2E4|\\uACE0)?)", " ")
                        .replaceAll("(?:\\uB77C\\uACE0|\\uACE0|\\uC774\\uB77C\\uACE0)$", " ")
                        .replaceAll("\\s+", " ")
                        .trim()
        );
    }

    private String stripVisitInterestScaffold(String normalizedText) {
        return stripTrailingParticles(
                normalizedText
                        .replaceAll("(?:\\uAC00\\uBCF4(?:\\uACE0\\s*\\uC2F6|\\uACE0)?|\\uAC00\\uACE0\\s*\\uC2F6|\\uBC29\\uBB38(?:\\uD558\\uACE0\\s*\\uC2F6|\\uD558\\uACE0|\\uD558\\uB2E4)?|\\uACBD\\uD5D8(?:\\uD558\\uACE0\\s*\\uC2F6|\\uD558\\uACE0|\\uD558\\uB2E4)?|\\uCCB4\\uD5D8(?:\\uD558\\uACE0\\s*\\uC2F6|\\uD558\\uACE0|\\uD558\\uB2E4)?|\\uB458\\uB7EC\\uBCF4(?:\\uACE0\\s*\\uC2F6|\\uACE0)?|\\uD0D0\\uD5D8(?:\\uD558\\uACE0\\s*\\uC2F6|\\uD558\\uACE0|\\uD558\\uB2E4)?|\\uAD81\\uAE08\\uD558(?:\\uB2E4|\\uACE0)?|\\uAD00\\uC2EC\\s*\\uC788(?:\\uB2E4|\\uACE0)?|\\uD765\\uBBF8\\uB86D(?:\\uB2E4|\\uACE0)?)", " ")
                        .replaceAll("(?:\\uB77C\\uACE0|\\uACE0|\\uC774\\uB77C\\uACE0)$", " ")
                        .replaceAll("\\s+", " ")
                        .trim()
        );
    }

    private String stripTrailingParticles(String value) {
        return value
                .replaceAll("(\\uC744|\\uB97C|\\uC740|\\uB294|\\uC774|\\uAC00|\\uACFC|\\uC640)$", "")
                .trim();
    }

    private String translateLearnTarget(String sourceTarget) {
        for (Map.Entry<String, String> entry : CoachQueryPatterns.LEARN_TARGET_TRANSLATIONS.entrySet()) {
            if (sourceTarget.contains(entry.getKey())) {
                return entry.getValue();
            }
        }

        Matcher englishMatcher = CoachQueryPatterns.ENGLISH_PHRASE_PATTERN.matcher(sourceTarget);
        if (englishMatcher.find()) {
            return englishMatcher.group().trim();
        }

        return "";
    }

    private String translateGrowthTarget(String sourceTarget) {
        for (Map.Entry<String, String> entry : CoachQueryPatterns.GROWTH_TARGET_TRANSLATIONS.entrySet()) {
            if (sourceTarget.contains(entry.getKey())) {
                return entry.getValue();
            }
        }

        Matcher englishMatcher = CoachQueryPatterns.ENGLISH_PHRASE_PATTERN.matcher(sourceTarget);
        if (englishMatcher.find()) {
            return englishMatcher.group().trim();
        }

        return "";
    }

    private String translateReduceTarget(String sourceTarget) {
        for (Map.Entry<String, String> entry : CoachQueryPatterns.REDUCE_TARGET_TRANSLATIONS.entrySet()) {
            if (sourceTarget.contains(entry.getKey())) {
                return entry.getValue();
            }
        }

        Matcher englishMatcher = CoachQueryPatterns.ENGLISH_PHRASE_PATTERN.matcher(sourceTarget);
        if (englishMatcher.find()) {
            return englishMatcher.group().trim();
        }

        return "";
    }

    private String translateVisitInterestTarget(String sourceTarget) {
        for (Map.Entry<String, String> entry : CoachQueryPatterns.VISIT_TARGET_TRANSLATIONS.entrySet()) {
            if (sourceTarget.contains(entry.getKey())) {
                return entry.getValue();
            }
        }

        Matcher englishMatcher = CoachQueryPatterns.ENGLISH_PHRASE_PATTERN.matcher(sourceTarget);
        if (englishMatcher.find()) {
            return englishMatcher.group().trim();
        }

        return "";
    }

    private String extractRelationshipTopic(String normalizedText) {
        if (containsAny(normalizedText, "\uC5F0\uB77D", "contact")) {
            return "\uC628\uB77C\uC778\uC73C\uB85C \uC5F0\uB77D\uD558\uB294 \uAC83";
        }
        if (containsAny(normalizedText, "\uB300\uD654", "talk")) {
            return "\uC628\uB77C\uC778\uC5D0\uC11C \uB300\uD654\uD558\uB294 \uAC83";
        }
        if (containsAny(normalizedText, "\uCE5C\uD574", "\uAC00\uAE4C\uC6CC")) {
            return "\uC628\uB77C\uC778 \uAD00\uACC4";
        }
        if (containsAny(normalizedText, "\uAD00\uACC4", "relationship", "relationships")) {
            return "\uC628\uB77C\uC778 \uAD00\uACC4";
        }
        return "\uC778\uD130\uB137\uC5D0\uC11C \uC0AC\uB78C \uB9CC\uB098\uB294 \uAC83";
    }

    private String translateRelationshipTopic(String sourceTopic) {
        String normalized = normalizeText(sourceTopic);
        if (containsAny(normalized, "\uC5F0\uB77D", "contact")) {
            return "keeping in touch online";
        }
        if (containsAny(normalized, "\uB300\uD654", "talk")) {
            return "talking to people online";
        }
        if (containsAny(normalized, "\uAD00\uACC4", "relationship", "relationships")) {
            return "building relationships online";
        }
        if (containsAny(normalized, "\uC778\uD130\uB137", "\uC628\uB77C\uC778", "internet", "online")) {
            return "meeting people online";
        }
        return "";
    }

    private String extractStateQualifier(String normalizedText) {
        if (containsAny(normalizedText, "\uC775\uC219", "comfortable")) {
            return "\uC775\uC219\uD558\uB2E4";
        }
        if (containsAny(normalizedText, "\uD754\uD574", "common")) {
            return "\uD754\uD558\uB2E4";
        }
        if (containsAny(normalizedText, "\uC26C\uC6CC", "\uC26C\uC6CC\uC84C", "easy", "easier")) {
            return "\uC26C\uC6B4";
        }
        if (containsAny(normalizedText, "\uD3B8\uD574", "comfortable")) {
            return "\uD3B8\uD558\uB2E4";
        }
        if (containsAny(normalizedText, "normal")) {
            return "\uC77C\uBC18\uC801\uC774\uB2E4";
        }
        return "\uC790\uC5F0\uC2A4\uB7FD\uB2E4";
    }

    private String translateQualifier(String sourceQualifier) {
        String normalized = normalizeText(sourceQualifier);
        if (containsAny(normalized, "\uC775\uC219", "comfortable")) {
            return "comfortable";
        }
        if (containsAny(normalized, "\uD754\uD574", "common")) {
            return "common";
        }
        if (containsAny(normalized, "\uC26C\uC6CC", "\uC26C\uC6B4", "easy", "easier")) {
            return "easy";
        }
        if (containsAny(normalized, "\uD3B8\uD574", "comfortable")) {
            return "comfortable";
        }
        if (containsAny(normalized, "normal")) {
            return "normal";
        }
        return "natural";
    }
}
