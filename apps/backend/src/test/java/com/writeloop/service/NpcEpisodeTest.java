package com.writeloop.service;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class NpcEpisodeTest {

    @Test
    void knownEpisodeKeyReturnsMetadata() {
        var episode = NpcEpisode.metadata("lost-letter", 1, true);

        assertThat(episode).isNotNull();
        assertThat(episode.key()).isEqualTo("lost-letter");
        assertThat(episode.day()).isEqualTo(1);
        assertThat(episode.completed()).isTrue();
    }

    @Test
    void unknownEpisodeKeyReturnsNullInsteadOfThrowing() {
        // 에피소드가 삭제·변경돼도 과거 세션 기록 조회가 깨지지 않아야 한다.
        assertThat(NpcEpisode.metadata("removed-episode", 2, false)).isNull();
    }

    @Test
    void missingKeyDayOrOutOfRangeDayReturnsNull() {
        assertThat(NpcEpisode.metadata(null, 1, false)).isNull();
        assertThat(NpcEpisode.metadata("lost-letter", null, false)).isNull();
        assertThat(NpcEpisode.metadata("lost-letter", 0, false)).isNull();
        assertThat(NpcEpisode.metadata("lost-letter", 4, false)).isNull();
    }

    @Test
    void everyNeighborHasAStoryResidentsGetASecondSeasonAndShopsTellTwoDayMiniStories() {
        for (var npc : NpcMissionCatalog.values()) {
            var stories = java.util.Arrays.stream(NpcEpisode.values()).filter(e -> e.npc == npc).toList();
            if (npc.isShop()) {
                assertThat(stories).as(npc.id).hasSize(1).allSatisfy(e -> assertThat(e.dayCount()).isEqualTo(2));
            } else {
                assertThat(stories).as(npc.id).hasSize(3).allSatisfy(e -> assertThat(e.dayCount()).isEqualTo(3));
            }
        }
        assertThat(java.util.Arrays.stream(NpcEpisode.values()).map(e -> e.key).distinct().count())
                .isEqualTo(NpcEpisode.values().length);
    }

    @Test
    void finalDayFollowsEachStoryLength() {
        assertThat(NpcEpisode.finalDay("lost-letter", 3)).isTrue();
        assertThat(NpcEpisode.finalDay("lost-letter", 2)).isFalse();
        assertThat(NpcEpisode.finalDay("rocking-chair", 2)).isTrue();
        assertThat(NpcEpisode.finalDay("rocking-chair", 3)).isFalse();
        assertThat(NpcEpisode.metadata("rocking-chair", 3, false)).isNull();
        assertThat(NpcEpisode.finalDay("removed-episode", 3)).isFalse();
        assertThat(NpcEpisode.finalDay(null, null)).isFalse();
    }

    @Test
    void laterDaysRecallTheEarlierSceneAndShopLinesStayPolite() {
        for (var episode : NpcEpisode.values()) {
            for (int day = 1; day <= episode.dayCount(); day++) {
                var seed = episode.seed(day);
                assertThat(seed.openingEn()).as(seed.key()).endsWith("?").hasSizeLessThanOrEqualTo(130);
                assertThat(episode.metadata(day, false).previewKo() == null).as(seed.key()).isEqualTo(day == episode.dayCount());
                if (episode.npc.isShop()) assertThat(seed.openingKo()).as(seed.key()).endsWith("요?");
                if (day > 1) {
                    assertThat(seed.openingEn()).as(seed.key())
                            .containsAnyOf("Remember", "we ", "we'", "our ", "Our ", "That ", "Those ", "The ");
                }
            }
        }
    }
}
