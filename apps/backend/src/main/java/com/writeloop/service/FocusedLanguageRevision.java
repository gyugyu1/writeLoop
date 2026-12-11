package com.writeloop.service;

import com.writeloop.dto.InlineFeedbackSegmentDto;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

record FocusedLanguageRevision(String revisedAnswer, List<ValidatedLanguageCorrection> corrections,
                              List<InlineFeedbackSegmentDto> inlineFeedback) {
    private static final int LIMIT = 3;

    static final FocusedLanguageRevision EMPTY = new FocusedLanguageRevision(null, List.of(), List.of());

    static FocusedLanguageRevision select(String learnerAnswer, LearningContractResolution resolution,
                                          List<String> tags, List<LearningTag> chronicWeakTags) {
        return select(learnerAnswer, resolution, tags, chronicWeakTags, LIMIT);
    }

    static FocusedLanguageRevision select(String learnerAnswer, LearningContractResolution resolution,
                                          List<String> tags, List<LearningTag> chronicWeakTags, int limit) {
        var rows = resolution.languageCorrections();
        var chronicSteps = new HashSet<Integer>();
        if (!chronicWeakTags.isEmpty()) {
            var structure = resolution.diagnosis().structureAssessment().status();
            for (var row : rows) {
                if (row.step().kind() == LanguageIssueKind.STRUCTURE) continue;
                var tag = row.errorTag(tags, structure);
                if (tag != null && chronicWeakTags.contains(tag)) chronicSteps.add(row.stepIndex());
            }
        }
        String original = learnerAnswer.trim();
        List<Patch> patches = originalPatches(original, rows);
        Map<Integer, Integer> firstOffset = new HashMap<>();
        for (var patch : patches) firstOffset.putIfAbsent(patch.step(), patch.start());
        // Keep structure in verified order. Within each grammar tier, prefer chronic errors, then original position.
        var replayOrder = Comparator.comparing((ValidatedLanguageCorrection row) -> row.step().kind())
                .thenComparing(row -> !chronicSteps.contains(row.stepIndex()))
                .thenComparingInt(row -> row.step().kind() == LanguageIssueKind.STRUCTURE
                        ? row.stepIndex() : firstOffset.get(row.stepIndex()));
        Set<Integer> included = new HashSet<>();
        String before = original;
        List<ValidatedLanguageCorrection> visible = new ArrayList<>();
        for (var row : rows.stream().sorted(replayOrder).toList()) {
            boolean structure = row.step().kind() == LanguageIssueKind.STRUCTURE;
            if (!structure && visible.size() >= limit) break;
            included.add(row.stepIndex());
            var replay = replay(original, patches, included, row.stepIndex());
            if (!structure && (replay.after().isBlank() || replay.after().trim().equals(before.trim())
                    || replay.after().trim().equals(original))) {
                included.remove(row.stepIndex());
                continue;
            }
            var edit = before.equals(row.previousAnswer()) && replay.after().equals(row.answerAfter())
                    ? row.edit() : replay.displayEdit(before);
            visible.add(new ValidatedLanguageCorrection(row.step(), edit, row.stepIndex(), before, replay.after()));
            before = replay.after();
        }
        String revised = before.trim();
        var inline = learnerAnswer.equals(original) && revised.equals(before)
                ? inlineSegments(original, patches.stream().filter(p -> included.contains(p.step())).toList())
                : FeedbackInlineDiffSupport.diff(learnerAnswer, revised);
        return new FocusedLanguageRevision(revised, List.copyOf(visible), inline);
    }

    private static List<InlineFeedbackSegmentDto> inlineSegments(String original, List<Patch> selected) {
        List<InlineFeedbackSegmentDto> segments = new ArrayList<>();
        int cursor = 0;
        for (int index = 0; index < selected.size();) {
            int start = selected.get(index).start();
            if (cursor < start) {
                String keep = original.substring(cursor, start);
                segments.add(new InlineFeedbackSegmentDto("KEEP", keep, keep));
            }
            StringBuilder after = new StringBuilder();
            cursor = start;
            do {
                var patch = selected.get(index++);
                after.append(original, cursor, patch.start()).append(patch.after());
                cursor = patch.start() + patch.before().length();
            } while (index < selected.size() && original.substring(cursor, selected.get(index).start()).isBlank());
            String before = original.substring(start, cursor);
            String type = before.isEmpty() ? "ADD" : after.isEmpty() ? "REMOVE" : "REPLACE";
            segments.add(new InlineFeedbackSegmentDto(type, before, after.toString()));
        }
        if (cursor < original.length()) {
            String keep = original.substring(cursor);
            segments.add(new InlineFeedbackSegmentDto("KEEP", keep, keep));
        }
        return List.copyOf(segments);
    }

    private record Patch(int step, int start, String before, String after) {
        int delta() { return after.length() - before.length(); }
    }

    // The verifier protects each changed token range, not the entire card or its anchor phrase.
    // Unchanged words inside a multi-edit card can therefore belong to a different step.
    private static List<Patch> originalPatches(String original, List<ValidatedLanguageCorrection> rows) {
        List<Patch> patches = new ArrayList<>();
        for (var row : rows) {
            // Right to left: edits from this same step still use the same input coordinates.
            for (var edit : row.validationEdits().reversed()) {
                int index = 0;
                int delta = 0;
                while (index < patches.size()) {
                    var earlier = patches.get(index);
                    if (earlier.start() + delta + earlier.after().length() > edit.sourceStart()) break;
                    delta += earlier.delta();
                    index++;
                }
                int start = edit.sourceStart() - delta;
                int end = start + edit.originalText().length();
                if (!original.startsWith(edit.originalText(), start)
                        || index < patches.size() && end > patches.get(index).start()) {
                    throw new FeedbackContractException("Verified revision does not match the original range");
                }
                patches.add(index, new Patch(row.stepIndex(), start, edit.originalText(), edit.revisedText()));
            }
        }
        return patches;
    }

    private static Replay replay(String original, List<Patch> patches, Set<Integer> included, int step) {
        StringBuilder text = new StringBuilder();
        int cursor = 0;
        int start = -1;
        int end = 0;
        int delta = 0;
        for (var patch : patches) {
            if (!included.contains(patch.step())) continue;
            text.append(original, cursor, patch.start());
            if (patch.step() == step) {
                if (start < 0) start = text.length();
                end = text.length() + patch.after().length();
                delta += patch.delta();
            }
            text.append(patch.after());
            cursor = patch.start() + patch.before().length();
        }
        return new Replay(text.append(original, cursor, original.length()).toString(), start, end - delta, end);
    }

    private record Replay(String after, int start, int beforeEnd, int afterEnd) {
        LanguageRevisionEdit displayEdit(String before) {
            // Diff only this patch's words, so repeated words elsewhere cannot move the card.
            int left = start;
            while (left > 0 && !Character.isWhitespace(before.charAt(left - 1))) left--;
            int right = beforeEnd;
            while (right < before.length() && !Character.isWhitespace(before.charAt(right))) right++;
            while (right < before.length() && Character.isWhitespace(before.charAt(right))) right++;
            String source = before.substring(left, right);
            String revised = after.substring(left, afterEnd + right - beforeEnd);
            var edit = FeedbackRevisionDiffSupport.enclosingEdit(source, revised, FeedbackRevisionDiffSupport.compare(source, revised));
            return new LanguageRevisionEdit(left + edit.sourceStart(), left + edit.sourceEnd(),
                    left + edit.revisedStart(), left + edit.revisedEnd(), edit.originalText(), edit.revisedText());
        }
    }
}
