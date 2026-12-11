package com.writeloop.service;

import com.writeloop.persistence.SavedExpressionSourceType;
import com.writeloop.util.UsedExpressionSanitizer;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.text.Normalizer;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

@Repository
class NpcLearningContext {
    private final JdbcTemplate jdbc;

    private final SavedExpressionReviewPlan reviewPlan;

    NpcLearningContext(JdbcTemplate jdbc, SavedExpressionReviewPlan reviewPlan) {
        this.reviewPlan = reviewPlan;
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
        return material(userId, saved);
    }

    Material loadForMission(long userId) {
        var saved = new LinkedHashMap<String, String>();
        for (var candidate : reviewPlan.today(userId).candidates()) {
            var row = candidate.expression();
            addMaterial(saved, row.getExpression(), row.getSourceType());
            if (saved.size() == 2) break;
        }
        // Distinct display phrases can collapse several raw rows. Fetch another page only when necessary.
        for (int offset = 0; saved.size() < 6; offset += 12) {
            var page = jdbc.query("""
                    select expression, source_type from saved_expressions where user_id = ? and expression regexp '[A-Za-z]'
                    order by last_saved_at desc, id desc limit 12 offset ?
                    """, (rs, n) -> new String[]{rs.getString(1), rs.getString(2)}, userId, offset);
            for (var row : page) {
                addMaterial(saved, row[0], SavedExpressionSourceType.valueOf(row[1]));
                if (saved.size() == 6) break;
            }
            if (page.size() < 12) break;
        }
        return material(userId, List.copyOf(saved.values()));
    }

    private static final Pattern ENGLISH = Pattern.compile("[A-Za-z]");

    /** 저장 표현의 한국어 뜻을 표현 낱말(words) 기준으로 찾는 표. 최근 저장한 것이 앞선다. */
    Map<String, String> meaningIndex(long userId) {
        var index = new LinkedHashMap<String, String>();
        jdbc.query("""
                select expression, source_type, meaning_ko from saved_expressions
                where user_id = ? and meaning_ko is not null and trim(meaning_ko) <> ''
                order by last_saved_at desc, id desc limit 200
                """, rs -> {
            String raw = rs.getString(1);
            String meaning = rs.getString(3).strip();
            index.putIfAbsent(words(raw), meaning);
            try {
                index.putIfAbsent(words(UsedExpressionSanitizer.displayExpression(raw,
                        SavedExpressionSourceType.valueOf(rs.getString(2)))), meaning);
            } catch (IllegalArgumentException unknownSource) {
                // 표시용 정리를 못 해도 원문 표현으로 찾은 뜻은 그대로 쓴다.
            }
        }, userId);
        return index;
    }

    static Map<String, String> meanings(List<String> targets, Map<String, String> index) {
        var result = new LinkedHashMap<String, String>();
        for (String target : targets) {
            String meaning = index.get(words(target));
            if (meaning != null) result.put(target, meaning);
        }
        return result;
    }

    private static void addMaterial(Map<String, String> saved, String raw, SavedExpressionSourceType source) {
        var phrase = UsedExpressionSanitizer.displayExpression(raw, source);
        if (ENGLISH.matcher(phrase).find()) saved.putIfAbsent(words(phrase), phrase);
    }

    private Material material(long userId, List<String> saved) {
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
