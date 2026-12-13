package com.writeloop.service;

import com.writeloop.dto.PromptTaskMetaDto;
import com.writeloop.persistence.PromptEntity;

import java.util.List;
import java.util.Set;

record WeaknessFit(LearningTag tag, int points) {
    static final WeaknessFit NONE = new WeaknessFit(null, 0);

    static LearningTag parse(String code) {
        if (code == null) return null;
        for (var tag : LearningTag.values()) if (tag.name().equals(code.trim())) return tag;
        return null;
    }

    static WeaknessFit best(PromptEntity prompt, PromptTaskMetaDto configured, List<LearningTag> tags) {
        var meta = PromptTaskMetaCatalog.classify(prompt);
        String tense = configured == null ? meta.expectedTense() : configured.expectedTense();
        var required = configured == null ? meta.requiredSlots() : configured.requiredSlots();
        var optional = configured == null ? meta.optionalSlots() : configured.optionalSlots();
        WeaknessFit best = NONE;
        for (var tag : tags) {
            int score = score(tag, tense, required, optional);
            if (score > best.points) best = new WeaknessFit(tag, score);
        }
        return best;
    }

    private static int score(LearningTag tag, String tense, List<String> required, List<String> optional) {
        if (tag == LearningTag.VERB_TENSE) {
            return tense != null && (tense.contains("PAST") || tense.contains("FUTURE")) ? 6 : 0;
        }
        if (tag == LearningTag.TASK_REQUIREMENT) return required.size() > 1 ? 6 : 0;
        Set<String> slots = switch (tag) {
            case REASON_SUPPORT -> Set.of("REASON", "CHANGE_CAUSE");
            case SPECIFIC_DETAIL -> Set.of("EXAMPLE", "DETAIL", "SPECIFIC_TIME", "PLACE");
            case PREPOSITION -> Set.of("SPECIFIC_TIME", "TIME", "PLACE", "TIME_OR_PLACE");
            case CLAUSE_LINK -> Set.of("CONDITION", "CONTRAST", "REASON", "ADVANTAGE", "DISADVANTAGE", "CHANGE_CAUSE");
            case VERB_FORM -> Set.of("PLAN", "GOAL", "ACTION");
            case ARTICLE, NOUN_NUMBER -> Set.of("CHOICE", "PLACE", "EXAMPLE");
            case SENTENCE_CORE, SUBJECT_VERB_AGREEMENT -> Set.of("ACTION", "NOW_STATE", "BEFORE_STATE");
            case WORD_ORDER -> Set.of("OPINION", "PLAN", "SPECIFIC_TIME");
            case COLLOCATION, IDIOMATIC_PHRASING -> Set.of("ACTION", "ADDITIONAL_ACTION", "FEELING");
            case WORD_CHOICE -> Set.of("FEELING", "OPINION", "DETAIL");
            default -> Set.of();
        };
        if (required.stream().anyMatch(slots::contains)) return 6;
        return optional.stream().anyMatch(slots::contains) ? 3 : 0;
    }
}
