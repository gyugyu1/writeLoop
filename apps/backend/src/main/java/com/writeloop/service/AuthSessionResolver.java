package com.writeloop.service;

import com.writeloop.persistence.UserEntity;
import com.writeloop.persistence.UserRepository;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class AuthSessionResolver {

    public static final String SESSION_USER_ID = "AUTH_USER_ID";
    public static final String REQUEST_USER_ID_ATTRIBUTE = "AUTH_REQUEST_USER_ID";

    private final UserRepository userRepository;
    private final RememberLoginService rememberLoginService;
    private final RefreshTokenService refreshTokenService;

    public void logout(HttpSession session, HttpServletRequest request, HttpServletResponse response) {
        rememberLoginService.clearRememberedLogin(request, response);
        session.invalidate();
    }

    void revokePersistentLoginState(Long userId) {
        rememberLoginService.revokeAllForUser(userId);
        refreshTokenService.revokeAllForUser(userId);
    }

    void refreshAuthenticatedSession(HttpServletRequest request, Long userId, boolean createIfMissing) {
        if (request == null || userId == null) {
            return;
        }

        HttpSession session = createIfMissing ? request.getSession(true) : request.getSession(false);
        if (session == null) {
            return;
        }

        try {
            request.changeSessionId();
        } catch (IllegalStateException ignored) {
            // Fall back to the existing session when the container cannot rotate it.
        }

        HttpSession refreshedSession = request.getSession(false);
        if (refreshedSession == null) {
            refreshedSession = session;
        }
        refreshedSession.setAttribute(SESSION_USER_ID, userId);
    }

    public Long getCurrentUserIdOrNull(HttpSession session) {
        return getCurrentUserId(session);
    }

    public Long getCurrentUserIdOrNull(HttpServletRequest request, HttpSession session) {
        Long tokenUserId = getRequestUserId(request);
        if (tokenUserId != null) {
            return tokenUserId;
        }
        if (session == null) {
            return null;
        }
        return getCurrentUserId(session);
    }

    public Long getCurrentUserIdOrNull(HttpServletRequest request) {
        return getCurrentUserIdOrNull(request, request.getSession(false));
    }

    void completeLogin(
            UserEntity user,
            HttpServletRequest request,
            HttpServletResponse response,
            boolean rememberMe
    ) {
        recordSuccessfulLogin(user);
        refreshAuthenticatedSession(request, user.getId(), true);

        if (rememberMe) {
            rememberLoginService.rememberUser(user.getId(), response);
        } else {
            rememberLoginService.clearRememberedLogin(request, response);
        }
    }

    public void recordSuccessfulLogin(UserEntity user) {
        user.markLoggedIn();
        userRepository.save(user);
    }

    private Long getCurrentUserId(HttpSession session) {
        Object value = session.getAttribute(SESSION_USER_ID);
        if (value instanceof Long longValue) {
            return longValue;
        }
        if (value instanceof Integer intValue) {
            return intValue.longValue();
        }
        return null;
    }

    private Long getRequestUserId(HttpServletRequest request) {
        if (request == null) {
            return null;
        }

        Object value = request.getAttribute(REQUEST_USER_ID_ATTRIBUTE);
        if (value instanceof Long longValue) {
            return longValue;
        }
        if (value instanceof Integer intValue) {
            return intValue.longValue();
        }
        if (value instanceof String stringValue && !stringValue.isBlank()) {
            try {
                return Long.parseLong(stringValue.trim());
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }
}
