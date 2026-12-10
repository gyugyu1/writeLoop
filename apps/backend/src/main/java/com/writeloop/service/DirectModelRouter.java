package com.writeloop.service;

import org.springframework.stereotype.Component;

@Component
final class DirectModelRouter implements OpenAiModelRouter {
    public String route(LlmOperation operation, String configuredModel) {
        return configuredModel;
    }
}
