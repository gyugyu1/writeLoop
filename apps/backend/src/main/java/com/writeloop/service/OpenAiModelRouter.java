package com.writeloop.service;

public interface OpenAiModelRouter {
    String route(LlmOperation operation, String configuredModel);
}
