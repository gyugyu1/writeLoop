package com.writeloop.support;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class NpcMoodMigrationTest extends IntegrationTestSupport {
    @Test
    void upgradesPopulatedV138AndRestartsWithSignedScoresAndScopedKeys() {
        var mysql = IntegrationTestContainers.mysql();
        String schema = "mood_" + UUID.randomUUID().toString().replace("-", "");
        jdbc.execute("create database " + schema + " character set utf8mb4 collate utf8mb4_unicode_ci");
        var source = new DriverManagerDataSource(mysql.getJdbcUrl().replace("/writeloop", "/" + schema),
                mysql.getUsername(), mysql.getPassword());
        var db = new JdbcTemplate(source);
        Flyway.configure().dataSource(source).target("138").load().migrate();
        db.update("insert into users(email,password_hash,display_name) values ('old@example.test','hash','old')");
        long user = db.queryForObject("select id from users where email='old@example.test'", Long.class);
        db.update("""
                insert into npc_mission_sessions(user_id,npc_id,mission_date,mission_key,mission_title_ko,
                  mission_guide_ko,opening_en,opening_ko,suggested_phrases_json,status,friendship_points,created_at,updated_at)
                values (?,'oliver',curdate(),'old','기록','말 걸기','Hello','안녕','[]','ACTIVE',8,now(),now())
                """, user);
        long session = db.queryForObject("select id from npc_mission_sessions where user_id=?", Long.class, user);
        db.update("insert into npc_mission_turns(session_id,turn_no,speaker,message_en,created_at) values (?,1,'NPC','Hello',now())", session);
        var flyway = Flyway.configure().dataSource(source).target("139").load();
        assertThat(flyway.migrate().migrationsExecuted).isOne();
        flyway.validate();
        assertThat(Flyway.configure().dataSource(source).target("139").load().migrate().migrationsExecuted).isZero();
        assertThat(db.queryForObject("select friendship_points from npc_mission_sessions where id=?", Integer.class, session)).isEqualTo(8);
        assertThat(db.queryForObject("select message_en from npc_mission_turns where interaction_kind is null and client_request_id is null", String.class)).isEqualTo("Hello");
        assertThat(db.queryForObject("select count(*) from npc_relationship_moods", Integer.class)).isZero();
        String insert = "insert into npc_relationship_moods(user_id,npc_id,mood,revision,updated_at) values(?,?,?,?,now())";
        for (int invalid : new int[]{-3,1}) {
            assertThatThrownBy(() -> db.update(insert, user, "oliver", invalid, 0)).isInstanceOf(DataAccessException.class);
        }
        assertThatThrownBy(() -> db.update(insert, user, "unknown", 0, 0)).isInstanceOf(DataAccessException.class);
        assertThatThrownBy(() -> db.update(insert, user, "oliver", -1, -1)).isInstanceOf(DataAccessException.class);
        assertThatThrownBy(() -> db.update(insert, -1, "oliver", -1, 0)).isInstanceOf(DataAccessException.class);
        db.update(insert, user, "oliver", -2, 1);
        assertThatThrownBy(() -> db.update(insert, user, "oliver", -1, 2)).isInstanceOf(DataAccessException.class);
        String turn = "insert into npc_mission_turns(session_id,turn_no,speaker,message_en,interaction_kind,client_request_id,created_at) values(?,?,'USER','Sorry.',?,?,now())";
        String key = UUID.randomUUID().toString();
        db.update(turn, session, 2, "REPAIR", key);
        assertThatThrownBy(() -> db.update(turn, session, 3, "REPAIR", key)).isInstanceOf(DataAccessException.class);
        assertThatThrownBy(() -> db.update(turn, session, 3, "OTHER", null)).isInstanceOf(DataAccessException.class);
        db.update("update npc_mission_sessions set friendship_points=-1 where id=?", session);
        assertThat(db.queryForObject("select friendship_points from npc_mission_sessions where id=?", Integer.class, session)).isEqualTo(-1);
    }
}
