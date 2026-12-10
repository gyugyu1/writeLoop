package com.writeloop.service;

import java.io.IOException;

final class OpenAiHttpException extends IOException {
    final OpenAiExecutionResult result;
    OpenAiHttpException(OpenAiExecutionResult result) {
        super("OpenAI returned HTTP " + result.statusCode());
        this.result = result;
    }
}
