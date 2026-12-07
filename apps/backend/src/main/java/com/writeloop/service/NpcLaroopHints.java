package com.writeloop.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.writeloop.dto.NpcMissionDto.LaroopChanceResponse;
import com.writeloop.dto.NpcMissionDto.LaroopHint;
import com.writeloop.dto.NpcMissionDto.SuggestedPhraseHint;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

final class NpcLaroopHints {
    private static final Pattern KOREAN = Pattern.compile("[가-힣]");
    private static final Pattern ENGLISH_FRAGMENT = Pattern.compile("(?=.*[a-zA-Z])[a-zA-Z_ ,’'\\-]+");
    private static final Pattern CLAUSE_START = Pattern.compile(
            "(?i)^(?:I|you|he|she|it|we|they|this is|that is|there (?:is|are))\\b.*");

    static LaroopChanceResponse parse(int turn, JsonNode result) {
        String coach = result.path("coachLineKo").asText("").strip();
        if (!korean(coach) || coach.length() > 120 || coach.matches(".*(?:요|니다)[.!?~… ]*$")) {
            throw new IllegalArgumentException("Invalid Laroop coach line");
        }
        return new LaroopChanceResponse(turn, coach, hints(result.path("frames"), true),
                hints(result.path("phrases"), false));
    }

    private static List<LaroopHint> hints(JsonNode items, boolean frame) {
        int min = frame ? 1 : 2;
        if (!items.isArray() || items.size() < min || items.size() > min + 1) {
            throw new IllegalArgumentException("Invalid Laroop hint count");
        }
        List<LaroopHint> hints = new ArrayList<>();
        for (var item : items) {
            var hint = new LaroopHint(item.path("phrase").asText("").strip(), item.path("meaningKo").asText("").strip());
            if (!valid(hint, frame) || hints.stream().anyMatch(h -> h.phrase().equalsIgnoreCase(hint.phrase()))) {
                throw new IllegalArgumentException("Invalid Laroop hint");
            }
            hints.add(hint);
        }
        return List.copyOf(hints);
    }

    private static boolean korean(String text) {
        return text != null && KOREAN.matcher(text).find() && text.lines().count() == 1
                && !text.matches(".*[a-zA-Z].*");
    }

    private static boolean valid(LaroopHint hint, boolean frame) {
        String phrase = hint.phrase();
        if (phrase == null || !ENGLISH_FRAGMENT.matcher(phrase).matches() || phrase.length() > 100
                || !korean(hint.meaningKo()) || hint.meaningKo().length() > 120) return false;
        if (frame) return phrase.contains("___") && !phrase.replace("___", "").contains("_");
        return !phrase.contains("_") && phrase.split(" +").length <= 7 && !CLAUSE_START.matcher(phrase).matches();
    }

    static LaroopChanceResponse fallback(int turn, List<SuggestedPhraseHint> suggestions) {
        var frames = new ArrayList<LaroopHint>();
        var phrases = new ArrayList<LaroopHint>();
        for (var suggestion : suggestions) {
            var hint = new LaroopHint(suggestion.phraseEn(), suggestion.meaningKo());
            if (frames.size() < 2 && valid(hint, true) && !frames.contains(hint)) frames.add(hint);
            if (phrases.size() < 3 && valid(hint, false) && !phrases.contains(hint)) phrases.add(hint);
        }
        if (frames.isEmpty()) frames.add(new LaroopHint("What comes to mind is ___", "내게 떠오르는 건 ___이야"));
        for (var extra : List.of(new LaroopHint("for example", "예를 들면"), new LaroopHint("especially", "특히"))) {
            if (phrases.size() < 2 && phrases.stream().noneMatch(h -> h.phrase().equalsIgnoreCase(extra.phrase()))) {
                phrases.add(extra);
            }
        }
        return new LaroopChanceResponse(turn, "빈칸에 네가 떠올린 걸 넣어 봐!", List.copyOf(frames), List.copyOf(phrases));
    }
}
