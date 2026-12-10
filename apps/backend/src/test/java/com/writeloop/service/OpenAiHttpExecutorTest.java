package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.io.IOException;
import java.net.http.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicLong;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class OpenAiHttpExecutorTest {
    final AtomicLong nanos = new AtomicLong();
    final List<Long> sleeps = new ArrayList<>();
    final List<OpenAiExecutionObserver.Event> events = new ArrayList<>();
    final Clock clock = Clock.fixed(Instant.parse("2026-12-10T00:00:00Z"), ZoneOffset.UTC);
    final OpenAiHttpExecutor executor = new OpenAiHttpExecutor(OpenAiResilienceProperties.defaults(),
            new DirectModelRouter(), List.of(events::add), clock, nanos::get, new Random(17), sleeps::add);
    final HttpClient http = mock(HttpClient.class);
    final ObjectMapper mapper = new ObjectMapper();

    @ParameterizedTest
    @ValueSource(ints = {429, 500, 502, 503, 504})
    void transientStatusRetriesOnceWithFullJitter(int status) throws Exception {
        responses(response(status, null), response(200, null));
        var result = execute(LlmOperation.COACH_HELP);
        assertThat(result.retry().initialFailureStatusCode()).isEqualTo(status);
        assertThat(sleeps).singleElement().satisfies(ms -> assertThat(ms).isBetween(0L, 499L));
        assertThat(events).singleElement().satisfies(event -> assertThat(event.attempts()).isEqualTo(2));
    }

    @ParameterizedTest
    @ValueSource(strings = {"3", "Thu, 10 Dec 2026 00:00:03 GMT"})
    void honorsRetryAfterWithoutSleepingInRealTime(String header) throws Exception {
        responses(response(429, header), response(200, null));
        execute(LlmOperation.DIARY_FEEDBACK);
        assertThat(sleeps).containsExactly(3000L);
    }

    @ParameterizedTest
    @ValueSource(strings = {"11", "Thu, 10 Dec 2026 00:00:11 GMT", "999999999999999999999999999"})
    void skipsRetryWhenProviderRequiresMoreThanTenSeconds(String header) throws Exception {
        responses(response(429, header), response(200, null));
        assertThatThrownBy(() -> execute(LlmOperation.FEEDBACK)).isInstanceOf(OpenAiHttpException.class);
        assertThat(sleeps).isEmpty();
        assertThat(events.getFirst().attempts()).isOne();
    }

    @Test
    void allowsTenSecondsWhenTheBudgetCoversTheEntireDelay() throws Exception {
        responses(response(429, "10"), response(200, null));
        assertThat(execute(LlmOperation.FEEDBACK).statusCode()).isEqualTo(200);
        assertThat(sleeps).containsExactly(10_000L);
    }

    @ParameterizedTest
    @ValueSource(strings = {"10", "Thu, 10 Dec 2026 00:00:10 GMT"})
    void remainingBudgetCutsRetryBeforeSleep(String header) throws Exception {
        responses(response(429, header), response(200, null));
        LlmRequestDeadline.within(Duration.ofSeconds(9), () -> {
            assertThatThrownBy(() -> execute(LlmOperation.FEEDBACK)).isInstanceOf(LlmRequestDeadline.ExceededException.class);
            return null;
        });
        assertThat(events.getFirst().attempts()).isEqualTo(1);
        assertThat(sleeps).isEmpty();
    }

    @Test
    void badRequestsAndMalformedOutputsLeaveTheCircuitAvailable() throws Exception {
        responses(response(400, null), response(400, null));
        for (int i = 0; i < 8; i++) {
            assertThatThrownBy(() -> execute(LlmOperation.COACH_HELP)).isInstanceOf(OpenAiHttpException.class);
        }
        responses(response(200, null), response(200, null));
        for (int i = 0; i < 8; i++) {
            assertThatThrownBy(() -> executor.execute(http, mapper, "http://localhost", "test-key",
                    spec(LlmOperation.DIARY_FEEDBACK), r -> { throw new IOException("bad output"); })).hasMessage("bad output");
        }
        assertThat(sleeps).isEmpty();
        assertThat(executor.available(LlmOperation.FEEDBACK, "model")).isTrue();
    }

    @Test
    void quickTimeoutsAreExcludedButOrdinaryIoFailuresOpenSharedModelAndProbeNeverRetries() throws Exception {
        when(http.send(any(), org.mockito.ArgumentMatchers.<HttpResponse.BodyHandler<String>>any()))
                .thenThrow(new HttpTimeoutException("timeout"));
        for (int i = 0; i < 8; i++) {
            var op = i % 2 == 0 ? LlmOperation.NPC_NEIGHBOR_GIFT : LlmOperation.NPC_MISSION_OPENING;
            assertThatThrownBy(() -> execute(op)).isInstanceOf(HttpTimeoutException.class);
        }
        assertThat(sleeps).isEmpty();
        for (int i = 0; i < 3; i++) assertThatThrownBy(() -> execute(LlmOperation.COACH_HELP))
                .isInstanceOfAny(HttpTimeoutException.class, OpenAiCircuitOpenException.class);
        assertThat(executor.available(LlmOperation.FEEDBACK, "model")).isFalse();
        assertThat(executor.available(LlmOperation.COACH_HELP, "other")).isTrue();
        nanos.addAndGet(20_000_000_000L);
        assertThatThrownBy(() -> execute(LlmOperation.DIARY_FEEDBACK)).isInstanceOf(HttpTimeoutException.class);
        assertThat(events.getLast().attempts()).isOne();
        assertThat(executor.available(LlmOperation.DIARY_FEEDBACK, "model")).isFalse();
    }

    @Test
    void packReservationRunsExactlyOnceForRetriesAndNeverWhenAdmissionLosesARace() throws Exception {
        var reservations = new AtomicLong();
        assertThat(executor.available(LlmOperation.LAROOP_DAILY_PACK, "model")).isTrue();
        responses(response(500, null), response(200, null));
        executor.executeAfterAdmission(http, mapper, "http://localhost", "test-key", spec(LlmOperation.LAROOP_DAILY_PACK),
                reservations::incrementAndGet, result -> result);
        assertThat(reservations.get()).isOne();
        responses(response(503, null), response(503, null));
        for (int i = 0; i < 3; i++) assertThatThrownBy(() -> execute(LlmOperation.COACH_HELP))
                .isInstanceOfAny(OpenAiHttpException.class, OpenAiCircuitOpenException.class);
        assertThatThrownBy(() -> executor.executeAfterAdmission(http, mapper, "http://localhost", "test-key",
                spec(LlmOperation.LAROOP_DAILY_PACK), reservations::incrementAndGet, result -> result))
                .isInstanceOf(OpenAiCircuitOpenException.class);
        assertThat(reservations.get()).isOne();
    }

    @Test
    void transportRetryRecoversAndObserverFailureIsIsolated() throws Exception {
        var ok = response(200, null);
        when(http.send(any(), org.mockito.ArgumentMatchers.<HttpResponse.BodyHandler<String>>any()))
                .thenThrow(new IOException("connection reset")).thenReturn(ok);
        var result = executor.execute(http, mapper, "http://localhost", "test-key", spec(LlmOperation.FEEDBACK),
                r -> r, event -> { throw new IllegalStateException("metrics unavailable"); });
        assertThat(result.statusCode()).isEqualTo(200);
        assertThat(events.getFirst().attempts()).isEqualTo(2);
    }

    private OpenAiRequestSpec spec(LlmOperation op) {
        return new OpenAiRequestSpec(op, "model", "rules", "input", Map.of("type", "object"), "low", 20);
    }
    private OpenAiExecutionResult execute(LlmOperation op) throws Exception {
        return executor.execute(http, mapper, "http://localhost", "test-key", spec(op));
    }
    private void responses(HttpResponse<String> first, HttpResponse<String> second) throws Exception {
        when(http.send(any(), org.mockito.ArgumentMatchers.<HttpResponse.BodyHandler<String>>any())).thenReturn(first, second);
    }
    private HttpResponse<String> response(int status, String retryAfter) {
        HttpResponse<String> response = mock(HttpResponse.class);
        when(response.statusCode()).thenReturn(status);
        when(response.body()).thenReturn("{}");
        when(response.headers()).thenReturn(HttpHeaders.of(retryAfter == null ? Map.of() : Map.of("Retry-After", List.of(retryAfter)), (k,v) -> true));
        return response;
    }
}
