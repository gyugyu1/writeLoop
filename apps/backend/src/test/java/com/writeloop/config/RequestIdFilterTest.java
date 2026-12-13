package com.writeloop.config;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;
import org.slf4j.MDC;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.io.IOException;
import java.util.UUID;

import static org.assertj.core.api.Assertions.*;

class RequestIdFilterTest {
    private final RequestIdFilter filter = new RequestIdFilter();
    private final MockHttpServletRequest request = new MockHttpServletRequest();
    private final MockHttpServletResponse response = new MockHttpServletResponse();

    @Test
    void preservesValidIdAndClearsMdcEvenOnException() {
        String id = "A.b_-9" + "x".repeat(58);
        request.addHeader("X-Request-Id", id);
        assertThatThrownBy(() -> filter.doFilter(request, response, (req, res) -> {
            assertThat(MDC.get("requestId")).isEqualTo(id);
            assertThat(response.getHeader("X-Request-Id")).isEqualTo(id);
            throw new IOException();
        })).isInstanceOf(IOException.class);
        assertThat(MDC.get("requestId")).isNull();
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"a b", "abc\r\n", "abc/", "한글", "12345678901234567890123456789012345678901234567890123456789012345"})
    void replacesMissingOrUnsafeHeaderWithUuid(String supplied) throws Exception {
        if (supplied != null) request.addHeader("X-Request-Id", supplied);
        filter.doFilter(request, response, (req, res) -> {
            String id = response.getHeader("X-Request-Id");
            assertThat(UUID.fromString(id).toString()).isEqualTo(id);
            assertThat(MDC.get("requestId")).isEqualTo(id);
        });
        assertThat(MDC.get("requestId")).isNull();
    }
}
