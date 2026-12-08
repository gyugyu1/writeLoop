package com.writeloop.service;

import java.text.Normalizer;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.MatchResult;
import java.util.regex.Pattern;

final class ExpressionPracticeMatcher {
    private static final Pattern SENTENCE = Pattern.compile("[^.!?…。！？\\r\\n]+");
    private static final Pattern WORD = Pattern.compile("[\\p{L}\\p{N}]+(?:'[\\p{L}\\p{N}]+)*");
    private static final Pattern ENGLISH = Pattern.compile("[a-z]+(?:'[a-z]+)*");
    private static final Set<String> EXACT_ONLY = Set.of("a", "an", "the", "i", "me", "my", "you", "your",
            "he", "him", "his", "she", "her", "it", "its", "we", "us", "our", "they", "them", "their",
            "and", "or", "but", "at", "by", "for", "from", "in", "of", "on", "to", "with");
    private static final int SNIPPET_LENGTH = 160;
    private static final Map<String, Set<String>> IRREGULAR = Map.ofEntries(
            Map.entry("be", Set.of("am", "are", "is", "was", "were", "been")),
            Map.entry("do", Set.of("did", "done")), Map.entry("go", Set.of("went", "gone")),
            Map.entry("have", Set.of("has", "had")), Map.entry("get", Set.of("got", "gotten")),
            Map.entry("make", Set.of("made")), Map.entry("take", Set.of("took", "taken")),
            Map.entry("feel", Set.of("felt")), Map.entry("see", Set.of("saw", "seen")),
            Map.entry("keep", Set.of("kept")));

    private record Sentence(String text, List<MatchResult> words) {}

    private final List<Sentence> sentences;

    ExpressionPracticeMatcher(String text) {
        String normalized = normalize(text);
        sentences = SENTENCE.matcher(normalized).results()
                .map(result -> result.group().strip())
                .map(sentence -> new Sentence(sentence, WORD.matcher(sentence).results().toList()))
                .toList();
    }

    private static String normalize(String text) {
        return Normalizer.normalize(text, Normalizer.Form.NFKC).replace('’', '\'');
    }

    // 발췌는 실제로 일치한 위치에서 가져와 긴 일기의 뒷부분에 쓴 표현도 보이게 한다.
    String matchingSnippet(String expression) {
        String phraseText = normalize(expression).strip().toLowerCase(Locale.ROOT);
        var phrase = WORD.matcher(phraseText).results().map(MatchResult::group).toList();
        if (phrase.isEmpty() || phrase.stream().anyMatch(word -> !ENGLISH.matcher(word).matches())) return null;
        for (var sentence : sentences) {
            var words = sentence.words();
            for (int start = 0; start + phrase.size() <= words.size(); start++) {
                int index = 0;
                while (index < phrase.size() && matches(phrase.get(index),
                        words.get(start + index).group().toLowerCase(Locale.ROOT))) index++;
                if (index == phrase.size()) return snippet(sentence.text(), words.get(start).start());
            }
        }
        return null;
    }

    private static String snippet(String sentence, int matchStart) {
        int length = sentence.codePointCount(0, sentence.length());
        if (length <= SNIPPET_LENGTH) return sentence;
        int start = Math.min(sentence.codePointCount(0, matchStart), length - SNIPPET_LENGTH);
        int from = sentence.offsetByCodePoints(0, start);
        return sentence.substring(from, sentence.offsetByCodePoints(from, SNIPPET_LENGTH));
    }

    private static boolean matches(String base, String word) {
        if (base.equals(word) || IRREGULAR.getOrDefault(base, Set.of()).contains(word)) return true;
        if (base.length() < 2 || EXACT_ONLY.contains(base)) return false;
        if (word.equals(base + "s") || word.equals(base + "es") || word.equals(base + "ed")
                || word.equals(base + "ing")) return true;
        String stem = base.substring(0, base.length() - 1);
        if (base.endsWith("e")) return word.equals(base + "d") || word.equals(stem + "ing");
        if (base.endsWith("y") && (word.equals(stem + "ies") || word.equals(stem + "ied"))) return true;
        char last = base.charAt(base.length() - 1);
        return "bdgklmnprtz".indexOf(last) >= 0 && (word.equals(base + last + "ing") || word.equals(base + last + "ed"));
    }
}
