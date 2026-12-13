package com.writeloop.config;

import com.writeloop.exception.ApiException;
import io.sentry.Hint;
import io.sentry.SentryEvent;
import io.sentry.SentryLevel;
import io.sentry.protocol.Message;
import io.sentry.protocol.Request;
import io.sentry.protocol.User;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import static org.assertj.core.api.Assertions.assertThat;

class SentryConfigTest {

    private final SentryConfig config = new SentryConfig();

    @Test
    void circuitWarningOmitsAutomaticallyAttachedRequestAndUserContext() {
        var event = new SentryEvent();
        var message = new Message();
        message.setFormatted("OpenAI circuit CLOSED -> OPEN reason=failure_rate calls=10");
        event.setMessage(message);
        event.setLevel(SentryLevel.WARNING);
        event.setRequest(new Request());
        event.setUser(new User());
        event.setExtra("input", "test");
        event.addBreadcrumb("earlier log");

        var warning = config.dropClientErrors().execute(event, new Hint());
        assertThat(warning.getLevel()).isEqualTo(SentryLevel.WARNING);
        assertThat(warning.getMessage().getFormatted()).isEqualTo(message.getFormatted());
        assertThat(warning.getRequest()).isNull();
        assertThat(warning.getUser()).isNull();
        assertThat(warning.getExtras()).isNullOrEmpty();
        assertThat(warning.getBreadcrumbs()).isNullOrEmpty();
    }

    @Test
    void dropsClientErrors() {
        assertThat(send(new ApiException(HttpStatus.BAD_REQUEST, "INVALID", "잘못된 요청"))).isNull();
        assertThat(send(new ApiException(HttpStatus.CONFLICT, "DUPLICATE", "중복"))).isNull();
        assertThat(send(new ResponseStatusException(HttpStatus.UNAUTHORIZED))).isNull();
    }

    @Test
    void keepsServerErrorsAndUnexpectedExceptions() {
        assertThat(send(new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "FEEDBACK_UNAVAILABLE", "잠시 뒤에"))).isNotNull();
        assertThat(send(new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR))).isNotNull();
        assertThat(send(new IllegalStateException("broken"))).isNotNull();
        assertThat(config.dropClientErrors().execute(new SentryEvent(), new Hint())).isNotNull();
    }

    private SentryEvent send(Throwable throwable) {
        return config.dropClientErrors().execute(new SentryEvent(throwable), new Hint());
    }
}
