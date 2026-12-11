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

    /** 지난 대화에서 이웃이 남긴 표현 메모(tipKo)를 다음 대화로 돌려보낼 때 보는 기간과 개수. */
    static final int TIP_LOOKBACK_DAYS = 14;
    static final int MAX_TIPS = 2;
    private static final int MAX_TIP_LENGTH = 120;
    private static final Pattern WHITESPACE = Pattern.compile("(?U)\\s+");

    /**
     * 오늘 전에 이웃(누구든)이 답장에 남긴 표현 메모 중 최근 것 2개. 대화창에서 지나간 메모를 다음 대화에서 한 번 더
     * 들려줄 재료다. 사용자 원문이 아니라 이웃 LLM이 쓴 한국어 메모만 쓰고, 길면 자른다.
     */
    List<String> recentTips(long userId, java.time.LocalDate today) {
        var rows = jdbc.queryForList("""
                select t.tip_ko from npc_mission_turns t join npc_mission_sessions s on s.id = t.session_id
                where s.user_id = ? and s.mission_date < ? and s.mission_date >= ?
                  and t.speaker = 'USER' and t.tip_ko is not null and trim(t.tip_ko) <> ''
                order by s.mission_date desc, t.turn_no desc, t.id desc limit 12
                """, String.class, userId, today, today.minusDays(TIP_LOOKBACK_DAYS));
        var tips = new java.util.LinkedHashSet<String>();
        for (String row : rows) {
            String tip = WHITESPACE.matcher(row).replaceAll(" ").strip();
            if (tip.codePointCount(0, tip.length()) > MAX_TIP_LENGTH) {
                tip = tip.substring(0, tip.offsetByCodePoints(0, MAX_TIP_LENGTH));
            }
            if (!tip.isEmpty()) tips.add(tip);
            if (tips.size() == MAX_TIPS) break;
        }
        return List.copyOf(tips);
    }

    private static final Pattern SEPARATORS =Pattern.compile("[^\\p{L}\\p{N}']+");

    static String words(String text) {
        return SEPARATORS.matcher(Normalizer.normalize(text, Normalizer.Form.NFKC)
                .toLowerCase(Locale.ROOT).replace('’', '\'')).replaceAll(" ").strip();
    }

    static boolean containsPhrase(String text, String target) {
        var phrase = words(target);
        return !phrase.isEmpty() && (" " + words(text) + " ").contains(" " + phrase + " ");
    }
}
