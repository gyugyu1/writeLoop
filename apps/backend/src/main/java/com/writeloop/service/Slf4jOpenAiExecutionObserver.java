package com.writeloop.service;

import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

@Component
final class Slf4jOpenAiExecutionObserver implements OpenAiExecutionObserver {
    public void onExecution(Event event) {
        LoggerFactory.getLogger(getClass()).info(
                "openai operation={} model={} status={} success={} attempts={} elapsedMs={} inputTokens={} cachedInputTokens={} outputTokens={} reasoningTokens={} exception={}",
                event.operation(), event.model(), event.status(), event.success(), event.attempts(), event.elapsedMs(),
                event.usage().inputTokens(), event.usage().cachedInputTokens(), event.usage().outputTokens(),
                event.usage().reasoningTokens(), event.exceptionClass());
    }
}
