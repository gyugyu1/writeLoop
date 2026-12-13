package com.writeloop.service;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.writeloop.dto.LanguageRevealContext;
import com.writeloop.dto.DiaryAnswerBand;
import com.writeloop.dto.DiaryFeedbackResponseDto;
import com.writeloop.dto.PromptTaskMetaDto;
import java.util.*;

import static com.writeloop.service.LearningTag.Group.*;

/** Only assessed dimensions are present. An empty suggestion is valid for a content error. */
@JsonIgnoreProperties(ignoreUnknown = true)
@JsonInclude(JsonInclude.Include.NON_NULL)
record LearningEvidence(int version, Set<LearningTag> eligible, Map<LearningTag, String> errors,
                        Set<LearningTag> focusedErrors, List<LearningTag> visibleCorrectionTags,
                        Set<LearningTag> revealedTags, Boolean revealedFullSentence, Boolean revealTracked) {
    static final int VERSION = 1;

    LearningEvidence(int version, Set<LearningTag> eligible, Map<LearningTag, String> errors) {
        this(version, eligible, errors, null);
    }

    LearningEvidence(int version, Set<LearningTag> eligible, Map<LearningTag, String> errors, Set<LearningTag> focused) {
        this(version, eligible, errors, focused, null, null, null, null);
    }

    LearningEvidence withReveal(LanguageRevealContext context, LearningEvidence previous) {
        if (context == null) return this;
        if (previous == null || previous.visibleCorrectionTags == null
                || previous.visibleCorrectionTags.isEmpty() || previous.version != version) {
            return new LearningEvidence(version, eligible, errors, focusedErrors, visibleCorrectionTags, null, null, true);
        }
        List<LearningTag> visible = previous.visibleCorrectionTags;
        var revealed = EnumSet.noneOf(LearningTag.class);
        boolean full = Boolean.TRUE.equals(context.fullSentenceRevealed());
        if (full) {
            visible.stream().filter(Objects::nonNull).forEach(revealed::add);
        } else if (context.revealedCorrectionIndexes() != null) {
            for (Integer index : context.revealedCorrectionIndexes()) {
                if (index != null && index >= 0 && index < visible.size() && visible.get(index) != null)
                    revealed.add(visible.get(index));
            }
        }
        return new LearningEvidence(version, eligible, errors, focusedErrors, visibleCorrectionTags, revealed, full, true);
    }

    Set<LearningTag> effectiveFocusedErrors() {
        return focusedErrors == null ? errors.keySet() : focusedErrors;
    }

    static LearningEvidence question(PromptTaskMetaDto meta, LearningContractResolution result, List<String> tags,
                                     List<ValidatedLanguageCorrection> visible) {
        if (result.diagnosis().topicRelevance() == TopicRelevance.OFF_TOPIC) return null;
        var builder = new Builder();
        var focused = EnumSet.noneOf(LearningTag.class);
        var tagsByStep = new HashMap<Integer, LearningTag>();
        var rows = result.languageCorrections();
        builder.partial = rows.size() >= 25;
        for (var row : rows) {
            var tag = row.errorTag(tags, result.diagnosis().structureAssessment().status());
            builder.correction(tag, row.displayAfter());
            if (tag != null) tagsByStep.put(row.stepIndex(), tag);
        }
        // Preserve display indexes, including corrections without a validated tag.
        var visibleTags = visible.stream().map(row -> tagsByStep.get(row.stepIndex())).toList();
        visibleTags.stream().filter(Objects::nonNull).forEach(focused::add);
        builder.finishLanguage();
        if (meta != null) {
            var required = FeedbackLearningContractPolicy.mappedSlots(meta.requiredSlots(), meta.answerMode());
            var decision = result.decision();
            for (var slot : required) builder.content(slot, decision, focused);
            // missingSlots contains depth slots only when the minimum remains unmet.
            var missingDepth = decision.missingSlots().stream().filter(s -> !required.contains(s)).toList();
            if (decision.chosenSlot() != null && missingDepth.contains(decision.chosenSlot())) {
                builder.content(decision.chosenSlot(), decision, focused);
            }
        }
        return new LearningEvidence(VERSION, builder.eligible, builder.errors, focused, visibleTags, null, null, true);
    }

    private static final java.util.regex.Pattern ENGLISH_WORD =
            java.util.regex.Pattern.compile("[A-Za-z]+(?:['’-][A-Za-z]+)*");

    static LearningEvidence nowInEnglish(String original, String suggestion, boolean meaningfulEnglish, List<String> tags) {
        if (!meaningfulEnglish || original == null || ENGLISH_WORD.matcher(original).results().limit(4).count() < 4)
            return null;
        var builder = new Builder();
        builder.finishLanguage();
        if (tags != null && NowInEnglishCoachFeedbackService.hasDistinctSuggestion(original, suggestion)) {
            tags.stream().map(LearningTag::language).filter(Objects::nonNull)
                    .filter(tag -> tag.matchesEdit(original, suggestion)).distinct().limit(2)
                    .forEach(tag -> builder.correction(tag, suggestion));
        }
        return builder.build();
    }

    static LearningEvidence diary(String text, DiaryFeedbackResponseDto feedback, List<String> tags) {
        if (feedback.diaryAnswerBand() == DiaryAnswerBand.DIARY_TOO_SHORT
                || feedback.diaryAnswerBand() == DiaryAnswerBand.DIARY_NOT_ENGLISH
                || text == null || text.chars().noneMatch(c -> c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z')) return null;
        var builder = new Builder();
        var points = feedback.fixPoints();
        var visibleTags = new ArrayList<LearningTag>(Collections.nCopies(points.size(), null));
        builder.partial = points.size() >= DiaryFeedbackPromptSupport.MAX_FIX_POINTS;
        for (int i = 0; i < points.size(); i++) {
            var point = points.get(i);
            if ("NATURALNESS".equals(point.kind())) continue;
            var tag = i < tags.size() ? LearningTag.language(tags.get(i)) : null;
            boolean matches = tag != null && switch (point.kind()) {
                case "GRAMMAR" -> tag.group == GRAMMAR_ACCURACY;
                case "SENTENCE_FORM" -> tag.group == SENTENCE_STRUCTURE;
                case "FLOW" -> tag == LearningTag.CLAUSE_LINK || tag == LearningTag.WORD_ORDER;
                case "WORD_CHOICE" -> tag.group == NATURAL_EXPRESSION;
                default -> false;
            };
            boolean actualPair = !point.originalText().isBlank() && text.contains(point.originalText())
                    && !point.revisedText().isBlank() && !point.revisedText().equals(point.originalText())
                    && points.stream().filter(p -> point.originalText().equals(p.originalText())).count() == 1;
            var validated = matches && actualPair && tag.matchesEdit(point.originalText(), point.revisedText()) ? tag : null;
            visibleTags.set(i, validated);
            builder.correction(validated, point.revisedText());
        }
        builder.finishLanguage();
        return new LearningEvidence(VERSION, builder.eligible, builder.errors, null, visibleTags, null, null, null);
    }

    private static final class Builder {
        final Set<LearningTag> eligible = EnumSet.noneOf(LearningTag.class);
        final Map<LearningTag, String> errors = new EnumMap<>(LearningTag.class);
        boolean partial;

        void correction(LearningTag tag, String suggestion) {
            if (tag == null) partial = true;
            else errors.put(tag, suggestion);
        }

        void finishLanguage() {
            for (var tag : LearningTag.values()) {
                if (tag.group != CONTENT_DEVELOPMENT && (!partial || errors.containsKey(tag))) eligible.add(tag);
            }
        }

        void content(String slot, MissionDecision decision, Set<LearningTag> focused) {
            var assessment = decision.slotAssessments().get(slot);
            if (assessment == null) return;
            var tag = switch (slot) {
                case "REASON", "CHANGE_CAUSE" -> LearningTag.REASON_SUPPORT;
                case "DETAIL", "EXAMPLE" -> LearningTag.SPECIFIC_DETAIL;
                default -> LearningTag.TASK_REQUIREMENT;
            };
            eligible.add(tag);
            if (!assessment.isSatisfied()) {
                errors.put(tag, "");
                if (decision.missionKind() == MissionKind.SLOT && slot.equals(decision.chosenSlot())) focused.add(tag);
            }
        }

        LearningEvidence build() {
            return new LearningEvidence(VERSION, eligible, errors);
        }
    }
}
