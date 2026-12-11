package com.writeloop.service;

import com.writeloop.dto.VillageNotebookDto.*;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class VillageNotebookServiceTest {
    @Test
    void readsTheRememberedWordsWithoutRemovingDashesInsideTheRemark() {
        assertThat(VillageNotebookService.memoryLine("별 모양 문패", "별  모양 문패 — I saw\na star — right there."))
                .isEqualTo("I saw a star — right there.");
        assertThat(VillageNotebookService.memoryLine("별 모양 문패", "Look — a star!")).isEqualTo("Look — a star!");
        assertThat(VillageNotebookService.memoryLine("별 모양 문패", "별 모양 문패 — ")).isEmpty();
        assertThat(VillageNotebookService.memoryLine("별 모양 문패", " \n ")).isEmpty();
        assertThat(VillageNotebookService.memoryLine("별 모양 문패", null)).isEmpty();
    }

    @Test
    void buildsTenProfilesAndCountsOnlyStampsFromCatalogSenders() {
        var stamps = mock(VillageStampService.class);
        var points = mock(LoopPointService.class);
        var postcards = mock(VillagePostcardService.class);
        var date = LocalDate.of(2026, 12, 1);
        var opened = new VillageStampService.Opened(2, date);
        when(stamps.openedBySender(17L)).thenReturn(Map.of("arthur", opened, "unknown", opened));

        var book = new VillageNotebookService(mock(JdbcTemplate.class), stamps, postcards, points,
                mock(NpcKeepsakeService.class)).notebook(17L, 0);

        assertThat(book.neighbors()).extracting(Neighbor::id).containsExactly("oliver", "hazel", "arthur", "chloe", "leo", "celine", "milo", "luna", "kyle", "bruno");
        assertThat(book.neighbors()).extracting(Neighbor::nameKo).containsExactly("올리버", "헤이즐", "아서", "클로이", "레오", "셀린", "마일로", "루나", "카일", "브루노");
        assertThat(book.neighbors()).allSatisfy(n -> {
            assertThat(n.relationshipTone()).isNull();
            assertThat(n.roleKo()).isNotBlank();
            assertThat(n.introKo()).isNotBlank();
        });
        assertThat(book.neighbors()).filteredOn(n -> List.of("oliver", "hazel", "milo", "luna", "kyle").contains(n.id())).allSatisfy(n -> {
            assertThat(n.hasDialogue()).isTrue();
            assertThat(n.friendship()).isEqualTo(new Friendship(1, "낯선 이웃", 0, 3));
            assertThat(n.episodes()).hasSize(3).allMatch(e -> e.clearedDays() == 0 && !e.completed() && e.entries().isEmpty());
        });
        assertThat(book.neighbors()).filteredOn(n -> List.of("arthur", "chloe", "leo", "celine", "bruno").contains(n.id())).allSatisfy(n -> {
            assertThat(n.hasDialogue()).isTrue();
            assertThat(n.friendship().level()).isOne();
            assertThat(n.friendship().impressionKo()).isNotBlank();
            assertThat(n.episodes()).hasSize(1).allMatch(e -> e.clearedDays() == 0 && !e.completed() && e.entries().isEmpty());
            assertThat(n.clearedMissionCount()).isZero();
            assertThat(n.practicedExpressionCount()).isZero();
        });
        assertThat(book.neighbors().get(2).openedPostcardCount()).isEqualTo(2);
        assertThat(book.neighbors().get(2).stampCollected()).isTrue();
        var bruno = book.neighbors().get(9);
        assertThat(bruno.id()).isEqualTo("bruno");
        assertThat(bruno.personalityLabelKo()).isNotBlank();
        assertThat(bruno.personalitySummaryKo()).isNotBlank();
        assertThat(bruno.introKo()).isEqualTo("설계도를 펼쳐 놓고 이웃의 집을 손봐요.");
        var items = book.stamps().items();
        assertThat(items).extracting(Stamp::senderId).containsExactlyElementsOf(book.neighbors().stream().map(Neighbor::id).toList());
        assertThat(items.get(2)).isEqualTo(new Stamp("arthur", "아서", "가구점 주인", true, 2, date));
        assertThat(items.getFirst().firstOpenedDate()).isNull();
        assertThat(book.stamps()).isEqualTo(new Stamps(1, 10, false, 50, false, items, List.of(
                new StampMilestone(6, 50, false, false), new StampMilestone(9, 80, false, false),
                new StampMilestone(10, 50, false, false))));
        verify(points).stampCollectionClaimed(17L, VillageStampTier.SIX);
        verify(points).stampCollectionClaimed(17L, VillageStampTier.NINE);
        verify(points).stampCollectionClaimed(17L, VillageStampTier.TEN);
        verifyNoMoreInteractions(points);
    }
}
