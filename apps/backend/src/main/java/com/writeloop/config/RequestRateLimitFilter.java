package com.writeloop.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.service.AuthService;
import com.writeloop.service.RequestRateLimiter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 30)
public class RequestRateLimitFilter extends OncePerRequestFilter {

    private final RequestRateLimiter requestRateLimiter;
    private final ObjectMapper objectMapper;
    private final boolean enabled;
    private final int guestCoachDaily;
    private final int userLlmDaily;
    private final int globalLlmDaily;
    private final List<RateLimitPolicy> policies;

    public RequestRateLimitFilter(
            RequestRateLimiter requestRateLimiter,
            ObjectMapper objectMapper,
            @Value("${app.security.rate-limit.enabled:true}") boolean enabled,
            @Value("${app.security.rate-limit.auth-window-seconds:300}") long authWindowSeconds,
            @Value("${app.security.rate-limit.auth-max-requests:10}") int authMaxRequests,
            @Value("${app.security.rate-limit.email-window-seconds:600}") long emailWindowSeconds,
            @Value("${app.security.rate-limit.email-max-requests:5}") int emailMaxRequests,
            @Value("${app.security.rate-limit.prompt-recommendation-window-seconds:60}") long promptRecommendationWindowSeconds,
            @Value("${app.security.rate-limit.prompt-recommendation-max-requests:60}") int promptRecommendationMaxRequests,
            @Value("${app.security.rate-limit.feedback-window-seconds:60}") long feedbackWindowSeconds,
            @Value("${app.security.rate-limit.feedback-max-requests:6}") int feedbackMaxRequests,
            @Value("${app.security.rate-limit.coach-help-window-seconds:60}") long coachHelpWindowSeconds,
            @Value("${app.security.rate-limit.coach-help-max-requests:20}") int coachHelpMaxRequests,
            @Value("${app.security.rate-limit.now-reflection-window-seconds:${app.security.rate-limit.coach-help-window-seconds:60}}") long nowReflectionWindowSeconds,
            @Value("${app.security.rate-limit.now-reflection-max-requests:8}") int nowReflectionMaxRequests,
            @Value("${app.security.rate-limit.now-coach-feedback-window-seconds:${app.security.rate-limit.coach-help-window-seconds:60}}") long nowCoachFeedbackWindowSeconds,
            @Value("${app.security.rate-limit.now-coach-feedback-max-requests:12}") int nowCoachFeedbackMaxRequests,
            @Value("${app.security.rate-limit.coach-usage-window-seconds:60}") long coachUsageWindowSeconds,
            @Value("${app.security.rate-limit.coach-usage-max-requests:60}") int coachUsageMaxRequests,
            @Value("${app.security.rate-limit.draft-save-window-seconds:60}") long draftSaveWindowSeconds,
            @Value("${app.security.rate-limit.draft-save-max-requests:120}") int draftSaveMaxRequests,
            @Value("${app.rate-limit.guest-coach-daily:30}") int guestCoachDaily,
            @Value("${app.rate-limit.user-llm-daily:120}") int userLlmDaily,
            @Value("${app.rate-limit.global-llm-daily:5000}") int globalLlmDaily
    ) {
        this.requestRateLimiter = requestRateLimiter;
        this.objectMapper = objectMapper;
        this.enabled = enabled;
        this.guestCoachDaily = guestCoachDaily;
        this.userLlmDaily = userLlmDaily;
        this.globalLlmDaily = globalLlmDaily;
        this.policies = List.of(
                new RateLimitPolicy(
                        "analytics-events",
                        "POST",
                        Set.of("/api/analytics/events"),
                        120,
                        Duration.ofMinutes(1),
                        KeyMode.USER_OR_IP,
                        false,
                        "이벤트 전송이 너무 잦아요. 잠시 후 다시 보내 주세요."
                ),
                new RateLimitPolicy(
                        "auth-login",
                        "POST",
                        Set.of("/api/auth/login", "/api/auth/token/login"),
                        authMaxRequests,
                        Duration.ofSeconds(Math.max(authWindowSeconds, 1)),
                        KeyMode.CLIENT_IP,
                        false,
                        "로그인 요청이 너무 많아요. 잠시 후 다시 시도해 주세요."
                ),
                new RateLimitPolicy(
                        "auth-email",
                        "POST",
                        Set.of(
                                "/api/auth/register",
                                "/api/auth/register/send-code",
                                "/api/auth/register/complete",
                                "/api/auth/verify-email",
                                "/api/auth/resend-verification",
                                "/api/auth/password-reset/check-email",
                                "/api/auth/password-reset/send-code",
                                "/api/auth/password-reset/verify-code",
                                "/api/auth/password-reset/complete"
                        ),
                        emailMaxRequests,
                        Duration.ofSeconds(Math.max(emailWindowSeconds, 1)),
                        KeyMode.CLIENT_IP,
                        false,
                        "인증 요청이 너무 많아요. 잠시 후 다시 시도해 주세요."
                ),
                new RateLimitPolicy(
                        "prompt-recommendation",
                        "GET",
                        Set.of("/api/prompts/daily", "/api/prompts/daily/featured",
                                "/api/prompts/today", "/api/prompts/today/featured"),
                        promptRecommendationMaxRequests,
                        Duration.ofSeconds(Math.max(promptRecommendationWindowSeconds, 1)),
                        KeyMode.USER_OR_IP,
                        false,
                        "추천 질문 요청이 너무 많아요. 잠시 후 다시 시도해 주세요."
                ),
                new RateLimitPolicy(
                        "feedback",
                        "POST",
                        Set.of("/api/feedback"),
                        feedbackMaxRequests,
                        Duration.ofSeconds(Math.max(feedbackWindowSeconds, 1)),
                        KeyMode.USER_OR_IP,
                        false,
                        "피드백 요청이 너무 빨라요. 잠시 후 다시 받아 주세요."
                ),
                new RateLimitPolicy(
                        "user-feedback",
                        "POST",
                        Set.of("/api/user-feedback"),
                        feedbackMaxRequests,
                        Duration.ofSeconds(Math.max(feedbackWindowSeconds, 1)),
                        KeyMode.USER_OR_IP,
                        false,
                        "의견 전송이 너무 잦아요. 잠시 후 다시 보내 주세요."
                ),
                new RateLimitPolicy(
                        "diary-feedback",
                        "POST",
                        Set.of(),
                        Set.of(new PathPattern("/api/diary/entries/", "/feedback")),
                        feedbackMaxRequests,
                        Duration.ofSeconds(Math.max(feedbackWindowSeconds, 1)),
                        KeyMode.USER_OR_IP,
                        false,
                        "일기 피드백 요청이 너무 빨라요. 잠시 후 다시 받아 주세요."
                ),
                new RateLimitPolicy(
                        "coach-help",
                        "POST",
                        Set.of("/api/coach/help"),
                        coachHelpMaxRequests,
                        Duration.ofSeconds(Math.max(coachHelpWindowSeconds, 1)),
                        KeyMode.USER_OR_IP,
                        false,
                        "AI 코치 요청이 너무 빨라요. 잠시 후 다시 시도해 주세요."
                ),
                new RateLimitPolicy(
                        "now-in-english-reflection",
                        "POST",
                        Set.of("/api/now-in-english/reflection"),
                        nowReflectionMaxRequests,
                        Duration.ofSeconds(Math.max(nowReflectionWindowSeconds, 1)),
                        KeyMode.USER_OR_IP,
                        false,
                        "영어 조각 회고 요청이 너무 빨라요. 잠시 후 다시 시도해 주세요."
                ),
                new RateLimitPolicy(
                        "now-in-english-coach-feedback",
                        "POST",
                        Set.of("/api/now-in-english/coach-feedback"),
                        nowCoachFeedbackMaxRequests,
                        Duration.ofSeconds(Math.max(nowCoachFeedbackWindowSeconds, 1)),
                        KeyMode.USER_OR_IP,
                        false,
                        "영어 조각 AI 코치 요청이 너무 빨라요. 잠시 후 다시 시도해 주세요."
                ),
                new RateLimitPolicy(
                        "coach-usage",
                        "POST",
                        Set.of("/api/coach/usage-check"),
                        coachUsageMaxRequests,
                        Duration.ofSeconds(Math.max(coachUsageWindowSeconds, 1)),
                        KeyMode.USER_OR_IP,
                        false,
                        "AI 코치 요청이 너무 빨라요. 잠시 후 다시 시도해 주세요."
                ),
                new RateLimitPolicy(
                        "now-in-english-entry-save",
                        "POST",
                        Set.of("/api/now-in-english/entries", "/api/now-in-english/entries/sync"),
                        draftSaveMaxRequests,
                        Duration.ofSeconds(Math.max(draftSaveWindowSeconds, 1)),
                        KeyMode.USER_OR_IP,
                        false,
                        "Now in English save requests are too frequent. Please try again soon."
                ),
                new RateLimitPolicy(
                        "draft-save",
                        "PUT",
                        Set.of(),
                        Set.of(new PathPattern("/api/drafts/", "")),
                        draftSaveMaxRequests,
                        Duration.ofSeconds(Math.max(draftSaveWindowSeconds, 1)),
                        KeyMode.USER_OR_IP,
                        false,
                        "임시저장 요청이 너무 빨라요. 잠시 후 다시 시도해 주세요."
                )
        );
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        if (!enabled || request == null || "OPTIONS".equalsIgnoreCase(request.getMethod())) {
            return true;
        }
        return findPolicy(request) == null;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        RateLimitPolicy policy = findPolicy(request);
        if (policy == null) {
            filterChain.doFilter(request, response);
            return;
        }

        String subjectKey = resolveSubjectKey(request, policy);
        RequestRateLimiter.RateLimitDecision decision = requestRateLimiter.tryConsume(
                policy.id(),
                subjectKey,
                policy.maxRequests(),
                policy.window()
        );

        applyRateLimitHeaders(response, decision);
        if (!decision.allowed()) {
            writeRateLimitResponse(response, policy.message(), decision);
            return;
        }

        var rejection = checkDailyLimit(policy.id(), subjectKey);
        if (rejection.isPresent()) {
            var blocked = rejection.get();
            applyRateLimitHeaders(response, blocked.decision());
            String message = blocked.global()
                    ? "오늘 서비스 전체 AI 사용 한도에 도달했어요. 내일 다시 이용해 주세요."
                    : "오늘의 AI 사용 한도에 도달했어요. 내일 다시 이용해 주세요.";
            writeRateLimitResponse(response, message, blocked.decision());
            return;
        }

        filterChain.doFilter(request, response);
    }

    private Optional<RequestRateLimiter.DailyRejection> checkDailyLimit(String policyId, String subjectKey) {
        boolean signedIn = subjectKey.startsWith("user:");
        return switch (policyId) {
            case "coach-help", "coach-usage" ->
                    requestRateLimiter.tryConsumeDailyLlm(subjectKey, signedIn ? userLlmDaily : guestCoachDaily, globalLlmDaily);
            case "feedback" ->
                    requestRateLimiter.tryConsumeDailyLlm(subjectKey, signedIn ? userLlmDaily : 0, globalLlmDaily);
            // 로그인 필수 경로에서 401로 거절할 요청은 전체 한도를 소진하지 않는다.
            case "diary-feedback", "now-in-english-reflection", "now-in-english-coach-feedback" -> signedIn
                    ? requestRateLimiter.tryConsumeDailyLlm(subjectKey, userLlmDaily, globalLlmDaily)
                    : Optional.empty();
            default -> Optional.empty();
        };
    }

    private RateLimitPolicy findPolicy(HttpServletRequest request) {
        String requestUri = request.getServletPath();
        if (requestUri == null || requestUri.isEmpty()) {
            requestUri = request.getRequestURI();
        }
        String method = request.getMethod();
        for (RateLimitPolicy policy : policies) {
            if (policy.matches(method, requestUri)) {
                return policy;
            }
        }
        return null;
    }

    private String resolveSubjectKey(HttpServletRequest request, RateLimitPolicy policy) {
        if (policy.keyMode() == KeyMode.CLIENT_IP) {
            return "ip:" + resolveClientIp(request);
        }

        Long currentUserId = extractCurrentUserId(request);
        if (currentUserId != null) {
            return "user:" + currentUserId;
        }

        if (policy.keyMode() == KeyMode.USER_OR_IP) {
            return "ip:" + resolveClientIp(request);
        }

        HttpSession session = request.getSession(false);
        if (session == null && policy.createSessionWhenMissing()) {
            session = request.getSession(true);
        }
        if (session != null) {
            return "session:" + session.getId();
        }

        return "ip:" + resolveClientIp(request);
    }

    private Long extractCurrentUserId(HttpServletRequest request) {
        if (request == null) {
            return null;
        }

        Object requestValue = request.getAttribute(AuthService.REQUEST_USER_ID_ATTRIBUTE);
        if (requestValue instanceof Long requestUserId) {
            return requestUserId;
        }
        if (requestValue instanceof Number requestUserNumber) {
            return requestUserNumber.longValue();
        }

        HttpSession session = request.getSession(false);
        if (session == null) {
            return null;
        }
        Object sessionValue = session.getAttribute(AuthService.SESSION_USER_ID);
        if (sessionValue instanceof Long sessionUserId) {
            return sessionUserId;
        }
        if (sessionValue instanceof Number sessionUserNumber) {
            return sessionUserNumber.longValue();
        }
        return null;
    }

    // nginx는 X-Real-IP를 실제 접속 IP($remote_addr)로 덮어쓴다. X-Forwarded-For의 앞쪽 값은 클라이언트가
    // 마음대로 넣을 수 있어서, 요청마다 값을 바꾸면 IP 기준 제한을 우회할 수 있다. 그래서 X-Real-IP를 먼저 쓰고,
    // 없을 때만 우리 프록시가 덧붙인 X-Forwarded-For의 마지막 값을 쓴다.
    private String resolveClientIp(HttpServletRequest request) {
        String remoteAddr = trimToNull(request == null ? null : request.getRemoteAddr());
        if (isTrustedProxyHop(remoteAddr)) {
            String realIp = trimToNull(request.getHeader("X-Real-IP"));
            if (realIp != null) {
                return realIp;
            }

            String forwardedFor = trimToNull(request.getHeader("X-Forwarded-For"));
            if (forwardedFor != null) {
                String[] hops = forwardedFor.split(",");
                String lastHop = hops[hops.length - 1].trim();
                if (!lastHop.isEmpty()) {
                    return lastHop;
                }
            }
        }
        return remoteAddr == null ? "unknown" : remoteAddr;
    }

    private boolean isTrustedProxyHop(String remoteAddr) {
        if (remoteAddr == null || remoteAddr.isBlank()) {
            return false;
        }
        return remoteAddr.equals("127.0.0.1")
                || remoteAddr.equals("0:0:0:0:0:0:0:1")
                || remoteAddr.equals("::1")
                || remoteAddr.startsWith("10.")
                || remoteAddr.startsWith("192.168.")
                || remoteAddr.startsWith("172.16.")
                || remoteAddr.startsWith("172.17.")
                || remoteAddr.startsWith("172.18.")
                || remoteAddr.startsWith("172.19.")
                || remoteAddr.startsWith("172.20.")
                || remoteAddr.startsWith("172.21.")
                || remoteAddr.startsWith("172.22.")
                || remoteAddr.startsWith("172.23.")
                || remoteAddr.startsWith("172.24.")
                || remoteAddr.startsWith("172.25.")
                || remoteAddr.startsWith("172.26.")
                || remoteAddr.startsWith("172.27.")
                || remoteAddr.startsWith("172.28.")
                || remoteAddr.startsWith("172.29.")
                || remoteAddr.startsWith("172.30.")
                || remoteAddr.startsWith("172.31.");
    }

    private void applyRateLimitHeaders(
            HttpServletResponse response,
            RequestRateLimiter.RateLimitDecision decision
    ) {
        response.setHeader("X-RateLimit-Limit", Integer.toString(decision.limit()));
        response.setHeader("X-RateLimit-Remaining", Integer.toString(decision.remaining()));
        response.setHeader("X-RateLimit-Reset", Long.toString(decision.resetAt().getEpochSecond()));
        if (!decision.allowed()) {
            response.setHeader("Retry-After", Long.toString(decision.retryAfterSeconds()));
        }
    }

    private void writeRateLimitResponse(
            HttpServletResponse response,
            String message,
            RequestRateLimiter.RateLimitDecision decision
    ) throws IOException {
        response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        objectMapper.writeValue(response.getWriter(), Map.of(
                "code", "RATE_LIMIT_EXCEEDED",
                "message", message,
                "retryAfterSeconds", Long.toString(decision.retryAfterSeconds())
        ));
    }

    private String trimToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private enum KeyMode {
        CLIENT_IP,
        USER_OR_IP,
        USER_OR_SESSION_OR_IP
    }

    private record RateLimitPolicy(
            String id,
            String method,
            Set<String> exactPaths,
            Set<PathPattern> pathPatterns,
            int maxRequests,
            Duration window,
            KeyMode keyMode,
            boolean createSessionWhenMissing,
            String message
    ) {
        private RateLimitPolicy(
                String id,
                String method,
                Set<String> exactPaths,
                int maxRequests,
                Duration window,
                KeyMode keyMode,
                boolean createSessionWhenMissing,
                String message
        ) {
            this(
                    id,
                    method,
                    exactPaths,
                    Set.of(),
                    maxRequests,
                    window,
                    keyMode,
                    createSessionWhenMissing,
                    message
            );
        }

        private boolean matches(String requestMethod, String requestUri) {
            if (!method.equalsIgnoreCase(requestMethod)) {
                return false;
            }
            if (exactPaths.contains(requestUri)) {
                return true;
            }
            return pathPatterns.stream().anyMatch((pattern) -> pattern.matches(requestUri));
        }
    }

    private record PathPattern(String prefix, String suffix) {
        private boolean matches(String requestUri) {
            return requestUri != null
                    && requestUri.startsWith(prefix)
                    && requestUri.endsWith(suffix)
                    && requestUri.length() > prefix.length() + suffix.length();
        }
    }
}
