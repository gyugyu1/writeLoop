package com.writeloop.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.NpcMissionDto.RevisitLine;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * 앱이 보낸 재방문 인사가 서버가 아는 대사인지 확인한다. 일치할 때만 서버의 문장을 돌려주므로
 * 임의 문자열은 프롬프트와 대화 기록에 들어가지 않는다.
 * 평소 기분이면 대사 팩(village_dialogue_lines)과 앱 내장 대사(npc/revisit-lines.json, 모바일 테스트가 앱과 같은지 확인)를,
 * 서운하거나 냉랭하면 그때 서버가 내려 준 오프닝만 받는다.
 */
@Component
class NpcRevisitGreetings {
    private final JdbcTemplate jdbc;
    private final Map<String, List<RevisitLine>> bundled;

    NpcRevisitGreetings(JdbcTemplate jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        try (var input = new ClassPathResource("npc/revisit-lines.json").getInputStream()) {
            bundled = json.readValue(input, new TypeReference<>() {});
        } catch (IOException failure) {
            throw new UncheckedIOException(failure);
        }
    }

    Optional<NpcMood.Line> verify(NpcMissionCatalog npc, int mood, int friendshipLevel, RevisitLine claim) {
        if (claim == null || claim.en() == null || claim.ko() == null) return Optional.empty();
        if (mood < 0) {
            var opening = NpcMood.of(npc).opening(npc, mood, friendshipLevel);
            return Optional.of(opening).filter(line -> line.en().equals(claim.en()) && line.ko().equals(claim.ko()));
        }
        if (bundled.getOrDefault(npc.id, List.of()).contains(claim)) {
            return Optional.of(new NpcMood.Line(claim.en(), claim.ko()));
        }
        // 앱에 저장해 둔 옛 팩의 대사도 받도록 노출 기간·활성 여부는 보지 않는다.
        return jdbc.query("""
                        SELECT text_en, text_ko FROM village_dialogue_lines
                        WHERE scope = 'npc_revisit' AND speaker_id = ? AND text_en = ? AND text_ko = ?
                        LIMIT 1
                        """, (rs, row) -> new NpcMood.Line(rs.getString("text_en"), rs.getString("text_ko")),
                npc.id, claim.en(), claim.ko()).stream().findFirst();
    }
}
