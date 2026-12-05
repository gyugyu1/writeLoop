package com.writeloop.service;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.text.Normalizer;
import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
public class NpcUserFactService {
    static final List<String> CATEGORIES = List.of("preference", "habit", "pet", "hobby", "plan", "mood", "general");
    private static final int MAX_FACTS = 20;
    private static final Pattern WHITESPACE = Pattern.compile("(?U)\\s+");
    private final JdbcClient jdbc;

    public record CallbackFact(long id, String factText) {}

    record Fact(String category, String factKey, String factText) {
        static Fact normalized(String category, String key, String text) {
            category = clean(category).toLowerCase(Locale.ROOT);
            key = clean(key).toLowerCase(Locale.ROOT).replaceAll("[ _-]+", "_");
            text = clean(text);
            if (!CATEGORIES.contains(category) || key.isEmpty() || text.isEmpty()
                    || key.codePointCount(0, key.length()) > 64 || text.codePointCount(0, text.length()) > 160) {
                return null;
            }
            return new Fact(category, key, text);
        }

        private static String clean(String value) {
            if (value == null) return "";
            return WHITESPACE.matcher(Normalizer.normalize(value, Normalizer.Form.NFC)).replaceAll(" ").strip();
        }
    }

    @Transactional
    public void recordFact(long userId, String npcId, String category, String factKey, String factText, LocalDate sourceDate) {
        var fact = Fact.normalized(category, factKey, factText);
        if (fact == null || sourceDate == null) return;
        // 첫 기억부터 같은 사용자의 동시 저장을 직렬화해 이웃별 상한을 지킨다.
        jdbc.sql("select id from users where id = ? for update").param(userId).query(Long.class).single();
        jdbc.sql("""
                insert into npc_user_facts (user_id, npc_id, category, fact_key, fact_text, source_date)
                values (:user, :npc, :category, :key, :text, :date)
                on duplicate key update
                    category = case when source_date <= :date then :category else category end,
                    fact_text = case when source_date <= :date then :text else fact_text end,
                    source_date = greatest(source_date, :date)
                """).param("user", userId).param("npc", npcId).param("category", fact.category())
                .param("key", fact.factKey()).param("text", fact.factText()).param("date", sourceDate).update();
        var ids = jdbc.sql("""
                select id from npc_user_facts where user_id = ? and npc_id = ?
                order by source_date desc, id desc for update
                """).params(userId, npcId).query(Long.class).list();
        if (ids.size() > MAX_FACTS) {
            jdbc.sql("delete from npc_user_facts where id in (:ids)").param("ids", ids.subList(MAX_FACTS, ids.size())).update();
        }
    }

    public List<CallbackFact> pickCallbackFacts(long userId, String npcId, LocalDate today, int limit) {
        if (limit <= 0) return List.of();
        return jdbc.sql("""
                select id, fact_text from npc_user_facts
                where user_id = ? and npc_id = ? and source_date < ?
                  and (last_mentioned_date is null or last_mentioned_date <= ?)
                order by case when source_date <= ? then 0 else 1 end,
                         case when last_mentioned_date is null then 0 else 1 end, last_mentioned_date,
                         source_date desc, id desc
                limit ?
                """).params(userId, npcId, today, today.minusDays(3), today.minusDays(2), limit)
                .query((rs, row) -> new CallbackFact(rs.getLong("id"), rs.getString("fact_text"))).list();
    }

    public void markMentioned(List<Long> factIds, LocalDate today) {
        if (factIds.isEmpty()) return;
        jdbc.sql("""
                update npc_user_facts set last_mentioned_date = :today
                where id in (:ids) and (last_mentioned_date is null or last_mentioned_date < :today)
                """).param("today", today).param("ids", factIds).update();
    }
}
