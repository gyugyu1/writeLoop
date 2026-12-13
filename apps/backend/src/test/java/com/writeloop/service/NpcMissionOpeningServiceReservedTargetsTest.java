package com.writeloop.service;

import com.writeloop.persistence.NpcMissionSessionEntity;
import com.writeloop.persistence.NpcMissionSessionRepository;
import com.writeloop.persistence.NpcMissionTurnRepository;
import com.writeloop.persistence.NpcRelationshipMood;
import com.writeloop.persistence.NpcRelationshipMoodRepository;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class NpcMissionOpeningServiceReservedTargetsTest {
    @Test
    void reservedOpeningKeepsApologyHintsWithoutLoadingSavedExpressions() {
        var sessions = mock(NpcMissionSessionRepository.class);
        var learning = mock(NpcLearningContext.class);
        var moods = mock(NpcRelationshipMoodRepository.class);
        var scene = mock(NpcSceneContext.class);
        var service = new NpcMissionOpeningService(sessions, mock(NpcMissionTurnRepository.class), learning, scene,
                mock(OpenAiNpcMissionClient.class), new TransactionTemplate(mock(PlatformTransactionManager.class)),
                mock(NpcUserFactService.class), mock(NpcNeighborActivity.class), moods);
        var mood = new NpcRelationshipMood(1, "oliver");
        mood.change(-1, Instant.parse("2026-12-12T00:00:00Z"));
        when(moods.lockRelationship(1, "oliver")).thenReturn(mood);
        when(scene.resolve(any())).thenReturn(NpcVisitContext.resolve("CLEAR", "DAY", "HOME", null, 12));
        when(learning.loadForMission(1)).thenReturn(new NpcLearningContext.Material(
                List.of("look forward to", "catch up"), List.of(), List.of()));
        when(sessions.saveAndFlush(any(NpcMissionSessionEntity.class))).thenAnswer(invocation -> {
            NpcMissionSessionEntity session = invocation.getArgument(0);
            ReflectionTestUtils.setField(session, "id", 42L);
            assertThat(session.getTargetExpressions()).isEmpty();
            assertThat(session.getSuggestedPhrases()).isEqualTo(NpcMood.HINTS);
            return session;
        });

        assertThat(service.open(1, NpcMissionCatalog.OLIVER, LocalDate.of(2026, 12, 13))).isEqualTo(42L);
        verifyNoInteractions(learning);
    }
}
