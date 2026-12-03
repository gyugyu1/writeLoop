package com.writeloop.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.text.Normalizer;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

@Repository
class NpcLearningContext {
    private final JdbcTemplate jdbc;

    NpcLearningContext(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    record Material(List<String> saved, List<String> answers, List<String> diaries) {
        boolean isEmpty() {
            return saved.isEmpty() && answers.isEmpty() && diaries.isEmpty();
        }

        boolean containsTarget(String target) {
            if (!saved.isEmpty()) return saved.stream().anyMatch(s -> containsPhrase(s, target));
            return answers.stream().anyMatch(s -> containsPhrase(s, target))
                    || diaries.stream().anyMatch(s -> containsPhrase(s, target));
        }
    }

    Material load(long userId) {
        var saved = jdbc.queryForList("""
                select expression from saved_expressions where user_id = ? and expression regexp '[A-Za-z]'
                order by last_saved_at desc, id desc limit 6
                """, String.class, userId);
        var answers = jdbc.queryForList("""
                select left(a.answer_text, 400) from answer_attempts a join answer_sessions s on a.session_id = s.id
                where s.user_id = ? order by a.created_at desc, a.id desc limit 3
                """, String.class, userId);
        var diaries = jdbc.queryForList("""
                select left(entry_text, 400) from diary_entries where user_id = ? and is_draft = 0
                order by updated_at desc, id desc limit 3
                """, String.class, userId);
        return new Material(saved, answers, diaries);
    }

    private static final Pattern SEPARATORS = Pattern.compile("[^\\p{L}\\p{N}']+");

    static String words(String text) {
        return SEPARATORS.matcher(Normalizer.normalize(text, Normalizer.Form.NFKC)
                .toLowerCase(Locale.ROOT).replace('’', '\'')).replaceAll(" ").strip();
    }

    static boolean containsPhrase(String text, String target) {
        var phrase = words(target);
        return !phrase.isEmpty() && (" " + words(text) + " ").contains(" " + phrase + " ");
    }
}
