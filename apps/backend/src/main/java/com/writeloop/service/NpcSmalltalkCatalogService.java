package com.writeloop.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.service.NpcSmalltalkCatalog.Choice;
import com.writeloop.service.NpcSmalltalkCatalog.Prompt;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Service;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

@Service
@Slf4j
class NpcSmalltalkCatalogService {
    private static final String SELECT = """
            SELECT npc_id, prompt_key, prompt_en, prompt_ko, options_json, active, starts_at, ends_at
            FROM npc_smalltalk_catalog
            """;
    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    private final DialogueCatalogCache<List<Entry>> cache;

    NpcSmalltalkCatalogService(JdbcTemplate jdbc, ObjectMapper json, @Nullable Clock clock) {
        this.jdbc = jdbc;
        this.json = json;
        this.cache = new DialogueCatalogCache<>(clock == null ? Clock.systemUTC() : clock);
    }

    private record Entry(String npc, Prompt prompt, boolean active, LocalDate start, LocalDate end) {
        boolean available(String npcId, LocalDate date) {
            return active && npc.equals(npcId) && (start == null || !date.isBefore(start))
                    && (end == null || !date.isAfter(end));
        }
    }

    Prompt assign(NpcMissionCatalog npc, LocalDate date, NpcStoryletContext context) {
        var pool = entries().stream().filter(e -> e.available(npc.id, date)).map(Entry::prompt)
                .map(p -> new StoryletSelector.Candidate<>(p.key(), p, NpcSmalltalkCatalog.condition(p.key()))).toList();
        var neutral = NpcSmalltalkCatalog.neutral(npc);
        var fallback = new StoryletSelector.Candidate<>(neutral.key(), neutral, StoryletSelector.Condition.ANY);
        return context.select(pool, fallback, com.writeloop.persistence.NpcMissionSessionRepository.Assignment::smalltalkPromptKey);
    }

    // Sessions predating persisted prompt keys keep their original date-based choices.
    private Prompt legacyForDate(NpcMissionCatalog npc, LocalDate date) {
        var eligible = entries().stream().filter(e -> e.available(npc.id, date)).toList();
        if (eligible.isEmpty()) return NpcSmalltalkCatalog.resolve(npc, date, null);
        return eligible.get(Math.floorMod(date.toEpochDay(), eligible.size())).prompt();
    }

    Optional<Prompt> findByPromptKey(String promptKey) {
        var rows = entries();
        var cached = rows.stream().map(Entry::prompt).filter(p -> p.key().equals(promptKey)).findFirst();
        if (cached.isPresent()) return cached;
        var builtIn = NpcSmalltalkCatalog.findByPromptKey(promptKey);
        if (rows.isEmpty() && builtIn.isPresent()) return builtIn;
        // Another server may have opened the session after this server cached the catalog.
        try {
            var found = jdbc.query(SELECT + " WHERE prompt_key = ?", this::read, promptKey);
            if (!found.isEmpty()) return Optional.of(found.get(0).prompt());
        } catch (DataAccessException failure) {
            log.warn("Could not load saved smalltalk prompt ({})", failure.getClass().getSimpleName());
        }
        return builtIn;
    }

    Prompt resolve(NpcMissionCatalog npc, LocalDate date, String savedKey) {
        return savedKey == null ? legacyForDate(npc, date) : findByPromptKey(savedKey).orElseThrow();
    }

    private List<Entry> entries() {
        return cache.get(today -> {
            try {
                return jdbc.query(SELECT + " ORDER BY sort_order, id", this::read);
            } catch (DataAccessException failure) {
                log.warn("Using built-in smalltalk catalog ({})", failure.getClass().getSimpleName());
                return List.of();
            }
        });
    }

    private Entry read(ResultSet rs, int index) throws SQLException {
        Choice[] choices;
        try {
            choices = json.readValue(rs.getString("options_json"), Choice[].class);
        } catch (JsonProcessingException failure) {
            throw new SQLException("Invalid smalltalk options", failure);
        }
        if (choices == null || choices.length != 2 || choices[0] == null || choices[1] == null) {
            throw new SQLException("Smalltalk requires two choices");
        }
        var prompt = new Prompt(rs.getString("prompt_key"), rs.getString("prompt_en"), rs.getString("prompt_ko"),
                choices[0], choices[1]);
        return new Entry(rs.getString("npc_id"), prompt, rs.getBoolean("active"),
                rs.getObject("starts_at", LocalDate.class), rs.getObject("ends_at", LocalDate.class));
    }
}
