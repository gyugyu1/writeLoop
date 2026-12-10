package com.writeloop.service;

import java.util.*;
import java.util.regex.Pattern;

/** Binary contributions; drafts and rewrites occupy separate counters. */
record LearningObservation(String level, String code, int error, int exposure,
                           int evaluated, int resolved, String suggestion) {
    static List<LearningObservation> dimensions(LearningEvidence current, boolean draft, LearningEvidence previous) {
        var result = new ArrayList<LearningObservation>();
        for (var tag : current.eligible()) {
            boolean error = current.errors().containsKey(tag);
            boolean evaluated = !draft && previous != null && previous.errors().containsKey(tag);
            result.add(row("TAG", tag.name(), error, evaluated, current.errors().get(tag)));
        }
        for (var group : LearningTag.Group.values()) {
            if (current.eligible().stream().noneMatch(t -> t.group == group)) continue;
            boolean error = current.errors().keySet().stream().anyMatch(t -> t.group == group);
            boolean evaluated = !draft && previous != null && previous.errors().keySet().stream().anyMatch(t -> t.group == group)
                    && previous.errors().keySet().stream().filter(t -> t.group == group).allMatch(current.eligible()::contains);
            result.add(row("GROUP", group.name(), error, evaluated, null));
        }
        return result;
    }

    private static LearningObservation row(String level, String code, boolean error,
                                           boolean evaluated, String suggestion) {
        return new LearningObservation(level, code, error ? 1 : 0, 1,
                evaluated ? 1 : 0, evaluated && !error ? 1 : 0, suggestion);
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
        int next = 0;
        for (var words : before) {
            boolean found = false;
            while (next < after.size()) {
                var candidate = after.get(next++);
                if (words.stream().filter(candidate::contains).count() * 2 >= words.size()) {
                    found = true;
                    break;
                }
            }
            if (!found) return false;
        }
        return !before.isEmpty();
    }
}
