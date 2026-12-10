package com.writeloop.service;

import com.writeloop.persistence.NpcMissionSessionRepository;
import com.writeloop.persistence.NpcMissionTurnRepository;
import com.writeloop.persistence.NpcRelationshipMoodRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class NpcMissionOpeningServiceNeighborNewsTest {
    private static final LocalDate DATE = LocalDate.of(2026, 12, 4);
    private static final LocalDate SINCE = DATE.minusDays(6);
    private final NpcNeighborActivity activity = mock(NpcNeighborActivity.class);
    private final NpcMissionOpeningService service = new NpcMissionOpeningService(mock(NpcMissionSessionRepository.class),
            mock(NpcMissionTurnRepository.class), mock(NpcLearningContext.class), mock(NpcSceneContext.class),
            mock(OpenAiNpcMissionClient.class), mock(TransactionTemplate.class), mock(NpcUserFactService.class),
            activity, mock(NpcSmalltalkCatalogService.class), mock(NpcRelationshipMoodRepository.class));
    private final NpcMemoryContext context = new NpcMemoryContext(List.of("music"), "", List.of(), List.of(), "", "");

    @Test
    void lookupFailureAndShopListenersGetNoNews() {
        assertThat(service.neighborNews(1, NpcMissionCatalog.ARTHUR, DATE, context)).isEmpty();
        verifyNoInteractions(activity);
        when(activity.conversations(1, "oliver", SINCE, DATE)).thenThrow(new IllegalStateException());
        assertThat(service.neighborNews(1, NpcMissionCatalog.OLIVER, DATE, context)).isEmpty();
    }

    @Test
    void onlyRegisteredChapterOfItsOwnStoryCanSpeak() {
        when(activity.conversations(1, "oliver", SINCE, DATE)).thenReturn(List.of(
                chapter(1, "luna", "removed-episode"), chapter(2, "luna", "moon-seed"), chapter(3, "hazel", "moon-seed")));
        assertThat(service.neighborNews(1, NpcMissionCatalog.OLIVER, DATE, context))
                .isEqualTo("헤이즐 소식이야. 작은 새싹이 고개를 숙여서 걱정이래.");
    }

    @ParameterizedTest
    @CsvSource({"FAVORITE,아주 기뻐했대", "LIKED,고마워했대", "NORMAL,고마워했대"})
    void contextAndAffinityRankTwoDifferentSpeakersAndRejectUnregisteredGifts(String tier, String reaction) {
        when(activity.gifts(1, "oliver", SINCE, DATE)).thenReturn(List.of(
                gift(1, "hazel", "retired-item", tier), gift(2, "kyle", "wear-hat-bramble-beret", tier),
                gift(3, "milo", "wear-hat-bramble-beret", tier), gift(4, "arthur", "wear-hat-bramble-beret", tier)));
        when(activity.conversations(1, "oliver", SINCE, DATE)).thenReturn(List.of(chapter(5, "luna", "window-song")));
        when(activity.facts(1, "oliver", SINCE, DATE)).thenReturn(List.of(
                new NpcNeighborActivity.Fact(6, "luna", DATE.minusDays(1), SINCE.atStartOfDay(), "luna_record/jazz",
                        "preference", "evening_music", "They enjoy jazz on quiet evenings."),
                new NpcNeighborActivity.Fact(7, "hazel", DATE, DATE.atStartOfDay(), "hazel_flowers/violet",
                        "hobby", "favorite_flower", "Sensitive free text")));
        assertThat(service.neighborNews(1, NpcMissionCatalog.OLIVER, DATE, context))
                .startsWith("루나 소식이야. 빗방울").contains("카일 소식도 있어.", "베리 베레모", reaction)
                .doesNotContain("jazz", "헤이즐", "아서", "마일로", "Sensitive");
    }

    private NpcNeighborActivity.Conversation chapter(long id, String npc, String episode) {
        return new NpcNeighborActivity.Conversation(id, npc, DATE, DATE.atTime(12, 0), episode, 2);
    }

    private NpcNeighborActivity.Gift gift(long id, String npc, String item, String tier) {
        return new NpcNeighborActivity.Gift(id, npc, DATE, DATE.atTime(14, 0), item, "wearable", tier);
    }
}
