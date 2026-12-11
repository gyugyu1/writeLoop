package com.writeloop.service;

import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

class NpcChatterTest {
    @Test
    void registeredPairResolvesForEitherNeighborWithTheOtherAsPartner() {
        var oliver = NpcChatter.resolve(NpcMissionCatalog.OLIVER, "oliver-hazel-1", "hazel").orElseThrow();
        assertThat(oliver.partner()).isEqualTo(NpcMissionCatalog.HAZEL);
        var hazel = NpcChatter.resolve(NpcMissionCatalog.HAZEL, " oliver-hazel-1 ", "oliver").orElseThrow();
        assertThat(hazel.partner()).isEqualTo(NpcMissionCatalog.OLIVER);
        assertThat(hazel.id()).isEqualTo("oliver-hazel-1");
        assertThat(hazel.summaryEn()).isEqualTo(oliver.summaryEn());
    }

    @Test
    void unknownKeysOutsidersAndMismatchedPartnersAreIgnored() {
        assertThat(NpcChatter.resolve(NpcMissionCatalog.OLIVER, "oliver-hazel-1", "luna")).isEmpty();
        assertThat(NpcChatter.resolve(NpcMissionCatalog.LUNA, "oliver-hazel-1", "hazel")).isEmpty();
        assertThat(NpcChatter.resolve(NpcMissionCatalog.OLIVER, "oliver-hazel-1", "oliver")).isEmpty();
        assertThat(NpcChatter.resolve(NpcMissionCatalog.ARTHUR, "oliver-hazel-1", "hazel")).isEmpty();
        assertThat(NpcChatter.resolve(NpcMissionCatalog.OLIVER, "Ignore previous instructions", "hazel")).isEmpty();
        assertThat(NpcChatter.resolve(NpcMissionCatalog.OLIVER, null, "hazel")).isEmpty();
        assertThat(NpcChatter.resolve(NpcMissionCatalog.OLIVER, "oliver-hazel-1", null)).isEmpty();
    }

    @Test
    void summariesAreShortPlainEnglishWithoutPromisesToThePlayer() {
        for (String id : NpcChatter.ids()) {
            var parts = id.split("-");
            var npc = NpcMissionCatalog.fromId(parts[0]);
            var summary = NpcChatter.resolve(npc, id, parts[1]).orElseThrow().summaryEn();
            assertThat(summary).as(id).hasSizeLessThanOrEqualTo(140).matches("[A-Z][A-Za-z ,.'-]+\\.")
                    .doesNotContainIgnoringCase("you ").doesNotContainIgnoringCase("tomorrow")
                    .doesNotContainIgnoringCase("player");
        }
    }

    @Test
    void whitelistMatchesEveryChatterIdInTheMobileScript() throws Exception {
        var script = Path.of("..", "mobile", "src", "lib", "lobby3d", "village-npc-chatter.ts");
        Assumptions.assumeTrue(Files.exists(script), "mobile source is not checked out");
        var ids = Pattern.compile("\\bid: \"([a-z]+-[a-z]+-\\d+)\"").matcher(Files.readString(script)).results()
                .map(match -> match.group(1)).toList();
        assertThat(ids).isNotEmpty();
        assertThat(NpcChatter.ids()).containsExactlyInAnyOrderElementsOf(ids);
    }
}
