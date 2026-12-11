package com.writeloop.service;

import java.util.*;
import java.util.regex.Pattern;

/** Binary contributions; drafts and rewrites occupy separate counters. */
record LearningObservation(String level, String code, int error, int exposure,
                           int evaluated, int resolved, int assisted, String suggestion) {
    static List<LearningObservation> dimensions(LearningEvidence current, boolean draft, LearningEvidence previous) {
        var result = new ArrayList<LearningObservation>();
        Set<LearningTag> focused = !draft && previous != null ? previous.effectiveFocusedErrors() : Set.of();
        var revealed = current.revealedTags() == null ? Set.<LearningTag>of() : current.revealedTags();
        for (var tag : current.eligible()) {
            boolean error = current.errors().containsKey(tag);
            boolean evaluated = focused.contains(tag);
            result.add(row("TAG", tag.name(), error, evaluated, evaluated && !error, revealed.contains(tag), current.errors().get(tag)));
        }
        for (var group : LearningTag.Group.values()) {
            if (current.eligible().stream().noneMatch(t -> t.group == group)) continue;
            boolean error = current.errors().keySet().stream().anyMatch(t -> t.group == group);
            var targets = focused.stream().filter(tag -> tag.group == group).toList();
            boolean evaluated = !targets.isEmpty() && current.eligible().containsAll(targets);
            boolean resolved = evaluated && (previous.focusedErrors() == null
                    ? !error : targets.stream().noneMatch(current.errors()::containsKey));
            result.add(row("GROUP", group.name(), error, evaluated, resolved, targets.stream().anyMatch(revealed::contains), null));
        }
        return result;
    }

    private static LearningObservation row(String level, String code, boolean error,
                                           boolean evaluated, boolean resolved, boolean revealed, String suggestion) {
        return new LearningObservation(level, code, error ? 1 : 0, 1,
                evaluated ? 1 : 0, resolved ? 1 : 0, resolved && revealed ? 1 : 0, suggestion);
    }

    private static final Pattern SENTENCE = Pattern.compile("[.!?]+|\\R+");
    private static List<Set<String>> sentences(String text) {
        return SENTENCE.splitAsStream(text.toLowerCase(Locale.ROOT)).map(s -> s.replaceAll("[^a-z0-9']+", " ").trim())
                .filter(s -> !s.isEmpty()).<Set<String>>map(s -> new HashSet<>(Arrays.asList(s.split(" +")))).toList();
    }

    // Require a surviving counterpart for every earlier sentence. Dropping a whole sentence
    // or resending identical writing cannot clear its errors as a rewrite achievement.
    static boolean comparable(String earlier, String later) {
        if (earlier == null || later == null || earlier.strip().replaceAll("\\s+", " ")
                .equalsIgnoreCase(later.strip().replaceAll("\\s+", " "))) return false;
        var before = sentences(earlier);
        var after = sentences(later);
        var matches = new ArrayList<Set<String>>();
        int next = 0;
        for (var words : before) {
            while (next < after.size()) {
                var overlap = new HashSet<>(words);
                overlap.retainAll(after.get(next));
                if (overlap.size() * 2 >= words.size()) {
                    matches.add(overlap);
                    if (matches.size() == 1 || eachMatchHasDistinctWords(matches)) break;
                }
                next++;
                matches.clear();
            }
            if (next == after.size()) return false;
        }
        return !before.isEmpty();
    }

    // A merged sentence needs evidence that each original sentence survived.
    private static boolean eachMatchHasDistinctWords(List<Set<String>> matches) {
        var counts = new HashMap<String, Integer>();
        for (var match : matches) {
            for (var word : match) counts.merge(word, 1, Integer::sum);
        }
        return matches.stream().allMatch(match -> match.stream().anyMatch(word -> counts.get(word) == 1));
    }
}
