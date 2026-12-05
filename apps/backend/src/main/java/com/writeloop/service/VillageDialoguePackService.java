package com.writeloop.service;

import com.writeloop.dto.VillageDialoguePackDto;
import com.writeloop.dto.VillageDialoguePackDto.Line;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
@Slf4j
public class VillageDialoguePackService {
    private final JdbcTemplate jdbc;
    private final DialogueCatalogCache<VillageDialoguePackDto> cache;

    VillageDialoguePackService(JdbcTemplate jdbc, @Nullable Clock clock) {
        this.jdbc = jdbc;
        this.cache = new DialogueCatalogCache<>(clock == null ? Clock.systemUTC() : clock);
    }

    public VillageDialoguePackDto current() {
        return cache.get(this::load);
    }

    private VillageDialoguePackDto load(LocalDate today) {
        Map<String, Map<String, List<Line>>> shops = new LinkedHashMap<>();
        Map<String, Map<String, List<Line>>> revisits = new LinkedHashMap<>();
        try {
            jdbc.query("""
                    SELECT scope, speaker_id, slot, text_en, text_ko FROM village_dialogue_lines
                    WHERE active = 1 AND (starts_at IS NULL OR starts_at <= ?) AND (ends_at IS NULL OR ends_at >= ?)
                    ORDER BY sort_order, id
                    """, rs -> {
                var group = "shop_chatter".equals(rs.getString("scope")) ? shops : revisits;
                group.computeIfAbsent(rs.getString("speaker_id"), key -> new LinkedHashMap<>())
                        .computeIfAbsent(rs.getString("slot"), key -> new ArrayList<>())
                        .add(new Line(rs.getString("text_en"), rs.getString("text_ko")));
            }, today, today);
        } catch (DataAccessException failure) {
            log.warn("Village dialogue pack unavailable ({})", failure.getClass().getSimpleName());
            // Empty slots let the app immediately use its bundled lines.
            return new VillageDialoguePackDto(today.toString(), Map.of(), Map.of());
        }
        return new VillageDialoguePackDto(today.toString(), shops, revisits);
    }
}
