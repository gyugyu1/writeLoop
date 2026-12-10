package com.writeloop.service;

import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.LocalDate;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class NpcNeighborActivityTest extends IntegrationTestSupport {
    @Autowired private NpcNeighborActivity activity;

    @Test
    void includesClearedLegacyAndAdvancedEpisodesInConversationSources() {
        String email = "neighbor-activity-" + UUID.randomUUID() + "@example.com";
        jdbc.update("insert into users (email, password_hash, display_name) values (?, 'unused', 'Neighbor activity')", email);
        long user = jdbc.queryForObject("select id from users where email = ?", Long.class, email);
        var today = LocalDate.of(2026, 12, 5);
        var legacyDate = today.minusDays(3);
        var advancedDate = today.minusDays(2);
        episode(user, legacyDate, null, true);
        episode(user, advancedDate, true, true);
        episode(user, today.minusDays(1), false, true);
        episode(user, today, null, false);

        assertThat(activity.conversations(user, "luna", legacyDate, today))
                .extracting(NpcNeighborActivity.Conversation::missionDate)
                .containsExactlyInAnyOrder(legacyDate, advancedDate);
    }

    private void episode(long user, LocalDate date, Boolean advanced, boolean cleared) {
        jdbc.update("""
                insert into npc_mission_sessions (user_id, npc_id, mission_date, mission_key, mission_title_ko,
                  mission_guide_ko, opening_en, opening_ko, suggested_phrases_json, status, created_at, updated_at,
                  episode_key, episode_day, episode_advanced, cleared_at)
                values (?, 'oliver', ?, 'letter', '', '', '', '', '[]', ?, now(), now(), 'lost-letter', 1, ?, ?)
                """, user, date, cleared ? "CLEARED" : "ACTIVE", advanced, cleared ? date.atTime(12, 0) : null);
    }
}
