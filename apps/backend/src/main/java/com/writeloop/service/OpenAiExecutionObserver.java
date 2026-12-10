package com.writeloop.service;

public interface OpenAiExecutionObserver {
    record Event(LlmOperation operation, String model, String effort, Integer status, boolean success,
                 int attempts, long elapsedMs, FeedbackTokenUsage usage, String exceptionClass) {}

    void onExecution(Event event);
}
