package com.writeloop.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.text.Normalizer;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
public class NpcUserFactService {
    static final List<String> CATEGORIES = List.of("preference", "habit", "pet", "hobby", "plan", "mood", "general");
    private static final Set<String> LONG_TERM = Set.of("pet", "habit", "hobby", "preference");
    private static final int MAX_FACTS = 20;
    private static final Pattern WHITESPACE = Pattern.compile("(?U)\\s+");
    private final JdbcClient jdbc;
    private final ObjectMapper json;
    private final ObjectProvider<Clock> clocks;

    public record CallbackFact(long id, String factText, LocalDateTime version) {}

    public record Fact(String category, String factKey, String factText, Integer importance, List<String> contextTags) {
        public Fact {
            importance = effectiveImportance(category, importance);
            contextTags = NpcMemoryContext.normalize(contextTags);
        }

        Fact(String category, String factKey, String factText) {
            this(category, factKey, factText, null, List.of());
        }

        static Fact normalized(String category, String key, String text) {
            return normalized(category, key, text, null, List.of());
        }

        static Fact normalized(String category, String key, String text, Integer importance, List<String> tags) {
            category = clean(category).toLowerCase(Locale.ROOT);
            key = clean(key).toLowerCase(Locale.ROOT).replaceAll("[ _-]+", "_");
            text = clean(text);
            if (!CATEGORIES.contains(category) || key.isEmpty() || text.isEmpty()
                    || key.codePointCount(0, key.length()) > 64 || text.codePointCount(0, text.length()) > 160) {
                return null;
            }
            return new Fact(category, key, text, importance, tags);
        }

        private static String clean(String value) {
            if (value == null) return "";
            return WHITESPACE.matcher(Normalizer.normalize(value, Normalizer.Form.NFC)).replaceAll(" ").strip();
        }
    }

    static int effectiveImportance(String category, Integer value) {
        int fallback = switch (category == null ? "" : category) {
            case "mood" -> 1;
            case "pet" -> 4;
            case "preference", "habit", "hobby" -> 3;
            default -> 2;
        };
        if (value == null || value < 1 || value > 5) return fallback;
        if ("mood".equals(category)) return 1;
        return "plan".equals(category) ? Math.min(value, 2) : value;
    }

    private record Memory(CallbackFact callback, LocalDate date, LocalDate mentioned, String category,
                          int importance, List<String> tags) {
        long id() { return callback.id(); }

        boolean expired(LocalDate today) {
            return ("mood".equals(category) && date.isBefore(today.minusDays(2)))
                    || ("plan".equals(category) && date.isBefore(today.minusDays(7)));
        }

        double retention(LocalDate today) {
            long age = ChronoUnit.DAYS.between(date, today);
            double recency = 0.25 + 0.75 * Math.pow(2, -age / 14.0);
            return recency * (0.5 + 0.5 * (importance - 1) / 4.0);
        }
    }

    private static final String SELECT = """
            select id, fact_text, updated_at, source_date, last_mentioned_date, category, importance, context_tags
            from npc_user_facts where user_id = ? and npc_id = ?
            """;

    private Memory read(ResultSet rs, int row) throws SQLException {
        String category = rs.getString("category");
        String rawTags = rs.getString("context_tags");
        List<String> tags;
        try {
            tags = rawTags == null ? List.of() : NpcMemoryContext.tags(json.readTree(rawTags));
        } catch (JsonProcessingException malformed) {
            tags = List.of();
        }
        return new Memory(new CallbackFact(rs.getLong("id"), rs.getString("fact_text"),
                rs.getObject("updated_at", LocalDateTime.class)), rs.getObject("source_date", LocalDate.class),
                rs.getObject("last_mentioned_date", LocalDate.class), category,
                effectiveImportance(category, rs.getObject("importance", Integer.class)), tags);
    }

    @Transactional
    public void recordFact(long userId, String npcId, String category, String factKey, String factText, LocalDate sourceDate) {
        recordFact(userId, npcId, Fact.normalized(category, factKey, factText), null, sourceDate);
    }

    @Transactional
    public void recordFact(long userId, String npcId, Fact input, String gossipKey, LocalDate sourceDate) {
        if (input == null || sourceDate == null) return;
        var fact = Fact.normalized(input.category(), input.factKey(), input.factText(), input.importance(), input.contextTags());
        if (fact == null) return;
        jdbc.sql("select id from users where id = ? for update").param(userId).query(Long.class).single();
        jdbc.sql("""
                insert into npc_user_facts (user_id, npc_id, category, fact_key, fact_text, importance,
                                            context_tags, gossip_key, source_date)
                values (:user, :npc, :category, :key, :text, :importance, :tags, :gossip, :date)
                on duplicate key update
                    category = if(source_date <= :date, :category, category),
                    fact_text = if(source_date <= :date, :text, fact_text),
                    importance = if(source_date <= :date, :importance, importance),
                    context_tags = if(source_date <= :date, :tags, context_tags),
                    gossip_key = if(source_date <= :date, :gossip, gossip_key),
                    source_date = greatest(source_date, :date)
                """).param("user", userId).param("npc", npcId).param("category", fact.category())
                .param("key", fact.factKey()).param("text", fact.factText()).param("importance", fact.importance())
                .param("tags", json.valueToTree(fact.contextTags()).toString()).param("gossip", gossipKey)
                .param("date", sourceDate).update();
        var rows = jdbc.sql(SELECT + " for update").params(userId, npcId).query(this::read).list();
        if (rows.size() <= MAX_FACTS) return;
        var protectedIds = rows.stream().filter(m -> LONG_TERM.contains(m.category()) && m.importance() >= 4)
                .sorted(Comparator.comparingInt(Memory::importance).thenComparing(Memory::date)
                        .thenComparingLong(Memory::id).reversed()).limit(8).map(Memory::id).toList();
        var today = LocalDate.ofInstant(clocks.getIfAvailable(Clock::systemUTC).instant(), ZoneId.of("Asia/Seoul"));
        var victims = rows.stream().filter(m -> !protectedIds.contains(m.id()))
                .sorted(Comparator.comparing((Memory m) -> !m.expired(today))
                        .thenComparingDouble(m -> m.retention(today)).thenComparing(Memory::date)
                        .thenComparingLong(Memory::id)).limit(rows.size() - MAX_FACTS).map(Memory::id).toList();
        jdbc.sql("delete from npc_user_facts where id in (:ids)").param("ids", victims).update();
    }

    public List<CallbackFact> pickCallbackFacts(long userId, String npcId, LocalDate today, int limit) {
        return pickCallbackFacts(userId, npcId, today, limit, null);
    }

    List<CallbackFact> pickCallbackFacts(long userId, String npcId, LocalDate today, int limit, NpcMemoryContext context) {
        if (limit <= 0) return List.of();
        var rows = jdbc.sql(SELECT + """
                and source_date < ? and (last_mentioned_date is null or last_mentioned_date <= ?)
                """).params(userId, npcId, today, today.minusDays(3)).query(this::read).list();
        return rows.stream().filter(m -> !m.expired(today))
                .sorted(Comparator.comparing((Memory m) -> m.date().equals(today.minusDays(1)))
                        .thenComparing(Comparator.comparingDouble((Memory m) ->
                                m.retention(today) * (0.35 + 0.65 * (context == null ? 0 : context.match(m.tags())))).reversed())
                        .thenComparing(Memory::mentioned, Comparator.nullsFirst(Comparator.naturalOrder()))
                        .thenComparing(Memory::date, Comparator.reverseOrder()).thenComparing(Memory::id, Comparator.reverseOrder()))
                .limit(Math.min(2, limit)).map(Memory::callback).toList();
    }

    /** 오늘 이 이웃이 이미 꺼낸 기억. 같은 날 오프닝을 다시 만들 때 새 기억을 소모하지 않으려고 쓴다. */
    List<CallbackFact> mentionedOn(long userId, String npcId, LocalDate today) {
        return jdbc.sql(SELECT + " and last_mentioned_date = ? order by id limit 2")
                .params(userId, npcId, today).query(this::read).list().stream().map(Memory::callback).toList();
    }

    void markMentioned(List<CallbackFact> candidates, LocalDate today) {
        for (var fact : candidates) {
            jdbc.sql("""
                    update npc_user_facts set last_mentioned_date = ?, updated_at = updated_at
                    where id = ? and updated_at = ? and (last_mentioned_date is null or last_mentioned_date <= ?)
                    """).params(today, fact.id(), fact.version(), today.minusDays(3)).update();
        }
    }
}
