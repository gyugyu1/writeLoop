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
}
