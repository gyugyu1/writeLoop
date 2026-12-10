package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.NpcMissionDto.RevisitLine;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

class NpcRevisitGreetingsTest {
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final NpcRevisitGreetings greetings = new NpcRevisitGreetings(jdbc, new ObjectMapper());

    @Test
    void acceptsABundledPairWithoutTheDialoguePack() {
        var line = new RevisitLine("Oh, hello again! Did you forget something?", "어, 또 왔네! 두고 간 거라도 있어?");

        assertThat(greetings.verify(NpcMissionCatalog.OLIVER, 0, 1, line)).isPresent();
        verifyNoInteractions(jdbc);
    }

    @Test
    void aSullenNeighborOnlyAcceptsTheOpeningTheServerSent() {
        var npc = NpcMissionCatalog.OLIVER;
        var opening = NpcMood.of(npc).opening(npc, -2, 3);
        var cheerful = new RevisitLine("Oh, hello again! Did you forget something?", "어, 또 왔네! 두고 간 거라도 있어?");

        assertThat(greetings.verify(npc, -2, 3, new RevisitLine(opening.en(), opening.ko()))).contains(opening);
        assertThat(greetings.verify(npc, -2, 3, cheerful)).isEmpty();
        assertThat(greetings.verify(npc, -2, 3, new RevisitLine(opening.en(), "다른 번역"))).isEmpty();
        verifyNoInteractions(jdbc);
    }
}
