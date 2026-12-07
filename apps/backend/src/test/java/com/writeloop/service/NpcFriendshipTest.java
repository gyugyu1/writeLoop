package com.writeloop.service;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static org.assertj.core.api.Assertions.assertThat;

class NpcFriendshipTest {
    @ParameterizedTest
    @CsvSource({"0,1", "2,1", "3,2", "8,3"})
    void levelReflectsAccumulatedFriendshipPoints(int points, int expectedLevel) {
        assertThat(NpcFriendship.state(points, 0).level()).isEqualTo(expectedLevel);
    }

    @ParameterizedTest
    @CsvSource({"0,little space", "3,familiar face", "8,regular visitor", "15,trusted friend", "25,old friend"})
    void distanceGuidesToneWithoutAddingATranslationPrefix(int points, String cue) {
        var friendship = NpcFriendship.state(points, 0);
        assertThat(NpcFriendship.prompt(friendship)).contains(cue)
                .doesNotContain("안녕", "Friendship level", friendship.titleKo()).doesNotMatch(".*[0-9].*");
    }
}
