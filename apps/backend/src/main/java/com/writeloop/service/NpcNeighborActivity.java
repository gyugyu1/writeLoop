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

    record Gift(String npcId, LocalDate giftDate, LocalDateTime createdAt, String itemType, String reactionTier) {}
    record Fact(String npcId, LocalDate sourceDate, LocalDateTime updatedAt, String factText) {}
    record Conversation(String npcId, LocalDate missionDate, LocalDateTime createdAt, LocalDateTime updatedAt,
                        String episodeKey, Integer episodeDay, String memorySummary) {}

    Optional<LocalDate> lastSessionDate(long userId, String npcId, LocalDate today) {
        return jdbc.sql("""
                select mission_date from npc_mission_sessions
                where user_id = ? and npc_id = ? and mission_date < ?
                order by mission_date desc limit 1
                """).params(userId, npcId, today).query(LocalDate.class).optional();
    }

    List<Gift> gifts(long userId, String npcId, LocalDate since, LocalDate today) {
        // 이웃별 하루 한 건. 최신 선물이 카탈로그에서 사라졌으면 다음 선물을 확인한다.
        return jdbc.sql("""
                select npc_id, gift_date, created_at, item_type, reaction_tier from npc_gifts
                where user_id = ? and npc_id <> ? and gift_date between ? and ?
                order by gift_date desc, created_at desc, id desc
                """).params(userId, npcId, since, today).query(Gift.class).list();
    }

    private static final String SHAREABLE_CATEGORIES = "('preference', 'hobby', 'pet')";

    Optional<Fact> latestFact(long userId, String npcId, LocalDate since, LocalDate today) {
        return jdbc.sql("""
                select npc_id, source_date, updated_at, fact_text from npc_user_facts
                where user_id = ? and npc_id <> ? and source_date between ? and ? and category in %s
                order by source_date desc, updated_at desc, id desc limit 1
                """.formatted(SHAREABLE_CATEGORIES)).params(userId, npcId, since, today).query(Fact.class).optional();
    }

    List<Conversation> conversations(long userId, String npcId, LocalDate since, LocalDate today) {
        // 기억에는 플레이어의 발언 원문이 담긴다. 같은 대화에 비공개 사실이 있으면 장면만 전한다.
        return jdbc.sql("""
                select s.npc_id, s.mission_date, s.created_at, s.updated_at, s.episode_key, s.episode_day,
                       case when not exists (
                           select 1 from npc_user_facts f where f.user_id = s.user_id and f.npc_id = s.npc_id
                           and f.source_date >= s.mission_date and f.category not in %s
                       ) then s.memory_summary end as memory_summary
                from npc_mission_sessions s
                where s.user_id = ? and s.npc_id <> ? and s.mission_date between ? and ?
                  and s.opening_reserved_until is null and (s.episode_key is not null or s.memory_summary is not null)
                order by s.id desc
                """.formatted(SHAREABLE_CATEGORIES)).params(userId, npcId, since, today).query(Conversation.class).list();
    }
}
