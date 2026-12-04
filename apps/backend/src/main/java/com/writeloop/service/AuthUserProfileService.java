package com.writeloop.service;

import com.writeloop.dto.AuthResponseDto;
import com.writeloop.dto.UpdateProfileRequestDto;
import com.writeloop.exception.ApiException;
import com.writeloop.persistence.UserEntity;
import com.writeloop.persistence.UserRepository;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.Arrays;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class AuthUserProfileService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final RememberLoginService rememberLoginService;
    private final AuthSessionResolver authSessionResolver;

    @Value("${app.admin.emails:}")
    private String adminEmails;

    public AuthResponseDto getCurrentUser(HttpServletRequest request) {
        Long userId = authSessionResolver.getCurrentUserIdOrNull(request, request.getSession(false));
        if (userId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "\uB85C\uADF8\uC778\uC774 \uD544\uC694\uD574\uC694.");
        }
        return toAuthResponse(findUserEntity(userId));
    }

    public AuthResponseDto getCurrentUser(HttpSession session) {
        Long userId = authSessionResolver.getCurrentUserIdOrNull(session);
        if (userId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "\uB85C\uADF8\uC778\uC774 \uD544\uC694\uD574\uC694.");
        }
        return toAuthResponse(findUserEntity(userId));
    }

    public AuthResponseDto updateProfile(
            UpdateProfileRequestDto request,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse
    ) {
        Long userId = authSessionResolver.getCurrentUserIdOrNull(httpRequest, httpRequest.getSession(false));
        if (userId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "\uB85C\uADF8\uC778\uC774 \uD544\uC694\uD574\uC694.");
        }

        UserEntity user = findUserEntity(userId);
        String displayName = normalizeDisplayName(request.displayName());
        ensureDisplayNameAvailable(displayName, user.getId());
        user.updateDisplayName(displayName);

        boolean wantsPasswordChange = request.newPassword() != null && !request.newPassword().isBlank();
        if (wantsPasswordChange) {
            if (user.getSocialProvider() != null && !user.getSocialProvider().isBlank()) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "SOCIAL_PASSWORD_CHANGE_UNSUPPORTED",
                        "소셜 로그인 계정은 비밀번호를 변경할 수 없어요."
                );
            }

            if (request.currentPassword() == null || request.currentPassword().isBlank()) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "CURRENT_PASSWORD_REQUIRED",
                        "현재 비밀번호를 입력해 주세요."
                );
            }

            if (!passwordEncoder.matches(request.currentPassword().trim(), user.getPasswordHash())) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "INVALID_CURRENT_PASSWORD",
                        "현재 비밀번호가 올바르지 않아요."
                );
            }

            user.updatePasswordHash(passwordEncoder.encode(normalizePassword(request.newPassword())));
            authSessionResolver.revokePersistentLoginState(user.getId());
            rememberLoginService.clearRememberedLogin(httpRequest, httpResponse);
            authSessionResolver.refreshAuthenticatedSession(httpRequest, user.getId(), false);
        }

        return toAuthResponse(userRepository.save(user));
    }

    public AuthResponseDto updateProfile(UpdateProfileRequestDto request, HttpSession session) {
        Long userId = authSessionResolver.getCurrentUserIdOrNull(session);
        if (userId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "\uB85C\uADF8\uC778\uC774 \uD544\uC694\uD574\uC694.");
        }

        UserEntity user = findUserEntity(userId);
        String displayName = normalizeDisplayName(request.displayName());
        ensureDisplayNameAvailable(displayName, user.getId());
        user.updateDisplayName(displayName);

        boolean wantsPasswordChange = request.newPassword() != null && !request.newPassword().isBlank();
        if (wantsPasswordChange) {
            if (user.getSocialProvider() != null && !user.getSocialProvider().isBlank()) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "SOCIAL_PASSWORD_CHANGE_UNSUPPORTED",
                        "소셜 로그인 계정은 비밀번호를 변경할 수 없어요."
                );
            }

            if (request.currentPassword() == null || request.currentPassword().isBlank()) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "CURRENT_PASSWORD_REQUIRED",
                        "현재 비밀번호를 입력해 주세요."
                );
            }

            if (!passwordEncoder.matches(request.currentPassword().trim(), user.getPasswordHash())) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "INVALID_CURRENT_PASSWORD",
                        "현재 비밀번호가 올바르지 않아요."
                );
            }

            user.updatePasswordHash(passwordEncoder.encode(normalizePassword(request.newPassword())));
        }

        return toAuthResponse(userRepository.save(user));
    }

    public UserEntity findUserEntity(Long userId) {
        return userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "사용자 정보를 찾을 수 없어요."));
    }

    public void requireAdmin(HttpSession session) {
        Long userId = authSessionResolver.getCurrentUserIdOrNull(session);
        if (userId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "\uB85C\uADF8\uC778\uC774 \uD544\uC694\uD574\uC694.");
        }

        UserEntity user = findUserEntity(userId);
        if (!isAdminUser(user)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "관리자 권한이 필요해요.");
        }
    }

    public void requireAdmin(HttpServletRequest request, HttpSession session) {
        Long userId = authSessionResolver.getCurrentUserIdOrNull(request, session);
        if (userId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "\uB85C\uADF8\uC778\uC774 \uD544\uC694\uD574\uC694.");
        }

        UserEntity user = findUserEntity(userId);
        if (!isAdminUser(user)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "관리자 권한이 필요해요.");
        }
    }

    public boolean isAdminUser(UserEntity user) {
        if (user == null || user.getEmail() == null || user.getEmail().isBlank()) {
            return false;
        }

        return resolveAdminEmails().contains(user.getEmail().trim().toLowerCase(Locale.ROOT));
    }

    String normalizeEmail(String email) {
        if (email == null || email.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "이메일을 입력해 주세요.");
        }
        return email.trim().toLowerCase(Locale.ROOT);
    }

    String normalizePassword(String password) {
        if (password == null || password.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "비밀번호를 입력해 주세요.");
        }
        String trimmed = password.trim();
        if (trimmed.length() < 8) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "비밀번호는 8자 이상이어야 해요.");
        }
        return trimmed;
    }

    String normalizeDisplayName(String displayName) {
        if (displayName == null || displayName.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "표시 이름을 입력해 주세요.");
        }
        String trimmed = displayName.trim();
        if (trimmed.length() < 2) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "표시 이름은 2자 이상이어야 해요.");
        }
        return trimmed;
    }

    void ensureDisplayNameAvailable(String displayName, Long currentUserId) {
        boolean exists = currentUserId == null
                ? userRepository.existsByDisplayNameIgnoreCase(displayName)
                : userRepository.existsByDisplayNameIgnoreCaseAndIdNot(displayName, currentUserId);

        if (exists) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "DISPLAY_NAME_ALREADY_EXISTS",
                    "이미 사용 중인 닉네임이에요."
            );
        }
    }

    AuthResponseDto toAuthResponse(UserEntity user) {
        return new AuthResponseDto(
                user.getId(),
                user.getEmail(),
                user.getDisplayName(),
                user.getSocialProvider(),
                isAdminUser(user)
        );
    }

    private Set<String> resolveAdminEmails() {
        if (adminEmails == null || adminEmails.isBlank()) {
            return Set.of();
        }

        return Arrays.stream(adminEmails.split(","))
                .map(String::trim)
                .filter(value -> !value.isBlank())
                .map(value -> value.toLowerCase(Locale.ROOT))
                .collect(Collectors.toSet());
    }
}
