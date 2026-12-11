package com.writeloop.service;

import com.writeloop.util.OrderedMaps;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static com.writeloop.service.LearningTag.Group.*;

enum LearningTag {
    ARTICLE(GRAMMAR_ACCURACY, "a·an·the 골라 쓰기"),
    VERB_TENSE(GRAMMAR_ACCURACY, "일어난 때에 맞게 쓰기"),
    VERB_FORM(GRAMMAR_ACCURACY, "앞말에 맞는 동사 모양 쓰기"),
    SUBJECT_VERB_AGREEMENT(GRAMMAR_ACCURACY, "누가 했는지에 맞춰 동사 쓰기"),
    NOUN_NUMBER(GRAMMAR_ACCURACY, "하나인지 여럿인지 나타내기"),
    PREPOSITION(GRAMMAR_ACCURACY, "시간·장소에 맞는 짧은 말 쓰기"),
    WORD_ORDER(SENTENCE_STRUCTURE, "단어를 알맞은 자리에 놓기"),
    SENTENCE_CORE(SENTENCE_STRUCTURE, "누가 무엇을 했는지 문장 완성하기"),
    CLAUSE_LINK(SENTENCE_STRUCTURE, "두 생각을 한 문장으로 잇기"),
    WORD_CHOICE(NATURAL_EXPRESSION, "뜻에 맞는 단어 고르기"),
    COLLOCATION(NATURAL_EXPRESSION, "함께 쓰는 말 익히기"),
    IDIOMATIC_PHRASING(NATURAL_EXPRESSION, "일상에서 쓰는 말로 표현하기"),
    REASON_SUPPORT(CONTENT_DEVELOPMENT, "내 생각에 이유 붙이기"),
    SPECIFIC_DETAIL(CONTENT_DEVELOPMENT, "예나 장면 하나 덧붙이기"),
    TASK_REQUIREMENT(CONTENT_DEVELOPMENT, "질문이 물은 부분에 답하기");

    enum Group { GRAMMAR_ACCURACY, SENTENCE_STRUCTURE, NATURAL_EXPRESSION, CONTENT_DEVELOPMENT }
    final Group group;
    final String label;
    LearningTag(Group group, String label) {
        this.group = group;
        this.label = label;
    }

    static List<String> languageCodes() {
        return java.util.Arrays.stream(values()).filter(tag -> tag.group != CONTENT_DEVELOPMENT)
                .map(Enum::name).toList();
    }

    static Map<String, Object> languageSchema() {
        List<String> codes = new ArrayList<>(languageCodes());
        codes.add(null);
        return OrderedMaps.of("type", List.of("string", "null"), "enum", codes);
    }

    static LearningTag language(String code) {
        if (code == null) return null;
        for (var tag : values()) {
            if (tag.group != CONTENT_DEVELOPMENT && tag.name().equals(code)) return tag;
        }
        return null;
    }

    private static final java.util.regex.Pattern ARTICLES = java.util.regex.Pattern.compile("\\b(?:a|an|the)\\b",
            java.util.regex.Pattern.CASE_INSENSITIVE);

    boolean matchesEdit(String before, String after) {
        if (this != ARTICLE) return true;
        return !articles(before).equals(articles(after));
    }

    private static java.util.List<String> articles(String text) {
        return ARTICLES.matcher(text.toLowerCase(java.util.Locale.ROOT)).results()
                .map(java.util.regex.MatchResult::group).toList();
    }

    static final String PROMPT = """
            For each actual correction only, set internal errorTag to the single best matching code:
            ARTICLE, VERB_TENSE, VERB_FORM, SUBJECT_VERB_AGREEMENT, NOUN_NUMBER, PREPOSITION,
            WORD_ORDER, SENTENCE_CORE, CLAUSE_LINK, WORD_CHOICE, COLLOCATION, IDIOMATIC_PHRASING.
            Use null for uncertainty, optional style or naturalness. Do not add edits to assign a tag.
            Keep these codes out of all learner-facing fields.
            """;
}
