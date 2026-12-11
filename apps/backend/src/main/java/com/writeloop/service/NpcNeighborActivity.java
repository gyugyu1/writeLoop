package com.writeloop.service;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

@Repository
@RequiredArgsConstructor
class NpcNeighborActivity {
    private final JdbcClient jdbc;

    record Gift(long id, String npcId, LocalDate giftDate, LocalDateTime createdAt, String itemType, String itemKind, String reactionTier) {}
    /** contextTags는 저장된 JSON 배열 문자열 그대로다(NpcMemoryContext.tags로 읽는다). */
    record Fact(long id, String npcId, LocalDate sourceDate, LocalDateTime updatedAt, String gossipKey,
                String category, String factKey, String factText, String contextTags) {}
    record Conversation(long id, String npcId, LocalDate missionDate, LocalDateTime clearedAt,
                        String episodeKey, Integer episodeDay) {}

    Optional<LocalDate> lastSessionDate(long userId, String npcId, LocalDate today) {
        return jdbc.sql("""
                select mission_date from npc_mission_sessions
                where user_id = ? and npc_id = ? and mission_date < ?
                order by mission_date desc limit 1
                """).params(userId, npcId, today).query(LocalDate.class).optional();
    }

    private static final String SOURCES = """
            left join npc_relationship_moods m on m.user_id = e.user_id and m.npc_id = e.npc_id
            where e.user_id = ? and e.npc_id <> ? and coalesce(m.mood, 0) = 0
              and e.npc_id in ('oliver', 'hazel', 'milo', 'luna', 'kyle')
            """;

    List<Gift> gifts(long userId, String npcId, LocalDate since, LocalDate today) {
        return jdbc.sql("""
                select e.id, e.npc_id, gift_date, e.created_at, item_type, item_kind, reaction_tier from npc_gifts e
                """ + SOURCES + " and gift_date between ? and ?")
                .params(userId, npcId, since, today).query(Gift.class).list();
    }

    List<Fact> facts(long userId, String npcId, LocalDate since, LocalDate today) {
        return jdbc.sql("""
                select e.id, e.npc_id, source_date, e.updated_at, gossip_key, category, fact_key, fact_text,
                       cast(context_tags as char) as context_tags
                from npc_user_facts e
                """ + SOURCES + """
                 and source_date between ? and ? and gossip_key is not null and category in ('preference', 'hobby', 'habit')
                """).params(userId, npcId, since, today).query(Fact.class).list();
    }

    List<Conversation> conversations(long userId, String npcId, LocalDate since, LocalDate today) {
        return jdbc.sql("""
                select e.id, e.npc_id, mission_date, cleared_at, episode_key, episode_day
                from npc_mission_sessions e
                """ + SOURCES + """
                 and mission_date between ? and ? and e.opening_reserved_until is null
                 and episode_key is not null and cleared_at is not null and coalesce(episode_advanced, true) = true
                """).params(userId, npcId, since, today).query(Conversation.class).list();
    }
}
