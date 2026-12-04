package com.writeloop.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.persistence.PromptEntity;
import com.writeloop.persistence.PromptHintEntity;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.List;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 시드 데이터를 코드에서 JSON 리소스로 옮길 때의 값(필드·문자열·순서)이 그대로인지 지킨다.
 * 해시는 옮기기 전 Java 소스의 {@code prompt(...)}/{@code hint(...)} 인자를 같은 규칙으로 이어 붙여 계산한 값이다.
 */
class PromptSeedConfigTest {

    private static final String PROMPT_SEED_SHA256 = "38f89d4a1d2014e3d11a227269a82fa72e8e294bd3c1e5df8f01b314c4857bbd";
    private static final String HINT_SEED_SHA256 = "ca9e7afd3d4f98ddbbf8936f2eb478185e106c120be0d95b2c8f129253e2c6b7";

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void 프롬프트_시드는_옮기기_전과_같은_내용과_순서다() throws Exception {
        List<PromptEntity> prompts = PromptSeedConfig.loadSeededPrompts(objectMapper);

        assertThat(prompts).hasSize(12);
        assertThat(prompts).extracting(PromptEntity::getId).containsExactly(
                "prompt-a-1", "prompt-a-2", "prompt-a-3",
                "prompt-b-1", "prompt-b-2", "prompt-b-3",
                "prompt-c-1", "prompt-c-2", "prompt-c-3",
                "prompt-a-4", "prompt-b-4", "prompt-b-5"
        );
        assertThat(prompts).allSatisfy(prompt -> assertThat(prompt.getActive()).isTrue());

        PromptEntity first = prompts.get(0);
        assertThat(first.getTopic()).isEqualTo("Routine - After Dinner");
        assertThat(first.getDifficulty()).isEqualTo("I");
        assertThat(first.getQuestionEn()).isEqualTo("What do you usually do after dinner, and why do you do it?");
        assertThat(first.getQuestionKo()).isEqualTo("저녁 식사 후에 보통 무엇을 하며, 왜 그 일을 하나요?");
        assertThat(first.getTip()).isEqualTo("저녁 식사 후에 하는 활동과 그 이유를 함께 말해 보세요.");
        assertThat(first.getDisplayOrder()).isEqualTo(1);

        String joined = prompts.stream()
                .map(p -> String.join("|", p.getId(), p.getTopic(), p.getDifficulty(), p.getQuestionEn(),
                        p.getQuestionKo(), p.getTip(), String.valueOf(p.getDisplayOrder())))
                .collect(Collectors.joining("\n"));
        assertThat(sha256(joined)).isEqualTo(PROMPT_SEED_SHA256);
    }

    @Test
    void 힌트_시드는_옮기기_전과_같은_내용과_순서다() throws Exception {
        List<PromptHintEntity> hints = PromptSeedConfig.loadSeededHints(objectMapper);

        assertThat(hints).hasSize(48);
        assertThat(hints).allSatisfy(hint -> {
            assertThat(hint.getActive()).isTrue();
            assertThat(hint.getTitle()).isNull();
        });

        PromptHintEntity first = hints.get(0);
        assertThat(first.getId()).isEqualTo("hint-a-1-1");
        assertThat(first.getPromptId()).isEqualTo("prompt-a-1");
        assertThat(first.getHintType()).isEqualTo("STARTER");
        assertThat(first.getContent()).isEqualTo("\"After dinner, I usually ... because ...\"로 시작해 보세요.");
        assertThat(first.getDisplayOrder()).isEqualTo(1);
        assertThat(hints.get(47).getId()).isEqualTo("hint-b-5-4");

        String joined = hints.stream()
                .map(h -> String.join("|", h.getId(), h.getPromptId(), h.getHintType(), h.getContent(),
                        String.valueOf(h.getDisplayOrder())))
                .collect(Collectors.joining("\n"));
        assertThat(sha256(joined)).isEqualTo(HINT_SEED_SHA256);
    }

    @Test
    void 모든_힌트는_존재하는_프롬프트를_가리킨다() {
        List<String> promptIds = PromptSeedConfig.loadSeededPrompts(objectMapper).stream()
                .map(PromptEntity::getId)
                .toList();

        assertThat(PromptSeedConfig.loadSeededHints(objectMapper))
                .extracting(PromptHintEntity::getPromptId)
                .allMatch(promptIds::contains);
    }

    private static String sha256(String value) throws Exception {
        return HexFormat.of().formatHex(
                MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8))
        );
    }
}
