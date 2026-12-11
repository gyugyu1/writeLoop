package com.writeloop.service;

import com.writeloop.dto.VillageNotebookDto;
import com.writeloop.dto.VillageNotebookDto.*;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class VillageNotebookService {
    private final JdbcTemplate jdbc;
    private final VillageStampService stamps;
    private final VillagePostcardService postcards;
    private final LoopPointService points;
    private final NpcKeepsakeService keepsakes;

    private record MissionTotals(int points, int cleared, int practiced, int mood) {
        static final MissionTotals NONE = new MissionTotals(0, 0, 0, 0);
    }
    private record Story(String npcId, String key) {}
    private record SceneSession(int day, String date, String memory) {}

    @Transactional(readOnly = true)
    public VillageNotebookDto notebook(long userId, int postcardLimit) {
        var opened = stamps.openedBySender(userId);
        var totals = missionTotals(userId);
        var journal = episodeSessions(userId);
        var received = keepsakes.received(userId);
        var neighbors = new ArrayList<Neighbor>();
        var items = new ArrayList<Stamp>();
        int collectedCount = 0;
        for (var sender : VillagePostcardSender.values()) {
            var id = sender.id();
            var cards = opened.getOrDefault(id, VillageStampService.Opened.NONE);
            boolean collected = cards.count() > 0;
            if (collected) collectedCount++;
            items.add(new Stamp(id, sender.nameKo, sender.roleKo, collected, cards.count(), cards.firstDate()));

            var episodes = Arrays.stream(NpcEpisode.values()).filter(e -> e.npc.id.equals(id)).map(e -> {
                var scenes = journal.getOrDefault(new Story(id, e.key), List.of());
                int days = scenes.isEmpty() ? 0 : scenes.getLast().day();
                var entries = scenes.stream().map(s -> e.journalEntry(s.day(), s.date(), s.memory())).toList();
                return new Episode(e.key, e.titleKo, days, days == e.dayCount(), entries);
            }).toList();
            var missions = totals.getOrDefault(id, MissionTotals.NONE);
            var state = NpcFriendship.state(missions.points(), 0);
            var npc = NpcMissionCatalog.fromId(id);
            var friendship = new Friendship(state.level(), state.titleKo(), state.points(), state.nextLevelPoints(),
                    NpcMood.of(npc).impression(missions.mood(), state.level()));
            neighbors.add(new Neighbor(id, sender.nameKo, sender.roleKo, sender.introKo, true,
                    cards.count(), collected, friendship, missions.cleared(), missions.practiced(), episodes, received.get(id),
                    npc.personalityLabelKo, npc.personalitySummaryKo, NpcMood.tone(missions.mood())));
        }
        var milestones = new ArrayList<StampMilestone>();
        for (var tier : VillageStampTier.values()) {
            milestones.add(new StampMilestone(tier.count, tier.points, collectedCount >= tier.count,
                    points.stampCollectionClaimed(userId, tier)));
        }
        var current = milestones.stream().filter(m -> !m.claimed()).findFirst().orElse(milestones.getLast());
        var book = new Stamps(collectedCount, items.size(), current.reached(), current.rewardPoints(),
                current.claimed(), items, milestones);
        return new VillageNotebookDto(neighbors, book, postcards.archive(userId, Math.clamp(postcardLimit, 0, 100)));
    }

    private Map<String, MissionTotals> missionTotals(long userId) {
        var totals = new HashMap<String, MissionTotals>();
        jdbc.query("""
                select s.npc_id, sum(s.friendship_points) as points, count(s.cleared_at) as cleared,
                       sum((select count(*) from npc_mission_turns t where t.session_id = s.id
                            and t.speaker = 'USER' and t.practiced_expression is not null)) as practiced,
                       coalesce(max(m.mood),0) as mood
                from npc_mission_sessions s left join npc_relationship_moods m
                    on m.user_id = s.user_id and m.npc_id = s.npc_id where s.user_id = ? group by s.npc_id
                """, rs -> {
            totals.put(rs.getString("npc_id"), new MissionTotals(rs.getInt("points"), rs.getInt("cleared"), rs.getInt("practiced"), rs.getInt("mood")));
        }, userId);
        return totals;
    }

    private Map<Story, List<SceneSession>> episodeSessions(long userId) {
        var sessions = new HashMap<Story, List<SceneSession>>();
        jdbc.query("""
                select npc_id, episode_key, episode_day, mission_date, mission_title_ko, memory_summary
                from (
                    select npc_id, episode_key, episode_day, mission_date, mission_title_ko, memory_summary,
                           row_number() over (partition by npc_id, episode_key, episode_day order by mission_date, id) as visit
                    from npc_mission_sessions
                    where user_id = ? and coalesce(episode_advanced, cleared_at is not null)
                      and episode_key is not null and episode_day between 1 and 3
                ) visits
                where visit = 1 order by npc_id, episode_key, episode_day
                """, rs -> {
            var story = new Story(rs.getString("npc_id"), rs.getString("episode_key"));
            var scene = new SceneSession(rs.getInt("episode_day"), rs.getObject("mission_date", LocalDate.class).toString(),
                    memoryLine(rs.getString("mission_title_ko"), rs.getString("memory_summary")));
            sessions.computeIfAbsent(story, ignored -> new ArrayList<>()).add(scene);
        }, userId);
        return sessions;
    }

    static String memoryLine(String title, String summary) {
        if (summary == null) return "";
        String line = summary.replaceAll("(?U)\\s+", " ").strip();
        String prefix = title.replaceAll("(?U)\\s+", " ").strip() + " —";
        if (line.equals(prefix)) return "";
        return line.startsWith(prefix + " ") ? line.substring(prefix.length() + 1) : line;
    }
}
