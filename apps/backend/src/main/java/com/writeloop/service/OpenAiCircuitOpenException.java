package com.writeloop.service;

final class OpenAiCircuitOpenException extends IllegalStateException {
    OpenAiCircuitOpenException() { super("OpenAI circuit open"); }
}
