package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Bean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.ProtocolException;
import java.net.http.HttpClient;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.time.Clock;
import java.time.Duration;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Random;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.LongSupplier;
import javax.net.ssl.SSLHandshakeException;

@Component
@EnableConfigurationProperties(OpenAiResilienceProperties.class)
final class OpenAiHttpExecutor {
    private static final String TIMEOUT_BODY = "{\"error\":{\"type\":\"client_timeout\"}}";
    private static final Duration MAX_RETRY_AFTER = Duration.ofSeconds(10);

    static final class AttemptTimeout extends HttpTimeoutException {
        final OpenAiExecutionResult result;
        AttemptTimeout(HttpTimeoutException cause, OpenAiExecutionResult result) {
            super(cause.getMessage());
            initCause(cause);
            this.result = result;
        }
    }

    interface Sleeper { void sleep(long millis) throws InterruptedException; }
    interface Decoder<T> { T decode(OpenAiExecutionResult result) throws IOException; }
    private final OpenAiResilienceProperties config;
    private final OpenAiModelRouter router;
    private final List<OpenAiExecutionObserver> observers;
    private final Clock clock;
    private final LongSupplier nanos;
    private final Random random;
    private final Sleeper sleeper;
    // Only OpenAI circuits live in this map, indexed by the routed model.
    private final ConcurrentHashMap<String, OpenAiCircuitBreaker> circuits = new ConcurrentHashMap<>();

    @Bean
    static LongSupplier openAiNanoClock() {
        return System::nanoTime;
    }

    @Autowired
    OpenAiHttpExecutor(OpenAiResilienceProperties config, OpenAiModelRouter router, List<OpenAiExecutionObserver> observers,
                       @Qualifier("openAiNanoClock") LongSupplier nanos) {
        this(config, router, observers, Clock.systemUTC(), nanos, new Random(), Thread::sleep);
    }

    OpenAiHttpExecutor(OpenAiResilienceProperties config, OpenAiModelRouter router, List<OpenAiExecutionObserver> observers,
                       Clock clock, LongSupplier nanos, Random random, Sleeper sleeper) {
        this.config = config;
        this.router = router;
        this.observers = List.copyOf(observers);
        this.clock = clock;
        this.nanos = nanos;
        this.random = random;
        this.sleeper = sleeper;
    }

    static OpenAiHttpExecutor standalone() {
        return new OpenAiHttpExecutor(OpenAiResilienceProperties.defaults(), new DirectModelRouter(), List.of(), System::nanoTime);
    }

    boolean available(LlmOperation operation, String model) {
        return circuit(router.route(operation, model)).available();
    }

    private OpenAiCircuitBreaker circuit(String model) {
        return circuits.computeIfAbsent("openai:" + model, ignored -> new OpenAiCircuitBreaker(config, nanos));
    }

    OpenAiExecutionResult execute(HttpClient http, ObjectMapper mapper, String url, String key, OpenAiRequestSpec spec)
            throws IOException, InterruptedException {
        return execute(http, mapper, url, key, spec, result -> result);
    }

    <T> T execute(HttpClient http, ObjectMapper mapper, String url, String key, OpenAiRequestSpec spec, Decoder<T> decoder)
            throws IOException, InterruptedException {
        return execute(http, mapper, url, key, spec, decoder, null);
    }

    <T> T execute(HttpClient http, ObjectMapper mapper, String url, String key, OpenAiRequestSpec spec,
                  Decoder<T> decoder, OpenAiExecutionObserver timing) throws IOException, InterruptedException {
        return execute(http, mapper, url, key, spec, decoder, timing, null);
    }

    <T> T executeAfterAdmission(HttpClient http, ObjectMapper mapper, String url, String key, OpenAiRequestSpec spec,
                                Runnable onFirstAdmission, Decoder<T> decoder) throws IOException, InterruptedException {
        return execute(http, mapper, url, key, spec, decoder, null, onFirstAdmission);
    }

    private <T> T execute(HttpClient http, ObjectMapper mapper, String url, String key, OpenAiRequestSpec spec,
                          Decoder<T> decoder, OpenAiExecutionObserver timing, Runnable onFirstAdmission)
            throws IOException, InterruptedException {
        long start = nanos.getAsLong();
        String model = router.route(spec.operation(), spec.model());
        OpenAiCircuitBreaker breaker = circuit(model);
        FeedbackTokenUsage usage = FeedbackTokenUsage.empty();
        FeedbackProviderRetryTrace retry = FeedbackProviderRetryTrace.notAttempted();
        int attempts = 0;
        Integer status = null;
        boolean success = false;
        String exceptionClass = null;
        try {
            String body = OpenAiStructuredOutputSupport.buildResponsesRequestBody(mapper, model, spec);
            while (true) {
                var request = OpenAiStructuredOutputSupport.buildResponsesRequest(url, key, body, spec.timeoutSeconds());
                int ticket = breaker.acquire();
                var outcome = OpenAiCircuitBreaker.Outcome.IGNORED;
                String retryAfter = null;
                String failureBody;
                status = null;
                boolean canRetry = ticket > 0 && attempts < spec.retry().retries;
                try {
                    // Reserve a single-use feature only after admission, including a half-open probe slot.
                    if (attempts == 0 && onFirstAdmission != null) onFirstAdmission.run();
                    attempts++;
                    HttpResponse<String> response = null;
                    try {
                        response = http.send(request, HttpResponse.BodyHandlers.ofString());
                    } catch (IOException transport) {
                        boolean timeout = transport instanceof HttpTimeoutException;
                        if (timeout && LlmRequestDeadline.remaining().isZero()) {
                            throw new LlmRequestDeadline.ExceededException(Duration.ZERO);
                        }
                        if (transport instanceof SSLHandshakeException || transport instanceof ProtocolException)
                            throw new OpenAiTransportException(transport);
                        if (timeout && !spec.operation().countTimeoutAsCircuitFailure()) throw transport;
                        outcome = OpenAiCircuitBreaker.Outcome.FAILURE;
                        if (timeout) status = 504;
                        if (!canRetry) {
                            if (timeout) throw new AttemptTimeout((HttpTimeoutException) transport,
                                    new OpenAiExecutionResult(status, TIMEOUT_BODY, usage, retry));
                            throw new OpenAiTransportException(transport);
                        }
                    }
                    if (response != null) {
                        status = response.statusCode();
                        usage = usage.plus(FeedbackTokenUsage.fromOpenAiResponse(mapper, response.body()));
                        boolean ok = status / 100 == 2;
                        if (retry.attempted()) retry = FeedbackProviderRetryTrace.attempted(
                                retry.initialFailureStatusCode(), retry.initialFailureBodyJson(), ok);
                        var result = new OpenAiExecutionResult(status, response.body(), usage, retry);
                        if (ok) {
                            T decoded = decoder.decode(result);
                            success = true;
                            outcome = OpenAiCircuitBreaker.Outcome.SUCCESS;
                            return decoded;
                        }
                        if (transientStatus(status)) outcome = OpenAiCircuitBreaker.Outcome.FAILURE;
                        if (!canRetry || !transientStatus(status)) throw new OpenAiHttpException(result);
                        failureBody = response.body();
                        retryAfter = response.headers().firstValue("Retry-After").orElse(null);
                    } else {
                        failureBody = status == null ? null : TIMEOUT_BODY;
                    }
                } finally {
                    breaker.finish(ticket, outcome);
                }
                Duration requestedDelay = parseRetryAfter(retryAfter);
                if (requestedDelay != null && requestedDelay.compareTo(MAX_RETRY_AFTER) > 0) {
                    throw new OpenAiHttpException(new OpenAiExecutionResult(status, failureBody, usage, retry));
                }
                long delay = requestedDelay == null ? jitterMillis(attempts)
                        : Math.ceilDiv(requestedDelay.toNanos(), 1_000_000L);
                Duration remaining = LlmRequestDeadline.remaining();
                if (remaining.compareTo(LlmRequestDeadline.MINIMUM_ATTEMPT.plusMillis(delay)) < 0)
                    throw new LlmRequestDeadline.ExceededException(remaining);
                if (!breaker.available()) throw new OpenAiCircuitOpenException();
                retry = FeedbackProviderRetryTrace.attempted(status, failureBody, false);
                if (delay > 0) sleeper.sleep(delay);
            }
        } catch (IOException | InterruptedException | RuntimeException e) {
            exceptionClass = e.getClass().getSimpleName();
            if (e instanceof InterruptedException) Thread.currentThread().interrupt();
            throw e;
        } finally {
            var event = new OpenAiExecutionObserver.Event(spec.operation(), model, spec.effort(), status,
                    success, attempts, (nanos.getAsLong() - start) / 1_000_000, usage, exceptionClass);
            for (var observer : observers) notify(observer, event);
            if (timing != null) notify(timing, event);
        }
    }

    private static void notify(OpenAiExecutionObserver observer, OpenAiExecutionObserver.Event event) {
        try {
            observer.onExecution(event);
        } catch (RuntimeException e) {
            LoggerFactory.getLogger(OpenAiHttpExecutor.class).warn("OpenAI observer failed operation={}", event.operation(), e);
        }
    }

    private static boolean transientStatus(int code) {
        return code == 429 || code == 500 || code == 502 || code == 503 || code == 504;
    }

    private Duration parseRetryAfter(String header) {
        if (header == null) return null;
        String value = header.trim();
        if (value.matches("[0-9]+")) {
            try {
                return Duration.ofSeconds(Long.parseLong(value));
            } catch (NumberFormatException overflow) {
                return Duration.ofSeconds(Long.MAX_VALUE);
            }
        }
        try {
            var date = ZonedDateTime.parse(value, DateTimeFormatter.RFC_1123_DATE_TIME).toInstant();
            var delay = Duration.between(clock.instant(), date);
            return delay.isNegative() ? Duration.ZERO : delay;
        } catch (DateTimeParseException invalid) {
            return null;
        }
    }

    private long jitterMillis(int attempt) {
        long cap = Math.min(config.maxDelayMs(), (long) config.baseDelayMs() << (attempt - 1));
        return random.nextLong(cap);
    }
}
