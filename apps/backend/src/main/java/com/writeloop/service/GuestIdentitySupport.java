package com.writeloop.service;

import com.writeloop.exception.ApiException;
import org.springframework.http.HttpStatus;

import java.util.Locale;
import java.util.regex.Pattern;

final class GuestIdentitySupport {

    // answer_sessions.guest_id는 접두사 guest-를 포함해 64자다.
    private static final Pattern GUEST_ID_PATTERN = Pattern.compile("^guest-[a-z0-9-]{18,58}$");

    private GuestIdentitySupport() {
    }

    static String sessionGuestId(Long userId, String rawGuestId) {
        String guestId = normalizeGuestId(rawGuestId);
        if (userId == null && guestId == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "GUEST_ID_REQUIRED", "체험 식별 정보가 필요해요.");
        }
        return guestId;
    }

    static String normalizeGuestId(String guestId) {
        if (guestId == null) {
            return null;
        }

        if (guestId.trim().isBlank()) {
            return null;
        }

        String normalized = validGuestIdOrNull(guestId);
        if (normalized == null) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "INVALID_GUEST_ID",
                    "게스트 식별자가 올바르지 않아요."
            );
        }

        return normalized;
    }

    static String validGuestIdOrNull(String guestId) {
        if (guestId == null) {
            return null;
        }
        String normalized = guestId.trim().toLowerCase(Locale.ROOT);
        return GUEST_ID_PATTERN.matcher(normalized).matches() ? normalized : null;
    }
}
