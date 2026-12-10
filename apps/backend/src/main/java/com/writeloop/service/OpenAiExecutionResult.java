package com.writeloop.service;

record OpenAiExecutionResult(int statusCode, String body, FeedbackTokenUsage usage, FeedbackProviderRetryTrace retry) {}
