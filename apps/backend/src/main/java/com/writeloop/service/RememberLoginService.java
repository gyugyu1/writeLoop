package com.writeloop.service;

import com.writeloop.persistence.RememberLoginTokenEntity;
import com.writeloop.persistence.RememberLoginTokenRepository;
import com.writeloop.persistence.UserRepository;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class RememberLoginService {

    public static final String COOKIE_NAME = "WRITELOOP_REMEMBER";

    private static final String ROTATED_TOKEN_ID = RememberLoginService.class.getName() + ".rotatedTokenId";

    private final RememberLoginTokenRepository rememberLoginTokenRepository;
    private final UserRepository userRepository;

    @Value("${app.auth.remember-me-days:30}")
    private long rememberMeDays;

    // 세션 쿠키와 같은 설정을 쓴다. 예전에는 환경변수를 기본값 false로 따로 읽어,
    // 운영에서 세션 쿠키는 Secure인데 로그인 유지 쿠키만 Secure 없이 나갔다.
    @Value("${server.servlet.session.cookie.same-site:Lax}")
    private String sameSite;

    @Value("${server.servlet.session.cookie.secure:true}")
    private boolean secureCookie;

    public void rememberUser(Long userId, HttpServletResponse response) {
        String rawToken = generateRawToken();
        RememberLoginTokenEntity token = new RememberLoginTokenEntity(
                userId,
                hash(rawToken),
                Instant.now().plus(Duration.ofDays(rememberMeDays))
        );
        rememberLoginTokenRepository.save(token);
        writeRememberCookie(response, rawToken, rememberMeDays);
    }

    public void clearRememberedLogin(HttpServletRequest request, HttpServletResponse response) {
        // 이 요청의 필터에서 이미 회전했다면 브라우저가 보낸 해시는 더 이상 유효하지 않다.
        if (request.getAttribute(ROTATED_TOKEN_ID) instanceof Long id) {
            rememberLoginTokenRepository.revokeById(id, Instant.now());
        } else {
            extractCookieValue(request)
                    .flatMap(raw -> rememberLoginTokenRepository.findFirstByTokenHashAndRevokedAtIsNull(hash(raw)))
                    .ifPresent(token -> rememberLoginTokenRepository.revokeById(token.getId(), Instant.now()));
        }
        clearRememberCookie(response);
    }

    public void tryAuthenticateFromCookie(HttpServletRequest request, HttpServletResponse response) {
        HttpSession existingSession = request.getSession(false);
        if (existingSession != null && existingSession.getAttribute(AuthService.SESSION_USER_ID) != null) {
            return;
        }

        Optional<String> rawToken = extractCookieValue(request);
        if (rawToken.isEmpty()) {
            return;
        }

        Optional<RememberLoginTokenEntity> token = rememberLoginTokenRepository
                .findFirstByTokenHashAndRevokedAtIsNull(hash(rawToken.get()));

        if (token.isEmpty()) {
            clearRememberCookie(response);
            return;
        }

        RememberLoginTokenEntity entity = token.get();
        if (entity.isExpired() || entity.isRevoked()) {
            rememberLoginTokenRepository.revokeById(entity.getId(), Instant.now());
            clearRememberCookie(response);
            return;
        }

        String nextRawToken = generateRawToken();
        Instant now = Instant.now();
        if (rememberLoginTokenRepository.rotateIfActive(entity.getTokenHash(), hash(nextRawToken),
                now.plus(Duration.ofDays(rememberMeDays)), now) != 1) {
            // 다른 요청이 먼저 회전하거나 로그아웃했으면 세션과 새 쿠키 모두 발급하지 않는다.
            return;
        }
        request.setAttribute(ROTATED_TOKEN_ID, entity.getId());

        HttpSession session = request.getSession(true);
        try {
            request.changeSessionId();
        } catch (IllegalStateException ignored) {
            // Keep using the existing session when rotation is unavailable.
        }
        HttpSession refreshedSession = request.getSession(false);
        if (refreshedSession == null) {
            refreshedSession = session;
        }
        refreshedSession.setAttribute(AuthService.SESSION_USER_ID, entity.getUserId());
        userRepository.findById(entity.getUserId()).ifPresent(user -> {
            user.markLoggedIn();
            userRepository.save(user);
        });

        writeRememberCookie(response, nextRawToken, rememberMeDays);
    }

    public void revokeAllForUser(Long userId) {
        rememberLoginTokenRepository.revokeAllForUser(userId, Instant.now());
    }

    private Optional<String> extractCookieValue(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return Optional.empty();
        }

        for (Cookie cookie : cookies) {
            if (COOKIE_NAME.equals(cookie.getName()) && cookie.getValue() != null && !cookie.getValue().isBlank()) {
                return Optional.of(cookie.getValue());
            }
        }

        return Optional.empty();
    }

    private void writeRememberCookie(HttpServletResponse response, String rawToken, long maxAgeDays) {
        ResponseCookie cookie = ResponseCookie.from(COOKIE_NAME, rawToken)
                .httpOnly(true)
                .path("/")
                .secure(secureCookie)
                .sameSite(normalizeSameSite(sameSite))
                .maxAge(Duration.ofDays(maxAgeDays))
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }

    public void clearRememberCookie(HttpServletResponse response) {
        ResponseCookie cookie = ResponseCookie.from(COOKIE_NAME, "")
                .httpOnly(true)
                .path("/")
                .secure(secureCookie)
                .sameSite(normalizeSameSite(sameSite))
                .maxAge(Duration.ZERO)
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }

    private String normalizeSameSite(String value) {
        if (value == null || value.isBlank()) {
            return "Lax";
        }

        return switch (value.trim().toLowerCase(Locale.ROOT)) {
            case "none" -> "None";
            case "strict" -> "Strict";
            default -> "Lax";
        };
    }

    private String generateRawToken() {
        return UUID.randomUUID() + UUID.randomUUID().toString().replace("-", "");
    }

    private String hash(String rawToken) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hashed = digest.digest(rawToken.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hashed);
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 algorithm is not available", exception);
        }
    }
}
