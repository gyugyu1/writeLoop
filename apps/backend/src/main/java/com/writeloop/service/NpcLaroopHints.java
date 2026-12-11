package com.writeloop.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.writeloop.dto.NpcMissionDto.LaroopChanceResponse;
import com.writeloop.dto.NpcMissionDto.LaroopHint;
import com.writeloop.dto.NpcMissionDto.SuggestedPhraseHint;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

final class NpcLaroopHints {
    private static final Pattern KOREAN = Pattern.compile("[가-힣]");
    // 숫자("7 a.m.")와 약어 속 마침표는 영어 조각에 쓸 수 있다. 문장을 끝내는 마침표는 SENTENCE_STOP이 막는다.
    private static final Pattern ENGLISH_FRAGMENT = Pattern.compile("(?=.*[a-zA-Z])[a-zA-Z0-9_ ,.’'\\-]+");
    private static final Pattern SENTENCE_STOP = Pattern.compile("(?:_|\\b([A-Za-z]{2,})|\\d)\\.(?=\\s|$)|\\.\\.|^\\.");
    private static final Set<String> TITLES = Set.of("mr", "mrs", "ms", "dr", "st", "etc", "vs");
    // 한국어 설명에 흔히 섞는 일상 영문 약어(TV, OK, SNS, T-shirt 등)는 허용한다.
    private static final Pattern EVERYDAY_LATIN = Pattern.compile(
            "\\b(?:[A-Z]{2,5}s?|T-shirts?|Wi-Fi|e-?mail|K-pop)\\b");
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
                && !EVERYDAY_LATIN.matcher(text).replaceAll("").matches("(?s).*[a-zA-Z].*");
    }

    private static boolean endsSentence(String phrase) {
        var stop = SENTENCE_STOP.matcher(phrase);
        while (stop.find()) {
            String word = stop.group(1);
            if (word == null || !TITLES.contains(word.toLowerCase(Locale.ROOT))) return true;
        }
        return false;
    }

    private static boolean valid(LaroopHint hint, boolean frame) {
        String phrase = hint.phrase();
        if (phrase == null || !ENGLISH_FRAGMENT.matcher(phrase).matches() || endsSentence(phrase) || phrase.length() > 100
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

    /** 사이가 틀어졌을 때의 대체 귀띔. 사과 문장 틀만 준다. */
    static LaroopChanceResponse apologyFallback(int turn) {
        return new LaroopChanceResponse(turn, "진심을 담아 짧게 사과해 봐!",
                List.of(new LaroopHint("I'm sorry about ___", "___해서 미안해"),
                        new LaroopHint("I didn't mean to ___", "___하려던 건 아니야")),
                List.of(new LaroopHint("sorry", "미안해"), new LaroopHint("what I said", "내가 한 말")));
    }
}
