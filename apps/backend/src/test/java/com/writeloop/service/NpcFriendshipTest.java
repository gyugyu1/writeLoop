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
    @CsvSource({"0,What do you like,안녕", "3,hello again,또 보니 반가워", "8,Good to see you,요즘 어때",
            "15,Between us,실은 말이야", "25,You know me,넌 알잖아"})
    void naturalAddressInBothLanguagesFollowsTheExistingThresholds(int points, String english, String korean) {
        var friendship = NpcFriendship.state(points, 0);
        assertThat(NpcFriendship.prompt(friendship)).contains(english, korean)
                .doesNotContain("Friendship level", friendship.titleKo()).doesNotMatch(".*[0-9].*");
    }
}
