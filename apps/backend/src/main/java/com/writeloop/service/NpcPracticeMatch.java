package com.writeloop.service;

import java.util.List;
import java.util.Map;
import java.util.Set;

final class NpcPracticeMatch {
    private static final Map<String, Set<String>> IRREGULAR = Map.ofEntries(
            Map.entry("be", Set.of("am", "are", "is", "was", "were", "been")),
            Map.entry("do", Set.of("did", "done")), Map.entry("go", Set.of("went", "gone")),
            Map.entry("have", Set.of("has", "had")), Map.entry("get", Set.of("got", "gotten")),
            Map.entry("make", Set.of("made")), Map.entry("take", Set.of("took", "taken")),
            Map.entry("feel", Set.of("felt")), Map.entry("see", Set.of("saw", "seen")),
            Map.entry("keep", Set.of("kept")));

    private NpcPracticeMatch() {}

    static String verified(List<String> targets, String claimed, String message) {
        if (claimed == null || !targets.contains(claimed)) return null;
        return containsInflectedPhrase(message, claimed) ? claimed : null;
    }

    static boolean containsInflectedPhrase(String text, String expression) {
        var words = NpcLearningContext.words(text).split(" ");
        var phrase = NpcLearningContext.words(expression).split(" ");
        for (int start = 0; start + phrase.length <= words.length; start++) {
            int i = 0;
            while (i < phrase.length && matches(phrase[i], words[start + i])) i++;
            if (i == phrase.length) return true;
        }
        return false;
    }

    private static boolean matches(String base, String word) {
        if (base.equals(word) || IRREGULAR.getOrDefault(base, Set.of()).contains(word)) return true;
        if (base.length() < 2) return false;
        if (word.equals(base + "s") || word.equals(base + "es") || word.equals(base + "ed")
                || word.equals(base + "ing")) return true;
        String stem = base.substring(0, base.length() - 1);
        if (base.endsWith("e")) return word.equals(base + "d") || word.equals(stem + "ing");
        if (base.endsWith("y") && (word.equals(stem + "ies") || word.equals(stem + "ied"))) return true;
        char last = base.charAt(base.length() - 1);
        return "bdgklmnprtz".indexOf(last) >= 0 && (word.equals(base + last + "ing") || word.equals(base + last + "ed"));
    }
}
