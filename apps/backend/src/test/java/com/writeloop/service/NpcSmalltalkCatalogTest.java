package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.writeloop.dto.NpcMissionDto;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

import java.time.LocalDate;
import java.util.HashSet;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class NpcSmalltalkCatalogTest {
    @ParameterizedTest
    @EnumSource(NpcMissionCatalog.class)
    void dailyPromptsRotateAndSavedKeysResolveOnOtherDates(NpcMissionCatalog npc) {
        var start = LocalDate.of(2026, 12, 5);
        var seen = new HashSet<String>();
        for (int offset = 0; offset <= 5; offset++) {
            var date = start.plusDays(offset);
            var prompt = NpcSmalltalkCatalog.resolve(npc, date, null);
            if (!seen.add(prompt.key())) {
                assertThat(prompt).isEqualTo(NpcSmalltalkCatalog.resolve(npc, start, null));
                break;
            }
            assertThat(NpcSmalltalkCatalog.resolve(npc, date.plusDays(1), prompt.key())).isEqualTo(prompt);
            assertThat(prompt.key()).startsWith(npc.id + "_").hasSizeLessThanOrEqualTo(64);
            assertThat(prompt.promptEn()).isNotBlank();
            assertThat(prompt.promptKo()).isNotBlank();
            var options = prompt.view(false).options();
            assertThat(options).extracting(NpcMissionDto.SmalltalkOption::key).hasSize(2).doesNotHaveDuplicates();
            for (var option : options) {
                var choice = prompt.choice(option.key());
                assertThat(option.labelEn()).isNotBlank();
                assertThat(option.labelKo()).isNotBlank();
                assertThat(choice.replyEn()).isNotBlank().hasSizeLessThanOrEqualTo(60);
                assertThat(choice.replyKo()).isNotBlank();
                var fact = choice.fact();
                if (fact != null) {
                    assertThat(NpcUserFactService.Fact.normalized(fact.category(), fact.factKey(), fact.factText()))
                            .isEqualTo(fact);
                }
            }
        }
        if (npc.isShop()) assertThat(seen).hasSize(1);
        else assertThat(seen.size()).isBetween(4, 5);
    }

    @Test
    void previousSessionConstructorAndJsonStillWork() throws Exception {
        var previous = new NpcMissionDto(11L, "oliver", "올리버", "Oliver", "구름 우체부", LocalDate.of(2026, 12, 5),
                "letter", "편지", "안부", "Hello!", "안녕!", List.of("Hi!"), "ACTIVE", null, 0, false, null,
                List.of(), false, List.of(), false, 0, NpcFriendship.state(0, 0), null,
                new NpcMissionDto.RewardSummary(0, 0, 0, 0));
        assertThat(previous.smalltalk()).isNull();
        var json = new ObjectMapper().findAndRegisterModules();
        ObjectNode oldPayload = json.valueToTree(previous);
        oldPayload.remove("smalltalk");
        assertThat(json.treeToValue(oldPayload, NpcMissionDto.class)).isEqualTo(previous);
    }
}
