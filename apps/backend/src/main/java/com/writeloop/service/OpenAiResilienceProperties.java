package com.writeloop.service;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

@ConfigurationProperties("openai.resilience")
record OpenAiResilienceProperties(@DefaultValue("500") int baseDelayMs, @DefaultValue("2000") int maxDelayMs,
                                  @DefaultValue("60") int windowSeconds, @DefaultValue("10") int minimumCalls,
                                  @DefaultValue("50") int failurePercent, @DefaultValue("5") int consecutiveFailures,
                                  @DefaultValue("20") int openSeconds, @DefaultValue("2") int halfOpenProbes) {
    OpenAiResilienceProperties {
        if (baseDelayMs < 1 || maxDelayMs < baseDelayMs || windowSeconds < 1 || windowSeconds > 60
                || minimumCalls < 1 || failurePercent < 1 || failurePercent > 100 || consecutiveFailures < 1
                || openSeconds < 1 || halfOpenProbes < 1) throw new IllegalArgumentException("Invalid OpenAI resilience settings");
    }

    static OpenAiResilienceProperties defaults() {
        return new OpenAiResilienceProperties(500, 2000, 60, 10, 50, 5, 20, 2);
    }
}
