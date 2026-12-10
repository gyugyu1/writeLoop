package com.writeloop.service;

import java.util.Map;

record OpenAiRequestSpec(LlmOperation operation, String model, String developer, String user,
                         Map<String, Object> schema, String effort, int timeoutSeconds,
                         PromptCachePolicy cache, RetryPolicy retry) {
    OpenAiRequestSpec(LlmOperation operation, String model, String developer, String user,
                      Map<String, Object> schema, String effort, int timeoutSeconds) {
        this(operation, model, developer, user, schema, effort, timeoutSeconds, PromptCachePolicy.DEFAULT, RetryPolicy.standardOnce);
    }
}
