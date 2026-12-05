package com.writeloop.service;

import com.writeloop.persistence.NpcMissionSessionEntity;
import com.writeloop.persistence.NpcMissionSessionRepository;
import com.writeloop.persistence.NpcMissionTurnRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.Pageable;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class NpcMissionOpeningServiceNeighborNewsTest {
    private static final LocalDate DATE = LocalDate.of(2026, 12, 4);

    private NpcMissionSessionRepository sessions;
    private NpcMissionOpeningService service;

    @BeforeEach
    void setUp() {
        sessions = mock(NpcMissionSessionRepository.class);
        service = new NpcMissionOpeningService(sessions, mock(NpcMissionTurnRepository.class),
                mock(NpcLearningContext.class), mock(OpenAiNpcMissionClient.class), mock(TransactionTemplate.class));
    }

    @Test
    void unexpectedRuntimeErrorFallsBackToEmptyNews() {
        when(sessions.recentNeighborIds(anyLong(), anyString(), any(LocalDate.class), any(Pageable.class)))
                .thenThrow(new IllegalStateException("unexpected"));

        assertThat(service.neighborNews(1L, NpcMissionCatalog.OLIVER, DATE)).isEmpty();
    }

    @Test
    void noNeighborActivityReturnsEmptyNews() {
        when(sessions.recentNeighborIds(anyLong(), anyString(), any(LocalDate.class), any(Pageable.class)))
                .thenReturn(List.of());

        assertThat(service.neighborNews(1L, NpcMissionCatalog.OLIVER, DATE)).isEmpty();
    }

    @Test
    void unregisteredEpisodeKeyKeepsMemoryNewsWithoutEpisodePart() {
        when(sessions.recentNeighborIds(anyLong(), anyString(), any(LocalDate.class), any(Pageable.class)))
                .thenReturn(List.of("luna"));
        var old = mock(NpcMissionSessionEntity.class);
        when(old.getEpisodeKey()).thenReturn("removed-episode");
        when(old.getEpisodeDay()).thenReturn(2);
        when(old.getClearedAt()).thenReturn(Instant.now());
        when(sessions.recentMemories(anyLong(), anyString(), any(LocalDate.class), any(Pageable.class)))
                .thenReturn(List.of("정원  이야기를\n나눴어요"));
        when(sessions.recentEpisodes(anyLong(), anyString(), any(LocalDate.class), any(Pageable.class)))
                .thenReturn(List.of(old));

        var news = service.neighborNews(1L, NpcMissionCatalog.OLIVER, DATE);

        assertThat(news).startsWith(NpcMissionCatalog.LUNA.nameKo).contains("정원 이야기를 나눴어요").doesNotContain("일차");
    }

    @Test
    void registeredEpisodeIsIncludedInNews() {
        when(sessions.recentNeighborIds(anyLong(), anyString(), any(LocalDate.class), any(Pageable.class)))
                .thenReturn(List.of("hazel"));
        var current = mock(NpcMissionSessionEntity.class);
        when(current.getEpisodeKey()).thenReturn("moon-seed");
        when(current.getEpisodeDay()).thenReturn(2);
        when(current.getClearedAt()).thenReturn(null);
        when(sessions.recentMemories(anyLong(), anyString(), any(LocalDate.class), any(Pageable.class)))
                .thenReturn(List.of());
        when(sessions.recentEpisodes(anyLong(), anyString(), any(LocalDate.class), any(Pageable.class)))
                .thenReturn(List.of(current));

        assertThat(service.neighborNews(1L, NpcMissionCatalog.OLIVER, DATE))
                .contains("달빛을 먹는 씨앗").contains("2/3일차").contains("진행 중");
    }
}
