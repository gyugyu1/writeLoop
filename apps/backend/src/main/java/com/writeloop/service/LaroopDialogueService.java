package com.writeloop.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.LaroopDialogueDto;
import com.writeloop.dto.LaroopDialogueDto.Line;
import com.writeloop.dto.LaroopDialogueDto.Scene;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.LocalDate;
import java.util.List;

@Service
@Slf4j
@RequiredArgsConstructor
public class LaroopDialogueService {
    static final Duration DEADLINE = Duration.ofSeconds(25);
    private final JdbcTemplate jdbc;
    private final LoopPointService points;
    private final NpcLearningContext learning;
    private final OpenAiLaroopDialogueClient generator;
    private final ObjectMapper json;

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public LaroopDialogueDto today(Long userId, Scene scene) {
        return LlmRequestDeadline.within(DEADLINE, () -> {
            var date = points.seoulToday();
            var pool = jdbc.query("""
                    select id, role_key, category_key, trigger_key, message_ko, expression, meaning_ko,
                           example_en, priority, version from laroop_dialogue_catalog
                    where active = true order by priority desc, id
                    """, (rs, n) -> new Line("common-" + rs.getLong("id"), rs.getString("role_key"),
                    rs.getString("category_key"), rs.getString("trigger_key"), rs.getString("message_ko"),
                    rs.getString("expression"), rs.getString("meaning_ko"), rs.getString("example_en"),
                    rs.getInt("priority"), rs.getInt("version")));
            List<Line> pack = List.of();
            if (userId != null && !pool.isEmpty()) {
                try {
                    pack = dailyPack(userId, date, scene, pool);
                } catch (RuntimeException | JsonProcessingException failure) {
                    // 원문·프롬프트·생성 결과는 로그에 남기지 않는다.
                    log.warn("Laroop daily pack unavailable ({})", failure.getClass().getSimpleName());
                }
            }
            return new LaroopDialogueDto(date, pack, pool);
        });
    }

    record Neighbor(String npc, String memory, String targets) {}

    private List<Line> dailyPack(long userId, LocalDate date, Scene scene, List<Line> pool)
            throws JsonProcessingException {
        var existing = jdbc.queryForList("""
                select lines_json from laroop_daily_dialogue_packs where user_id = ? and pack_date = ?
                """, String.class, userId, date);
        if (!existing.isEmpty()) {
            return existing.getFirst() == null ? List.of() : json.readValue(existing.getFirst(), new TypeReference<>() {});
        }

        var material = learning.load(userId);
        var neighbors = jdbc.query("""
                select npc_id, memory_summary, target_expressions_json from npc_mission_sessions
                where user_id = ? and (nullif(trim(memory_summary), '') is not null
                    or json_length(target_expressions_json) > 0)
                order by updated_at desc, id desc limit 4
                """, (rs, n) -> new Neighbor(rs.getString(1),
                        rs.getString(2) == null ? null : NpcMissionOpeningService.safeMemory(rs.getString(2)), rs.getString(3)), userId);
        if (material.isEmpty() && neighbors.isEmpty()) return List.of();

        if (!generator.circuitAvailable()) return List.of();
        List<Line> pack;
        try {
            // The first admitted HTTP attempt claims the pack. All its retries share that claim.
            pack = generator.generate(material, neighbors, scene, pool, () -> jdbc.update(
                    "insert into laroop_daily_dialogue_packs (user_id, pack_date) values (?, ?)", userId, date));
        } catch (DuplicateKeyException alreadyClaimed) {
            return List.of();
        }
        int updated = jdbc.update("""
                update laroop_daily_dialogue_packs set lines_json = ? where user_id = ? and pack_date = ?
                """, json.writeValueAsString(pack), userId, date);
        return updated == 1 ? pack : List.of();
    }
}
