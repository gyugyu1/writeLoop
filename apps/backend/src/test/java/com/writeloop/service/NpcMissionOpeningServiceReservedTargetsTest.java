package com.writeloop.service;

import com.writeloop.persistence.NpcMissionSessionRepository;
import com.writeloop.persistence.NpcMissionTurnRepository;
import com.writeloop.persistence.NpcRelationshipMoodRepository;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class NpcMissionOpeningServiceReservedTargetsTest {
    private final NpcLearningContext learning = mock(NpcLearningContext.class);
    private final NpcMissionOpeningService service = new NpcMissionOpeningService(mock(NpcMissionSessionRepository.class),
            mock(NpcMissionTurnRepository.class), learning, mock(NpcSceneContext.class),
            mock(OpenAiNpcMissionClient.class), mock(TransactionTemplate.class), mock(NpcUserFactService.class),
            mock(NpcNeighborActivity.class), mock(NpcSmalltalkCatalogService.class), mock(NpcRelationshipMoodRepository.class));

    @Test
    void reservedNeighborShowsOnlyTheFirstTwoSavedExpressionsInReviewOrder() {
        // loadForMission은 복습 후보를 앞에 두고 최근 저장 순으로 정제한다. 서먹한 날은 그 앞의 두 개만 쓴다.
        when(learning.loadForMission(1)).thenReturn(new NpcLearningContext.Material(
                List.of("look forward to", "catch up", "take it easy", "by the way"), List.of(), List.of()));

        assertThat(service.reservedTargets(1)).containsExactly("look forward to", "catch up");
    }
}
