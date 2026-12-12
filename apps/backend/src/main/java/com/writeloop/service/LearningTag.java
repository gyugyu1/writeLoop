package com.writeloop.service;

import com.writeloop.util.OrderedMaps;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static com.writeloop.service.LearningTag.Group.*;

enum LearningTag {
    ARTICLE(GRAMMAR_ACCURACY, "관사(a·an·the) 쓰기"),
    VERB_TENSE(GRAMMAR_ACCURACY, "동사 시제 맞추기"),
    VERB_FORM(GRAMMAR_ACCURACY, "동사 형태 맞추기"),
    SUBJECT_VERB_AGREEMENT(GRAMMAR_ACCURACY, "주어·동사 수일치"),
    NOUN_NUMBER(GRAMMAR_ACCURACY, "명사 단수·복수 쓰기"),
    PREPOSITION(GRAMMAR_ACCURACY, "전치사 쓰기"),
    WORD_ORDER(SENTENCE_STRUCTURE, "문장 어순 맞추기"),
    SENTENCE_CORE(SENTENCE_STRUCTURE, "주어·동사 문장 뼈대"),
    CLAUSE_LINK(SENTENCE_STRUCTURE, "접속사·문장 연결"),
    WORD_CHOICE(NATURAL_EXPRESSION, "뜻에 맞는 단어 선택"),
    COLLOCATION(NATURAL_EXPRESSION, "어울리는 표현(연어) 쓰기"),
    IDIOMATIC_PHRASING(NATURAL_EXPRESSION, "자연스러운 일상 표현"),
    REASON_SUPPORT(CONTENT_DEVELOPMENT, "내 생각에 이유 붙이기"),
    SPECIFIC_DETAIL(CONTENT_DEVELOPMENT, "구체적인 예시·장면 덧붙이기"),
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
