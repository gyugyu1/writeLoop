package com.writeloop.service;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

final class ExpressionMatcher {
    private static final Pattern WORD = Pattern.compile("[\\p{L}\\p{N}]+(?:['’][a-zA-Z]+)*");
    private static final Pattern ENGLISH = Pattern.compile("[a-z]+(?:'[a-z]+)*");
    private static final Map<String, String> IRREGULAR = Map.ofEntries(
            Map.entry("does", "do"), Map.entry("goes", "go"), Map.entry("has", "have"),
            Map.entry("came", "come"), Map.entry("ate", "eat"), Map.entry("eaten", "eat"),
            Map.entry("bought", "buy"), Map.entry("saw", "see"), Map.entry("seen", "see"),
            Map.entry("kept", "keep"), Map.entry("made", "make"), Map.entry("went", "go"),
            Map.entry("gone", "go"), Map.entry("took", "take"), Map.entry("taken", "take"),
            Map.entry("ran", "run"), Map.entry("wrote", "write"), Map.entry("written", "write"),
            Map.entry("got", "get"), Map.entry("gave", "give"), Map.entry("given", "give"),
            Map.entry("felt", "feel"), Map.entry("had", "have"), Map.entry("did", "do"),
            Map.entry("found", "find"), Map.entry("spent", "spend"), Map.entry("thought", "think"));

    static List<String> words(String text) {
        if (text == null) return List.of();
        return WORD.matcher(text).results()
                .map(m -> m.group().toLowerCase(Locale.ROOT).replace('’', '\'')).toList();
    }

    static boolean contains(List<String> body, List<String> phrase) {
        return indexOf(body, phrase) >= 0;
    }

    static int indexOf(List<String> body, List<String> phrase) {
        if (phrase.isEmpty() || phrase.stream().mapToInt(String::length).sum() < 3
                || phrase.stream().anyMatch(w -> !ENGLISH.matcher(w).matches())) return -1;
        outer: for (int i = 0; i <= body.size() - phrase.size(); i++) {
            for (int j = 0; j < phrase.size(); j++) {
                String a = phrase.get(j), b = body.get(i + j);
                if (!a.equals(b) && !inflection(a, b) && !inflection(b, a)) continue outer;
            }
            return i;
        }
        return -1;
    }

    // 긴 일기에서도 실제로 쓴 표현을 중심으로 남기고 이모지의 서로게이트 쌍을 자르지 않는다.
    static String snippet(String text, int wordIndex) {
        String value = text.replaceAll("\\s+", " ").trim();
        int length = value.codePointCount(0, value.length());
        if (length <= 160) return value;
        var matcher = WORD.matcher(value);
        for (int i = 0; i <= wordIndex; i++) matcher.find();
        int start = Math.clamp(value.codePointCount(0, matcher.start()) - 40, 0, length - 160);
        return value.substring(value.offsetByCodePoints(0, start), value.offsetByCodePoints(0, start + 160));
    }

    private static boolean inflection(String base, String word) {
        if (base.equals(IRREGULAR.get(word))) return true;
        if (base.length() < 3 || word.length() <= base.length()
                || !word.startsWith(base.substring(0, base.length() - 1))) return false;
        if (word.equals(base + "s") || word.equals(base + "ed") || word.equals(base + "ing")) return true;
        if (base.endsWith("e") && (word.equals(base + "d") || word.equals(base.substring(0, base.length() - 1) + "ing"))) return true;
        if (base.endsWith("y") && word.matches(base.substring(0, base.length() - 1) + "i(es|ed)")) return true;
        if (base.matches(".*(s|x|z|ch|sh|o)") && word.equals(base + "es")) return true;
        String doubled = base + base.charAt(base.length() - 1);
        return base.matches(".*[^aeiou][aeiou][b-df-hj-np-tv-z]") && (word.equals(doubled + "ed") || word.equals(doubled + "ing"));
    }
}
