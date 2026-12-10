package com.writeloop.service;

import org.junit.jupiter.api.Test;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import static org.assertj.core.api.Assertions.*;

class OpenAiPromptCacheKeyTest {
    @Test
    void keysUseOnlyOperationVariantModelAndDigestOfTheWirePrefix() throws Exception {
        String prefix = "rules\0{}";
        String digest = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                .digest(prefix.getBytes(StandardCharsets.UTF_8)), 0, 4);
        for (var op : LlmOperation.values()) {
            String key = OpenAiPromptCacheKey.build(op, PromptCachePolicy.DEFAULT, "gpt-6.1-terra".repeat(9), "rules", "{}");
            assertThat(key).hasSizeLessThanOrEqualTo(64).matches("[A-Za-z0-9:_-]+").endsWith(":" + digest);
            assertThat(OpenAiPromptCacheKey.build(op, PromptCachePolicy.DEFAULT, "model", "rules", "{ }")).doesNotEndWith(digest);
        }
    }
}
