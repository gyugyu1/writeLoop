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
    @CsvSource({"0,Would you like to,안녕하세요", "3,hello again,반가워요", "8,Come sit with me,잠깐 앉을래",
            "15,Between us,실은 말이야", "25,Saved you a spot,네 자리 비워 뒀지"})
    void naturalAddressInBothLanguagesFollowsTheExistingThresholds(int points, String english, String korean) {
        var friendship = NpcFriendship.state(points, 0);
        assertThat(NpcFriendship.prompt(friendship)).contains(english, korean)
                .doesNotContain("Friendship level", friendship.titleKo()).doesNotMatch(".*[0-9].*");
    }
}
