package com.writeloop.service;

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
        var signature = sender.write(DATE, NpcFriendship.STRANGER).suggestedExpression();
        for (var distance : NpcFriendship.values()) {
            var card = sender.write(DATE, distance);
            assertThat(card.senderId()).isEqualTo(sender.id());
            assertThat(card.suggestedExpression()).isEqualTo(signature);
            assertThat(card.messageEn()).containsIgnoringCase(signature.expression());
            var english = card.messageEn().split("(?<=[.!?]) ");
            var korean = card.messageKo().split("(?<=[.!?]) ");
            assertThat(english[0]).doesNotContainIgnoringCase("morning");
            assertThat(englishGreetings.add(english[0])).isTrue();
            assertThat(koreanGreetings.add(korean[0])).isTrue();
            assertThat(englishEndings.add(english[english.length - 1])).isTrue();
            assertThat(koreanEndings.add(korean[korean.length - 1])).isTrue();
        }
    }

    @Test
    void mailingIntervalIsStableForAnAccountAndVariesBetweenTwoAndThreeDays() {
        var spans = new HashSet<Integer>();
        for (long userId = 1; userId <= 10; userId++) {
            for (int day = 0; day < 10; day++) {
                var previous = DATE.plusDays(day);
                int span = VillagePostcardService.intervalDays(userId, previous);
                assertThat(VillagePostcardService.intervalDays(userId, previous)).isEqualTo(span);
                spans.add(span);
            }
        }
        assertThat(spans).containsExactlyInAnyOrder(2, 3);
    }

    @Test
    void chloesRibbonPostcardUsesItsOwnExpression() {
        var card = VillagePostcardSender.CHLOE.write(DATE, NpcFriendship.REGULAR);
        assertThat(card.messageEn()).contains("pick out a silk ribbon");
        assertThat(card.suggestedExpression().expression()).isEqualTo("pick out");
    }

    @ParameterizedTest
    @EnumSource(VillagePostcardSender.class)
    void everySentenceKeepsTheSendersRegisterAtEveryDistance(VillagePostcardSender sender) {
        for (var distance : NpcFriendship.values()) {
            var card = sender.write(DATE, distance);
            for (String sentence : card.messageKo().split("(?<=[.!?]) ")) {
                if (sender.resident == null) assertThat(sentence).containsPattern("요[.!?]$");
                else assertThat(sentence).doesNotContain("이웃님", "저는").doesNotContainPattern("요[.!?]$");
            }
        }
    }
}
