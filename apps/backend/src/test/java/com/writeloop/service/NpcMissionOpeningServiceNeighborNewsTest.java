package com.writeloop.service;

import com.writeloop.persistence.NpcMissionSessionRepository;
import com.writeloop.persistence.NpcMissionTurnRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class NpcMissionOpeningServiceNeighborNewsTest {
    private static final LocalDate DATE = LocalDate.of(2026, 12, 4);

    private static final LocalDate SINCE = DATE.minusDays(6);
    private final NpcNeighborActivity activity = mock(NpcNeighborActivity.class);
    private NpcMissionOpeningService service;

    @BeforeEach
    void setUp() {
        service = new NpcMissionOpeningService(mock(NpcMissionSessionRepository.class), mock(NpcMissionTurnRepository.class),
                mock(NpcLearningContext.class), mock(NpcSceneContext.class), mock(OpenAiNpcMissionClient.class),
                mock(TransactionTemplate.class), mock(NpcUserFactService.class), activity, mock(NpcSmalltalkCatalogService.class),
                mock(com.writeloop.persistence.NpcRelationshipMoodRepository.class));
    }

    @Test
    void unexpectedRuntimeErrorFallsBackToEmptyNews() {
        when(activity.conversations(1L, "oliver", SINCE, DATE))
                .thenThrow(new IllegalStateException("unexpected"));

        assertThat(service.neighborNews(1L, NpcMissionCatalog.OLIVER, DATE)).isEmpty();
    }

    @Test
    void noNeighborActivityReturnsEmptyNews() {
        assertThat(service.neighborNews(1L, NpcMissionCatalog.OLIVER, DATE)).isEmpty();
    }

    @Test
    void unregisteredEpisodeKeyKeepsMemoryNewsWithoutEpisodePart() {
        when(activity.conversations(1L, "oliver", SINCE, DATE)).thenReturn(List.of(new NpcNeighborActivity.Conversation(
                "luna", DATE, DATE.atStartOfDay(), DATE.atTime(12, 0), "removed-episode", 2, "정원  이야기를\n나눴어요")));

        var news = service.neighborNews(1L, NpcMissionCatalog.OLIVER, DATE);

        assertThat(news).startsWith(NpcMissionCatalog.LUNA.nameKo).contains("정원 이야기를 나눴어요").doesNotContain("일차");
    }

    @Test
    void registeredEpisodeIsIncludedInNews() {
        when(activity.conversations(1L, "oliver", SINCE, DATE)).thenReturn(List.of(new NpcNeighborActivity.Conversation(
                "hazel", DATE, DATE.atStartOfDay(), DATE.atTime(12, 0), "moon-seed", 2, null)));

        assertThat(service.neighborNews(1L, NpcMissionCatalog.OLIVER, DATE))
                .isEqualTo("헤이즐 소식이야. 작은 새싹이 고개를 숙여서 걱정이래.");
    }

    @ParameterizedTest
    @CsvSource({"FAVORITE,아주 기뻐했대", "LIKED,고마워했대", "NORMAL,고마워했대"})
    void combinesLatestKnownGiftAndFactAheadOfOlderScene(String tier, String reaction) {
        when(activity.gifts(1L, "oliver", SINCE, DATE)).thenReturn(List.of(
                new NpcNeighborActivity.Gift("kyle", DATE, DATE.atTime(14, 0), "retired-item", tier),
                new NpcNeighborActivity.Gift("luna", DATE, DATE.atTime(12, 0), "wear-hat-bramble-beret", tier)));
        when(activity.latestFact(1L, "oliver", SINCE, DATE)).thenReturn(Optional.of(
                new NpcNeighborActivity.Fact("milo", DATE, DATE.atTime(13, 0), "재즈를 즐겨 들어.")));
        when(activity.conversations(1L, "oliver", SINCE, DATE)).thenReturn(List.of(new NpcNeighborActivity.Conversation(
                "hazel", DATE, DATE.atStartOfDay(), DATE.atStartOfDay(), "moon-seed", 2, "어제 본 꽃")));

        assertThat(service.neighborNews(1L, NpcMissionCatalog.OLIVER, DATE)).startsWith("마일로 소식이야.")
                .contains("재즈를 즐겨 들어.", "루나", "베리 베레모", reaction)
                .doesNotContain("헤이즐", "카일", "어제 본 꽃", tier);
    }

    @Test
    void oneFreshConversationDetailCanAccompanyAnOlderGift() {
        when(activity.gifts(1L, "oliver", SINCE, DATE)).thenReturn(List.of(new NpcNeighborActivity.Gift(
                "hazel", SINCE, SINCE.atStartOfDay(), "wear-hat-bramble-beret", "FAVORITE")));
        when(activity.conversations(1L, "oliver", SINCE, DATE)).thenReturn(List.of(new NpcNeighborActivity.Conversation(
                "hazel", DATE, DATE.atStartOfDay(), DATE.atTime(12, 0), "moon-seed", 2, "저녁 산책 — 노란 꽃을 봤어.")));

        assertThat(service.neighborNews(1L, NpcMissionCatalog.OLIVER, DATE)).isEqualTo(
                "헤이즐 소식이야. 이런 말도 오갔대. “노란 꽃을 봤어.” 네가 건넨 베리 베레모 선물을 받고 아주 기뻐했대.");
    }
}
