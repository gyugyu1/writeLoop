package com.writeloop.service;

import java.io.IOException;

final class OpenAiTransportException extends IOException {
    OpenAiTransportException(IOException cause) { super("OpenAI transport failed", cause); }
}
