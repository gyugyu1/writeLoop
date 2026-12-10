package com.writeloop.service;

import org.junit.jupiter.api.Test;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import static org.assertj.core.api.Assertions.*;

class OpenAiPromptCacheKeyTest {
    @Test
    void policyOmitsDisabledFieldsAndOnlyAcceptsScopedPrecomputedKeys() throws Exception {
        var mapper = new com.fasterxml.jackson.databind.ObjectMapper();
        var op = LlmOperation.FEEDBACK;
        var schema = java.util.Map.<String, Object>of("type", "object");
        var disabled = new PromptCachePolicy(false, "default", null, "24h");
        var off = new OpenAiRequestSpec(op, "model", "rules", "private", schema, "", 10, disabled, RetryPolicy.none);
        var body = mapper.readTree(OpenAiStructuredOutputSupport.buildResponsesRequestBody(mapper, "model", off));
        assertThat(body.has("prompt_cache_key")).isFalse();
        assertThat(body.has("prompt_cache_retention")).isFalse();
        String key = OpenAiPromptCacheKey.build(op, PromptCachePolicy.DEFAULT, "model", "rules", mapper.writeValueAsString(schema));
        var retained = new PromptCachePolicy(true, "default", key, "24h");
        var on = new OpenAiRequestSpec(op, "model", "rules", "another-user", schema, "", 10, retained, RetryPolicy.none);
        body = mapper.readTree(OpenAiStructuredOutputSupport.buildResponsesRequestBody(mapper, "model", on));
        assertThat(body.path("prompt_cache_key").asText()).isEqualTo(key);
        assertThat(body.path("prompt_cache_retention").asText()).isEqualTo("24h");
        assertThatThrownBy(() -> OpenAiPromptCacheKey.build(op,
                new PromptCachePolicy(true, "default", "user-123", null), "model", "rules", "{}"))
                .isInstanceOf(IllegalArgumentException.class);
    }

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
