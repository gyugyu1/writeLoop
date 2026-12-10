package com.writeloop.service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

final class OpenAiPromptCacheKey {
    // Bound the cache even when the catalog or a question-specific schema changes.
    private static final Map<Prefix, String> DIGESTS = new LinkedHashMap<>(64, .75f, true);
    private record Prefix(String developer, String schema) {}

    static String build(LlmOperation op, PromptCachePolicy policy, String model, String developer, String schema) {
        if (!policy.enabled()) return null;
        String variant = policy.variant();
        if (!variant.matches("[a-z0-9_-]{1,12}")) throw new IllegalArgumentException("Invalid cache variant");
        String prefix = "wl:v1:" + op.name().toLowerCase(Locale.ROOT) + ":" + variant + ":";
        String modelShort = model.replaceAll("[^A-Za-z0-9_-]", "-");
        String stem = prefix + modelShort.substring(0, Math.min(modelShort.length(), 64 - prefix.length() - 9)) + ":";
        if (policy.explicitKey() != null) {
            // Precomputed keys may only supply the digest, never another identity or a user-supplied label.
            String key = policy.explicitKey();
            if (!key.startsWith(stem) || !key.substring(stem.length()).matches("[0-9a-f]{8}"))
                throw new IllegalArgumentException("Invalid cache key");
            return key;
        }
        return stem + digest(new Prefix(developer, schema));
    }

    private static synchronized String digest(Prefix prefix) {
        String cached = DIGESTS.get(prefix);
        if (cached != null) return cached;
        try {
            MessageDigest sha = MessageDigest.getInstance("SHA-256");
            sha.update(prefix.developer.getBytes(StandardCharsets.UTF_8));
            sha.update((byte) 0);
            String value = HexFormat.of().formatHex(sha.digest(prefix.schema.getBytes(StandardCharsets.UTF_8)), 0, 4);
            if (DIGESTS.size() >= 256) DIGESTS.remove(DIGESTS.keySet().iterator().next());
            DIGESTS.put(prefix, value);
            return value;
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}
