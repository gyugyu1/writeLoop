package com.writeloop.service;

import com.writeloop.dto.NpcMissionDto.SuggestedExpression;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

import java.time.LocalDate;
import java.util.HashSet;

import static org.assertj.core.api.Assertions.assertThat;

class VillagePostcardSenderTest {
    private static final LocalDate DATE = LocalDate.of(2026, 12, 5);

    @ParameterizedTest
    @EnumSource(VillagePostcardSender.class)
    void everySenderGreetsAndSignsOffDifferentlyAtEachDistance(VillagePostcardSender sender) {
        var englishGreetings = new HashSet<String>();
        var koreanGreetings = new HashSet<String>();
        var englishEndings = new HashSet<String>();
        var koreanEndings = new HashSet<String>();
        var signature = sender.write(DATE, null, NpcFriendship.STRANGER).suggestedExpression();
        for (var distance : NpcFriendship.values()) {
            var card = sender.write(DATE, null, distance);
            assertThat(card.senderId()).isEqualTo(sender.id());
            assertThat(card.suggestedExpression()).isEqualTo(signature);
            var english = card.messageEn().split("(?<=[.!?]) ");
            var korean = card.messageKo().split("(?<=[.!?]) ");
            assertThat(englishGreetings.add(english[0])).isTrue();
            assertThat(koreanGreetings.add(korean[0])).isTrue();
            assertThat(englishEndings.add(english[english.length - 1])).isTrue();
            assertThat(koreanEndings.add(korean[korean.length - 1])).isTrue();
        }
    }

    @Test
    void olderSavedExpressionWithoutAnExampleCanStillBeSharedInTheLetter() {
        var sender = VillagePostcardSender.OLIVER;
        var saved = new SuggestedExpression("on a whim", "문득", null);
        var card = sender.write(DATE, saved, NpcFriendship.CONFIDANT);
        assertThat(card.messageEn()).contains("on a whim");
        assertThat(card.messageKo()).contains("on a whim");
        assertThat(card.suggestedExpression()).isEqualTo(sender.write(DATE, null, NpcFriendship.CONFIDANT).suggestedExpression());
    }
}
