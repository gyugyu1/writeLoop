package com.writeloop.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.service.AccessTokenService;
import com.writeloop.service.AuthService;
import com.writeloop.service.TokenAuthService;
import org.springframework.core.annotation.Order;
import org.springframework.test.util.ReflectionTestUtils;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockHttpSession;

import static org.assertj.core.api.Assertions.assertThat;

class SessionCsrfFilterTest {

    @Test
    void blocks_session_authenticated_write_requests_from_untrusted_origin() throws Exception {
        SessionCsrfFilter filter = new SessionCsrfFilter(
                new ObjectMapper(),
                true,
                "https://app.writeloop.com",
                "https://app.writeloop.com"
        );
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/auth/profile");
        request.addHeader("Origin", "https://evil.example");
        request.setSession(authenticatedSession());
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        assertThat(response.getStatus()).isEqualTo(403);
        assertThat(response.getContentAsString()).contains("CSRF_VALIDATION_FAILED");
    }

    @Test
    void allows_session_authenticated_write_requests_from_allowed_frontend_origin() throws Exception {
        SessionCsrfFilter filter = new SessionCsrfFilter(
                new ObjectMapper(),
                true,
                "https://app.writeloop.com",
                "https://app.writeloop.com"
        );
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/auth/profile");
        request.addHeader("Origin", "https://app.writeloop.com");
        request.setSession(authenticatedSession());
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        assertThat(response.getStatus()).isEqualTo(200);
    }

    @Test
    void unverifiedBearerHeaderDoesNotSkipCsrf() throws Exception {
        SessionCsrfFilter filter = new SessionCsrfFilter(
                new ObjectMapper(),
                true,
                "https://app.writeloop.com",
                "https://app.writeloop.com"
        );
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/drafts/prompt-1");
        request.addHeader("Authorization", "bearer test-token");
        request.setSession(authenticatedSession());
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        assertThat(response.getStatus()).isEqualTo(403);
    }

    @Test
    void bearerAuthenticationPrecedesCsrfAndRejectsInvalidTokensInUtf8() throws Exception {
        assertThat(AccessTokenFilter.class.getAnnotation(Order.class).value())
                .isLessThan(SessionCsrfFilter.class.getAnnotation(Order.class).value());
        ObjectMapper mapper = new ObjectMapper();
        AccessTokenService tokens = new AccessTokenService(mapper);
        ReflectionTestUtils.setField(tokens, "tokenSecret", "test-only-signing-key");
        var access = new AccessTokenFilter(new TokenAuthService(null, tokens, null, null, null), mapper);
        var csrf = new SessionCsrfFilter(mapper, true, "", "");
        var request = new MockHttpServletRequest("POST", "/api/auth/profile");
        request.setSession(authenticatedSession());
        request.addHeader("Authorization", "bearer fake");
        var response = new MockHttpServletResponse();

        access.doFilter(request, response, (req, res) -> csrf.doFilter(req, res, new MockFilterChain()));

        assertThat(response.getStatus()).isEqualTo(401);
        assertThat(response.getContentType()).isEqualToIgnoringCase("application/json;charset=UTF-8");
        assertThat(response.getContentAsString()).contains("로그인이 유효하지 않아요.");

        request.removeHeader("Authorization");
        request.addHeader("Authorization", "bEaReR " + tokens.issueAccessToken(42L));
        var valid = new MockHttpServletResponse();
        access.doFilter(request, valid, (req, res) -> csrf.doFilter(req, res, new MockFilterChain()));

        assertThat(request.getAttribute(AuthService.REQUEST_USER_ID_ATTRIBUTE)).isEqualTo(42L);
        assertThat(valid.getStatus()).isEqualTo(200);
    }

    private MockHttpSession authenticatedSession() {
        MockHttpSession session = new MockHttpSession();
        session.setAttribute(AuthService.SESSION_USER_ID, 7L);
        return session;
    }
}
