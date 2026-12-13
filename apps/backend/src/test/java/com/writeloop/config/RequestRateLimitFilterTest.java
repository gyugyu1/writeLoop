package com.writeloop.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.service.AuthService;
import com.writeloop.service.RequestRateLimiter;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockHttpSession;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class RequestRateLimitFilterTest {

    @Test
    void analyticsEventsAllow120PerMinuteAndSeparateSignedInUsersFromGuests() throws Exception {
        MutableClock clock = new MutableClock(Instant.parse("2026-04-15T00:00:00Z"));
        var filter = dailyFilter(clock, 1, 1, 1);
        String path = "/api/analytics/events";
        for (int i = 0; i < 120; i++) {
            assertThat(filterOnce(filter, new MockHttpServletRequest("POST", path)).getStatus()).isEqualTo(200);
        }
        var blocked = filterOnce(filter, new MockHttpServletRequest("POST", path));
        assertThat(blocked.getStatus()).isEqualTo(429);
        assertThat(blocked.getHeader("Retry-After")).isEqualTo("60");
        var signedIn = new MockHttpServletRequest("POST", path);
        signedIn.setAttribute(AuthService.REQUEST_USER_ID_ATTRIBUTE, 11L);
        assertThat(filterOnce(filter, signedIn).getStatus()).isEqualTo(200);
        clock.instant = clock.instant.plusSeconds(61);
        assertThat(filterOnce(filter, new MockHttpServletRequest("POST", path)).getStatus()).isEqualTo(200);
    }

    @Test
    void blocks_feedback_requests_after_ip_limit_is_exceeded_for_cookie_less_guests() throws Exception {
        MutableClock clock = new MutableClock(Instant.parse("2026-04-15T00:00:00Z"));
        RequestRateLimiter limiter = new RequestRateLimiter(clock, Duration.ofHours(1));
        RequestRateLimitFilter filter = buildFilter(
                limiter,
                10,
                5,
                60,
                2,
                20,
                60,
                120
        );

        MockHttpServletRequest firstRequest = feedbackRequest("203.0.113.40");
        MockHttpServletRequest secondRequest = feedbackRequest("203.0.113.40");
        MockHttpServletRequest blockedRequest = feedbackRequest("203.0.113.40");

        MockHttpServletResponse firstResponse = filterOnce(filter, firstRequest);
        MockHttpServletResponse secondResponse = filterOnce(filter, secondRequest);
        MockHttpServletResponse blockedResponse = filterOnce(filter, blockedRequest);

        assertThat(firstResponse.getStatus()).isEqualTo(200);
        assertThat(secondResponse.getStatus()).isEqualTo(200);
        assertThat(blockedResponse.getStatus()).isEqualTo(429);
        assertThat(blockedResponse.getHeader("Retry-After")).isEqualTo("60");
        assertThat(blockedResponse.getHeader("X-RateLimit-Limit")).isEqualTo("2");
        assertThat(blockedResponse.getContentAsString()).contains("RATE_LIMIT_EXCEEDED");
        assertThat(firstRequest.getSession(false)).isNull();
        assertThat(secondRequest.getSession(false)).isNull();
        assertThat(blockedRequest.getSession(false)).isNull();
    }

    @Test
    void feedback_rate_limit_uses_ip_even_when_guest_sessions_differ() throws Exception {
        MutableClock clock = new MutableClock(Instant.parse("2026-04-15T00:00:00Z"));
        RequestRateLimiter limiter = new RequestRateLimiter(clock, Duration.ofHours(1));
        RequestRateLimitFilter filter = buildFilter(
                limiter,
                10,
                5,
                60,
                1,
                20,
                60,
                120
        );

        MockHttpServletRequest firstRequest = feedbackRequest(new MockHttpSession(), "203.0.113.41");
        MockHttpServletRequest blockedRequest = feedbackRequest(new MockHttpSession(), "203.0.113.41");

        MockHttpServletResponse firstResponse = filterOnce(filter, firstRequest);
        MockHttpServletResponse blockedResponse = filterOnce(filter, blockedRequest);

        assertThat(firstResponse.getStatus()).isEqualTo(200);
        assertThat(blockedResponse.getStatus()).isEqualTo(429);
        assertThat(blockedResponse.getHeader("X-RateLimit-Limit")).isEqualTo("1");
    }

    @Test
    void limits_login_by_client_ip_even_when_sessions_differ() throws Exception {
        MutableClock clock = new MutableClock(Instant.parse("2026-04-15T00:00:00Z"));
        RequestRateLimiter limiter = new RequestRateLimiter(clock, Duration.ofHours(1));
        RequestRateLimitFilter filter = buildFilter(
                limiter,
                1,
                5,
                60,
                6,
                20,
                60,
                120
        );

        MockHttpServletRequest firstRequest = loginRequest("203.0.113.10");
        firstRequest.setSession(new MockHttpSession());
        MockHttpServletRequest secondRequest = loginRequest("203.0.113.10");
        secondRequest.setSession(new MockHttpSession());

        MockHttpServletResponse firstResponse = filterOnce(filter, firstRequest);
        MockHttpServletResponse blockedResponse = filterOnce(filter, secondRequest);

        assertThat(firstResponse.getStatus()).isEqualTo(200);
        assertThat(blockedResponse.getStatus()).isEqualTo(429);
        assertThat(blockedResponse.getContentAsString()).contains("로그인 요청이 너무 많아요.");
    }

    @Test
    void forged_forwarded_for_values_cannot_bypass_the_login_ip_limit() throws Exception {
        MutableClock clock = new MutableClock(Instant.parse("2026-04-15T00:00:00Z"));
        RequestRateLimiter limiter = new RequestRateLimiter(clock, Duration.ofHours(1));
        RequestRateLimitFilter filter = buildFilter(limiter, 1, 5, 60, 6, 20, 60, 120);

        // nginx를 거친 요청: 클라이언트가 X-Forwarded-For 앞쪽 값을 매번 바꿔도 실제 IP는 같다.
        MockHttpServletRequest firstRequest = loginRequest("172.18.0.5");
        firstRequest.addHeader("X-Real-IP", "203.0.113.30");
        firstRequest.addHeader("X-Forwarded-For", "198.51.100.1, 203.0.113.30");
        MockHttpServletRequest forgedRequest = loginRequest("172.18.0.5");
        forgedRequest.addHeader("X-Real-IP", "203.0.113.30");
        forgedRequest.addHeader("X-Forwarded-For", "198.51.100.2, 203.0.113.30");

        assertThat(filterOnce(filter, firstRequest).getStatus()).isEqualTo(200);
        assertThat(filterOnce(filter, forgedRequest).getStatus()).isEqualTo(429);
    }

    @Test
    void without_real_ip_the_last_forwarded_for_hop_identifies_the_client() throws Exception {
        MutableClock clock = new MutableClock(Instant.parse("2026-04-15T00:00:00Z"));
        RequestRateLimiter limiter = new RequestRateLimiter(clock, Duration.ofHours(1));
        RequestRateLimitFilter filter = buildFilter(limiter, 1, 5, 60, 6, 20, 60, 120);

        MockHttpServletRequest firstRequest = loginRequest("172.18.0.5");
        firstRequest.addHeader("X-Forwarded-For", "198.51.100.1, 203.0.113.40");
        MockHttpServletRequest forgedRequest = loginRequest("172.18.0.5");
        forgedRequest.addHeader("X-Forwarded-For", "198.51.100.2, 203.0.113.40");

        assertThat(filterOnce(filter, firstRequest).getStatus()).isEqualTo(200);
        assertThat(filterOnce(filter, forgedRequest).getStatus()).isEqualTo(429);
    }

    @Test
    void limits_email_verification_by_client_ip() throws Exception {
        MutableClock clock = new MutableClock(Instant.parse("2026-04-15T00:00:00Z"));
        RequestRateLimiter limiter = new RequestRateLimiter(clock, Duration.ofHours(1));
        RequestRateLimitFilter filter = buildFilter(
                limiter,
                10,
                1,
                60,
                6,
                20,
                60,
                120
        );

        MockHttpServletResponse firstResponse = filterOnce(filter, verifyEmailRequest("203.0.113.20"));
        MockHttpServletResponse blockedResponse = filterOnce(filter, verifyEmailRequest("203.0.113.20"));

        assertThat(firstResponse.getStatus()).isEqualTo(200);
        assertThat(blockedResponse.getStatus()).isEqualTo(429);
        assertThat(blockedResponse.getHeader("Retry-After")).isEqualTo("600");
    }

    @Test
    void limits_daily_prompt_recommendations_by_client_ip_without_creating_session() throws Exception {
        MutableClock clock = new MutableClock(Instant.parse("2026-04-15T00:00:00Z"));
        RequestRateLimiter limiter = new RequestRateLimiter(clock, Duration.ofHours(1));
        RequestRateLimitFilter filter = buildFilter(
                limiter,
                10,
                5,
                1,
                6,
                20,
                60,
                120
        );

        MockHttpServletRequest firstRequest = dailyPromptRequest("203.0.113.30");
        MockHttpServletRequest blockedRequest = dailyPromptRequest("203.0.113.30");

        MockHttpServletResponse firstResponse = filterOnce(filter, firstRequest);
        MockHttpServletResponse blockedResponse = filterOnce(filter, blockedRequest);

        assertThat(firstResponse.getStatus()).isEqualTo(200);
        assertThat(blockedResponse.getStatus()).isEqualTo(429);
        assertThat(blockedResponse.getHeader("X-RateLimit-Limit")).isEqualTo("1");
        assertThat(firstRequest.getSession(false)).isNull();
        assertThat(blockedRequest.getSession(false)).isNull();
    }

    @Test
    void limits_draft_saves_by_authenticated_user() throws Exception {
        MutableClock clock = new MutableClock(Instant.parse("2026-04-15T00:00:00Z"));
        RequestRateLimiter limiter = new RequestRateLimiter(clock, Duration.ofHours(1));
        RequestRateLimitFilter filter = buildFilter(
                limiter,
                10,
                5,
                60,
                6,
                20,
                60,
                1
        );

        MockHttpServletRequest firstRequest = draftSaveRequest("203.0.113.50", 7L);
        MockHttpServletRequest blockedRequest = draftSaveRequest("198.51.100.50", 7L);

        MockHttpServletResponse firstResponse = filterOnce(filter, firstRequest);
        MockHttpServletResponse blockedResponse = filterOnce(filter, blockedRequest);

        assertThat(firstResponse.getStatus()).isEqualTo(200);
        assertThat(blockedResponse.getStatus()).isEqualTo(429);
        assertThat(blockedResponse.getHeader("X-RateLimit-Limit")).isEqualTo("1");
        assertThat(firstRequest.getSession(false)).isNull();
        assertThat(blockedRequest.getSession(false)).isNull();
    }

    @Test
    void allSixLlmPostsShareTheAccountLimitAcrossSessionsAndTokens() throws Exception {
        var clock = new MutableClock(Instant.parse("2026-04-15T14:59:50Z"));
        var filter = dailyFilter(clock, 0, 6, 0);
        for (String path : List.of("/api/feedback", "/api/diary/entries/a/feedback",
                "/api/now-in-english/coach-feedback", "/api/now-in-english/reflection",
                "/api/coach/help", "/api/coach/usage-check")) {
            var request = new MockHttpServletRequest("POST", path);
            request.getSession().setAttribute(AuthService.SESSION_USER_ID, 201L);
            assertThat(filterOnce(filter, request).getStatus()).as(path).isEqualTo(200);
        }
        var request = feedbackRequest("203.0.113.71");
        request.setAttribute(AuthService.REQUEST_USER_ID_ATTRIBUTE, 201L);
        var blocked = filterOnce(filter, request);
        assertThat(blocked.getStatus()).isEqualTo(429);
        assertThat(blocked.getHeader("Retry-After")).isEqualTo("10");
        assertThat(blocked.getHeader("X-RateLimit-Limit")).isEqualTo("6");

        var other = feedbackRequest("203.0.113.71");
        other.setAttribute(AuthService.REQUEST_USER_ID_ATTRIBUTE, 202L);
        assertThat(filterOnce(filter, other).getStatus()).isEqualTo(200);
        clock.instant = Instant.parse("2026-04-15T15:00:00Z");
        assertThat(filterOnce(filter, request).getStatus()).isEqualTo(200);
    }

    @Test
    void guestLimitIsSharedByIpAndResetsAtSeoulMidnight() throws Exception {
        var clock = new MutableClock(Instant.parse("2026-04-15T14:59:59Z"));
        var filter = dailyFilter(clock, 1, 0, -1);
        var help = new MockHttpServletRequest("POST", "/api/coach/help");
        help.setRemoteAddr("203.0.113.72");
        help.setSession(new MockHttpSession());
        var usage = new MockHttpServletRequest("POST", "/api/coach/usage-check");
        usage.setRemoteAddr(help.getRemoteAddr());
        usage.setSession(new MockHttpSession());
        assertThat(filterOnce(filter, help).getStatus()).isEqualTo(200);
        var blocked = filterOnce(filter, usage);
        assertThat(blocked.getStatus()).isEqualTo(429);
        assertThat(blocked.getHeader("Retry-After")).isEqualTo("1");
        usage.setRemoteAddr("203.0.113.73");
        assertThat(filterOnce(filter, usage).getStatus()).isEqualTo(200);
        clock.instant = clock.instant.plusSeconds(1);
        assertThat(filterOnce(filter, help).getStatus()).isEqualTo(200);
    }

    @Test
    void globalLimitAppliesEvenWithoutPersonalLimitsAndLeavesNonLlmRoutesOpen() throws Exception {
        var clock = new MutableClock(Instant.parse("2026-04-15T14:58:00Z"));
        var filter = dailyFilter(clock, -1, 0, 1);
        assertThat(filterOnce(filter, feedbackRequest("203.0.113.74")).getStatus()).isEqualTo(200);
        var request = new MockHttpServletRequest("POST", "/api/coach/help");
        request.setAttribute(AuthService.REQUEST_USER_ID_ATTRIBUTE, 203L);
        var blocked = filterOnce(filter, request);
        assertThat(blocked.getStatus()).isEqualTo(429);
        assertThat(blocked.getContentAsString()).contains("서비스 전체");
        assertThat(blocked.getHeader("Retry-After")).isEqualTo("120");
        assertThat(filterOnce(filter, draftSaveRequest("203.0.113.75", 203L)).getStatus()).isEqualTo(200);
        assertThat(filterOnce(filter, new MockHttpServletRequest("GET", "/api/now-in-english/entries")).getStatus())
                .isEqualTo(200);
        clock.instant = clock.instant.plusSeconds(120);
        assertThat(filterOnce(filter, request).getStatus()).isEqualTo(200);
    }

    private RequestRateLimitFilter dailyFilter(Clock clock, int guest, int user, int global) {
        return buildFilter(new RequestRateLimiter(clock, Duration.ofHours(1)), 10, 5, 60, 6, 20, 60, 120,
                guest, user, global);
    }

    private RequestRateLimitFilter buildFilter(
            RequestRateLimiter limiter,
            int authMaxRequests,
            int emailMaxRequests,
            int promptRecommendationMaxRequests,
            int feedbackMaxRequests,
            int coachHelpMaxRequests,
            int coachUsageMaxRequests,
            int draftSaveMaxRequests
    ) {
        return buildFilter(limiter, authMaxRequests, emailMaxRequests, promptRecommendationMaxRequests,
                feedbackMaxRequests, coachHelpMaxRequests, coachUsageMaxRequests, draftSaveMaxRequests, 30, 120, 5000);
    }

    private RequestRateLimitFilter buildFilter(
            RequestRateLimiter limiter, int authMaxRequests, int emailMaxRequests,
            int promptRecommendationMaxRequests, int feedbackMaxRequests, int coachHelpMaxRequests,
            int coachUsageMaxRequests, int draftSaveMaxRequests, int guest, int user, int global
    ) {
        return new RequestRateLimitFilter(
                limiter,
                new ObjectMapper(),
                true,
                300, authMaxRequests,
                600, emailMaxRequests,
                60, promptRecommendationMaxRequests,
                60, feedbackMaxRequests,
                60, coachHelpMaxRequests,
                60, 8,
                60, 12,
                60, coachUsageMaxRequests,
                60, draftSaveMaxRequests,
                guest, user, global
        );
    }

    private MockHttpServletResponse filterOnce(
            RequestRateLimitFilter filter,
            MockHttpServletRequest request
    ) throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request, response, new MockFilterChain());
        return response;
    }

    private MockHttpServletRequest feedbackRequest(MockHttpSession session) {
        return feedbackRequest(session, "127.0.0.1");
    }

    private MockHttpServletRequest feedbackRequest(String remoteAddr) {
        return feedbackRequest(null, remoteAddr);
    }

    private MockHttpServletRequest feedbackRequest(MockHttpSession session, String remoteAddr) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/feedback");
        if (session != null) {
            request.setSession(session);
        }
        request.setRemoteAddr(remoteAddr);
        return request;
    }

    private MockHttpServletRequest loginRequest(String remoteAddr) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/auth/login");
        request.setRemoteAddr(remoteAddr);
        return request;
    }

    private MockHttpServletRequest verifyEmailRequest(String remoteAddr) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/auth/verify-email");
        request.setRemoteAddr(remoteAddr);
        return request;
    }

    private MockHttpServletRequest dailyPromptRequest(String remoteAddr) {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/prompts/daily");
        request.setRemoteAddr(remoteAddr);
        return request;
    }

    private MockHttpServletRequest draftSaveRequest(String remoteAddr, long userId) {
        MockHttpServletRequest request = new MockHttpServletRequest("PUT", "/api/drafts/prompt-1");
        request.setRemoteAddr(remoteAddr);
        request.setAttribute(AuthService.REQUEST_USER_ID_ATTRIBUTE, userId);
        return request;
    }

    private static final class MutableClock extends Clock {
        private Instant instant;

        private MutableClock(Instant instant) {
            this.instant = instant;
        }

        @Override
        public ZoneId getZone() {
            return ZoneId.of("UTC");
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return instant;
        }
    }
}
