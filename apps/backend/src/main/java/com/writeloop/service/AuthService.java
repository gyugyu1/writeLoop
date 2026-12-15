package com.writeloop.service;

import com.writeloop.util.ClientPlatform;
import com.writeloop.dto.AuthNoticeDto;
import com.writeloop.dto.AuthResponseDto;
import com.writeloop.dto.CompleteRegistrationRequestDto;
import com.writeloop.dto.CompleteSocialRegistrationRequestDto;
import com.writeloop.dto.DeleteAccountRequestDto;
import com.writeloop.dto.LoginRequestDto;
import com.writeloop.dto.PasswordResetAvailabilityDto;
import com.writeloop.dto.PendingSocialRegistrationDto;
import com.writeloop.dto.ResetPasswordRequestDto;
import com.writeloop.dto.RegisterRequestDto;
import com.writeloop.dto.ResendVerificationRequestDto;
import com.writeloop.dto.SendPasswordResetCodeRequestDto;
import com.writeloop.dto.SendRegistrationCodeRequestDto;
import com.writeloop.dto.UpdateProfileRequestDto;
import com.writeloop.dto.VerifyPasswordResetCodeRequestDto;
import com.writeloop.dto.VerifyEmailRequestDto;
import com.writeloop.exception.ApiException;
import com.writeloop.persistence.EmailVerificationTokenEntity;
import com.writeloop.persistence.EmailVerificationTokenRepository;
import com.writeloop.persistence.PasswordResetTokenEntity;
import com.writeloop.persistence.PasswordResetTokenRepository;
import com.writeloop.persistence.UserEntity;
import com.writeloop.persistence.UserRepository;
import com.writeloop.service.PendingSocialRegistrationService.PendingSocialRegistrationSession;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.util.UriComponentsBuilder;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.net.URI;
import java.net.URISyntaxException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class AuthService {

    public static final String SESSION_USER_ID = "AUTH_USER_ID";
    public static final String REQUEST_USER_ID_ATTRIBUTE = "AUTH_REQUEST_USER_ID";
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Duration VERIFICATION_CODE_TTL = Duration.ofMinutes(3);
    // 인증 코드는 6자리라 틀린 횟수를 세지 않으면 계속 추측해서 맞힐 수 있다.
    // 발급한 코드 하나당 5번까지 틀릴 수 있고, 6번째로 틀리면 그 이메일의 남은 코드를 모두 무효로 만든다.
    private static final int MAX_VERIFICATION_CODE_FAILURES = 5;
    private static final String SESSION_NAVER_STATE = "NAVER_OAUTH_STATE";
    private static final String SESSION_NAVER_RETURN_TO = "NAVER_OAUTH_RETURN_TO";
    private static final String SESSION_NAVER_REMEMBER_ME = "NAVER_OAUTH_REMEMBER_ME";
    private static final String SESSION_NAVER_APP_REDIRECT = "NAVER_OAUTH_APP_REDIRECT";
    private static final String SESSION_NAVER_MOBILE_STATE = "NAVER_OAUTH_MOBILE_STATE";
    private static final String SESSION_GOOGLE_STATE = "GOOGLE_OAUTH_STATE";
    private static final String SESSION_GOOGLE_RETURN_TO = "GOOGLE_OAUTH_RETURN_TO";
    private static final String SESSION_GOOGLE_REMEMBER_ME = "GOOGLE_OAUTH_REMEMBER_ME";
    private static final String SESSION_GOOGLE_APP_REDIRECT = "GOOGLE_OAUTH_APP_REDIRECT";
    private static final String SESSION_GOOGLE_MOBILE_STATE = "GOOGLE_OAUTH_MOBILE_STATE";
    private static final String SESSION_KAKAO_STATE = "KAKAO_OAUTH_STATE";
    private static final String SESSION_KAKAO_RETURN_TO = "KAKAO_OAUTH_RETURN_TO";
    private static final String SESSION_KAKAO_REMEMBER_ME = "KAKAO_OAUTH_REMEMBER_ME";
    private static final String SESSION_KAKAO_APP_REDIRECT = "KAKAO_OAUTH_APP_REDIRECT";
    private static final String SESSION_KAKAO_MOBILE_STATE = "KAKAO_OAUTH_MOBILE_STATE";
    private static final String PASSWORD_RESET_GENERIC_NOTICE_MESSAGE = "입력한 이메일로 계정이 확인되면 비밀번호 재설정 코드를 보내드릴게요.";

    private final UserRepository userRepository;
    private final AccountDataPurgeService accountDataPurgeService;
    private final EmailVerificationTokenRepository emailVerificationTokenRepository;
    private final PasswordResetTokenRepository passwordResetTokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final VerificationMailService verificationMailService;
    private final RememberLoginService rememberLoginService;
    private final RefreshTokenService refreshTokenService;
    private final MobileSocialAuthCodeService mobileSocialAuthCodeService;
    private final PendingSocialRegistrationService pendingSocialRegistrationService;
    private final NaverOAuthService naverOAuthService;
    private final GoogleOAuthService googleOAuthService;
    private final KakaoOAuthService kakaoOAuthService;
    private final RequestRateLimiter requestRateLimiter;
    private final AppleTokenRevocationService appleTokenRevocationService;

    @Value("${app.frontend-base-url:}")
    private String frontendBaseUrl;

    @Value("${app.admin.emails:}")
    private String adminEmails;

    @Value("${app.auth.mobile-redirect-prefixes:writeloop://}")
    private String mobileRedirectPrefixes;

    public AuthNoticeDto register(RegisterRequestDto request) {
        return register(request, ClientPlatform.UNKNOWN);
    }

    public AuthNoticeDto register(RegisterRequestDto request, ClientPlatform platform) {
        String email = normalizeEmail(request.email());
        String password = normalizePassword(request.password());
        String displayName = normalizeDisplayName(request.displayName());

        if (userRepository.existsByEmail(email)) {
            throw new ApiException(HttpStatus.CONFLICT, "EMAIL_ALREADY_EXISTS", "이미 가입된 이메일이에요.");
        }

        ensureDisplayNameAvailable(displayName, null);

        UserEntity user = new UserEntity(
                email,
                passwordEncoder.encode(password),
                displayName
        );
        user.updateLastClientPlatform(platform);
        user = saveRegistration(user);

        issueVerificationCode(user);
        return new AuthNoticeDto(
                user.getEmail(),
                "인증 코드를 이메일로 보냈어요. 코드를 입력하면 바로 로그인할 수 있어요."
        );
    }

    public AuthNoticeDto sendRegistrationCode(SendRegistrationCodeRequestDto request) {
        String email = normalizeEmail(request.email());

        UserEntity user = userRepository.findByEmail(email)
                .map(existing -> {
                    if (existing.isEmailVerified()) {
                        throw new ApiException(HttpStatus.CONFLICT, "EMAIL_ALREADY_EXISTS", "이미 가입된 이메일이에요.");
                    }
                    return existing;
                })
                .orElseGet(() -> savePendingRegistration(email));

        issueVerificationCode(user);
        return new AuthNoticeDto(
                user.getEmail(),
                "인증코드를 이메일로 보냈어요. 코드를 입력하고 회원가입을 마무리해 주세요."
        );
    }

    public AuthResponseDto completeRegistration(
            CompleteRegistrationRequestDto request,
            HttpSession session,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse
    ) {
        String email = normalizeEmail(request.email());
        String code = normalizeVerificationCode(request.code());
        String password = normalizePassword(request.password());
        String displayName = normalizeDisplayName(request.displayName());

        UserEntity user = userRepository.findByEmail(email)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "가입 중인 사용자를 찾을 수 없어요."));

        if (user.isEmailVerified()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "EMAIL_ALREADY_VERIFIED", "이미 이메일 인증이 완료된 계정이에요.");
        }

        EmailVerificationTokenEntity token = findEmailVerificationToken(email, code, "인증코드가 올바르지 않아요.");

        if (token.isExpired()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VERIFICATION_CODE_EXPIRED", "인증코드가 만료됐어요. 다시 받아 주세요.");
        }

        ensureDisplayNameAvailable(displayName, user.getId());
        user.completeLocalRegistration(passwordEncoder.encode(password), displayName);
        user.markEmailVerified();
        saveRegistration(user);

        token.markUsed();
        emailVerificationTokenRepository.save(token);

        completeLogin(user, session, httpRequest, httpResponse, false);
        return toResponse(user);
    }

    private UserEntity savePendingRegistration(String email) {
        String encodedPassword = passwordEncoder.encode(UUID.randomUUID().toString());
        try {
            return userRepository.saveAndFlush(new UserEntity(
                    email,
                    encodedPassword,
                    resolveUniquePendingDisplayName(email)
            ));
        } catch (DataIntegrityViolationException exception) {
            Optional<UserEntity> concurrent = userRepository.findByEmail(email);
            if (concurrent.isPresent()) {
                UserEntity existing = concurrent.get();
                if (existing.isEmailVerified()) {
                    throw new ApiException(HttpStatus.CONFLICT, "EMAIL_ALREADY_EXISTS", "이미 가입된 이메일이에요.");
                }
                return existing;
            }
            return saveRegistration(new UserEntity(
                    email,
                    encodedPassword,
                    fallbackPendingDisplayName()
            ));
        }
    }

    private String resolveUniquePendingDisplayName(String email) {
        String base = truncateDisplayName(defaultPendingDisplayName(email));
        if (!userRepository.existsByDisplayNameIgnoreCase(base)) {
            return base;
        }
        for (int attempt = 0; attempt < 20; attempt += 1) {
            String suffix = " " + RANDOM.nextInt(1000, 10000);
            String candidate = truncateDisplayName(base, suffix.length()) + suffix;
            if (!userRepository.existsByDisplayNameIgnoreCase(candidate)) {
                return candidate;
            }
        }
        return fallbackPendingDisplayName();
    }

    private String fallbackPendingDisplayName() {
        return truncateDisplayName("pending-" + UUID.randomUUID().toString().replace("-", "").substring(0, 12));
    }

    private UserEntity saveRegistration(UserEntity user) {
        try {
            return userRepository.saveAndFlush(user);
        } catch (DataIntegrityViolationException exception) {
            throw new ApiException(HttpStatus.CONFLICT, "REGISTRATION_CONFLICT", "이미 사용 중인 이메일이나 닉네임이에요.");
        }
    }

    public AuthResponseDto login(
            LoginRequestDto request,
            HttpSession session,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse
    ) {
        String email = normalizeEmail(request.email());
        String password = normalizePassword(request.password());

        UserEntity user = userRepository.findByEmail(email)
                .orElseThrow(() -> new ApiException(
                        HttpStatus.UNAUTHORIZED,
                        "INVALID_CREDENTIALS",
                        "이메일 또는 비밀번호가 올바르지 않아요."
                ));

        if (!user.isEmailVerified()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "EMAIL_NOT_VERIFIED", "이메일 인증을 먼저 완료해 주세요.");
        }

        if (!passwordEncoder.matches(password, user.getPasswordHash())) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS", "이메일 또는 비밀번호가 올바르지 않아요.");
        }

        completeLogin(user, session, httpRequest, httpResponse, Boolean.TRUE.equals(request.rememberMe()));
        return toResponse(user);
    }

    public AuthResponseDto verifyEmail(
            VerifyEmailRequestDto request,
            HttpSession session,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse
    ) {
        String email = normalizeEmail(request.email());
        String code = normalizeVerificationCode(request.code());

        UserEntity user = userRepository.findByEmail(email)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "가입한 사용자를 찾을 수 없어요."));

        EmailVerificationTokenEntity token = findEmailVerificationToken(email, code, "인증 코드가 올바르지 않아요.");

        if (token.isExpired()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VERIFICATION_CODE_EXPIRED", "인증 코드가 만료됐어요. 다시 받아 주세요.");
        }

        token.markUsed();
        emailVerificationTokenRepository.save(token);

        if (!user.isEmailVerified()) {
            user.markEmailVerified();
            userRepository.save(user);
        }

        completeLogin(user, session, httpRequest, httpResponse, false);
        return toResponse(user);
    }

    public AuthNoticeDto resendVerificationEmail(ResendVerificationRequestDto request) {
        String email = normalizeEmail(request.email());
        UserEntity user = userRepository.findByEmail(email)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "가입한 사용자를 찾을 수 없어요."));

        if (user.isEmailVerified()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "EMAIL_ALREADY_VERIFIED", "이미 이메일 인증이 완료된 계정이에요.");
        }

        issueVerificationCode(user);
        return new AuthNoticeDto(user.getEmail(), "인증 코드를 다시 보냈어요.");
    }

    public PasswordResetAvailabilityDto checkPasswordResetEmail(SendPasswordResetCodeRequestDto request) {
        String email = normalizeEmail(request.email());
        return buildPasswordResetAvailability(email);
    }

    public AuthNoticeDto sendPasswordResetCode(SendPasswordResetCodeRequestDto request) {
        String email = normalizeEmail(request.email());
        findPasswordResetEligibleUser(email).ifPresent(this::issuePasswordResetCode);
        return buildPasswordResetCodeNotice(email);
    }

    public AuthNoticeDto verifyPasswordResetCode(VerifyPasswordResetCodeRequestDto request) {
        String email = normalizeEmail(request.email());
        String code = normalizeVerificationCode(request.code());

        findPasswordResetEligibleUser(email)
                .orElseThrow(this::invalidPasswordResetCodeException);
        PasswordResetTokenEntity token = findValidPasswordResetToken(email, code);

        if (token.isExpired()) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "PASSWORD_RESET_CODE_EXPIRED",
                    "재설정 코드가 만료되었어요. 다시 받아 주세요."
            );
        }

        return new AuthNoticeDto(
                email,
                "코드를 확인했어요. 새 비밀번호를 입력해 주세요."
        );
    }

    public AuthNoticeDto resetPassword(ResetPasswordRequestDto request) {
        String email = normalizeEmail(request.email());
        String code = normalizeVerificationCode(request.code());
        String newPassword = normalizePassword(request.newPassword());

        UserEntity user = findPasswordResetEligibleUser(email)
                .orElseThrow(this::invalidPasswordResetCodeException);
        PasswordResetTokenEntity token = findValidPasswordResetToken(email, code);

        if (token.isExpired()) {
            throw new ApiException(
                HttpStatus.BAD_REQUEST,
                "PASSWORD_RESET_CODE_EXPIRED",
                    "재설정 코드가 만료되었어요. 다시 받아 주세요."
            );
        }

        user.updatePasswordHash(passwordEncoder.encode(newPassword));
        userRepository.save(user);

        var activeTokens = passwordResetTokenRepository.findAllByEmailAndUsedAtIsNull(email);
        for (PasswordResetTokenEntity activeToken : activeTokens) {
            activeToken.markUsed();
        }
        if (!activeTokens.isEmpty()) {
            passwordResetTokenRepository.saveAll(activeTokens);
        }
        revokePersistentLoginState(user.getId());

        return new AuthNoticeDto(
                user.getEmail(),
                "비밀번호를 재설정했어요. 새 비밀번호로 로그인해 주세요."
        );
    }

    public void logout(HttpSession session, HttpServletRequest request, HttpServletResponse response) {
        rememberLoginService.clearRememberedLogin(request, response);
        session.invalidate();
    }

    private void revokePersistentLoginState(Long userId) {
        rememberLoginService.revokeAllForUser(userId);
        refreshTokenService.revokeAllForUser(userId);
    }

    private void refreshAuthenticatedSession(HttpServletRequest request, Long userId, boolean createIfMissing) {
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

    public AuthResponseDto getCurrentUser(HttpServletRequest request) {
        Long userId = getCurrentUserIdOrNull(request, request.getSession(false));
        if (userId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "\uB85C\uADF8\uC778\uC774 \uD544\uC694\uD574\uC694.");
        }
        return toResponse(findUserEntity(userId));
    }

    public AuthResponseDto getCurrentUser(HttpSession session) {
        Long userId = getCurrentUserId(session);
        if (userId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "\uB85C\uADF8\uC778\uC774 \uD544\uC694\uD574\uC694.");
        }
        return toResponse(findUserEntity(userId));
    }

    public PendingSocialRegistrationDto getPendingSocialRegistration(String token) {
        PendingSocialRegistrationSession pending = pendingSocialRegistrationService.require(token);
        return new PendingSocialRegistrationDto(
                pending.provider(),
                resolveSuggestedDisplayName(pending.providerDisplayName()),
                normalizeReturnTo(pending.returnTo())
        );
    }

    public AuthResponseDto completeSocialRegistration(
            CompleteSocialRegistrationRequestDto request,
            HttpSession session,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse
    ) {
        PendingSocialRegistrationSession pending = pendingSocialRegistrationService.require(request == null ? null : request.token());
        UserEntity user = completeSocialRegistration(request, pending);
        completeLogin(user, session, httpRequest, httpResponse, pending.rememberMe());
        return toResponse(user);
    }

    public UserEntity completeSocialRegistration(CompleteSocialRegistrationRequestDto request) {
        return completeSocialRegistration(
                request,
                pendingSocialRegistrationService.require(request == null ? null : request.token())
        );
    }

    private UserEntity completeSocialRegistration(
            CompleteSocialRegistrationRequestDto request,
            PendingSocialRegistrationSession pending
    ) {
        String token = request == null ? null : request.token();
        String displayName = normalizeDisplayName(request == null ? null : request.displayName());
        ensureDisplayNameAvailable(displayName, null);

        UserEntity user;
        try {
            user = createSocialUser(
                    pending.provider(),
                    pending.providerUserId(),
                    resolveSocialSignupEmail(pending),
                    displayName
            );
        } catch (DataIntegrityViolationException exception) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "SOCIAL_REGISTRATION_CONFLICT",
                    "이미 사용 중인 닉네임이거나 연결된 소셜 계정이에요."
            );
        }
        pendingSocialRegistrationService.delete(token);
        return user;
    }

    @Transactional
    public UserEntity authenticateAppleUser(String providerUserId, String email, String providerDisplayName) {
        String normalizedProviderUserId = normalizeProviderUserId(providerUserId);
        Optional<UserEntity> existingUser = findSocialUser("APPLE", normalizedProviderUserId);
        if (existingUser.isPresent()) {
            return updateSocialUser(existingUser.get(), "APPLE", normalizedProviderUserId);
        }

        try {
            return createSocialUser(
                    "APPLE",
                    normalizedProviderUserId,
                    resolveAppleSignupEmail(email, normalizedProviderUserId),
                    resolveUniqueSocialDisplayName(providerDisplayName)
            );
        } catch (DataIntegrityViolationException exception) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "APPLE_REGISTRATION_CONFLICT",
                    "Apple 계정을 연결하지 못했어요. 다른 로그인 방법으로 이미 가입한 계정인지 확인해 주세요."
            );
        }
    }

    public AuthResponseDto updateProfile(
            UpdateProfileRequestDto request,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse
    ) {
        Long userId = getCurrentUserIdOrNull(httpRequest, httpRequest.getSession(false));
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
            revokePersistentLoginState(user.getId());
            rememberLoginService.clearRememberedLogin(httpRequest, httpResponse);
            refreshAuthenticatedSession(httpRequest, user.getId(), false);
        }

        return toResponse(userRepository.save(user));
    }

    @Transactional
    public AuthNoticeDto deleteAccount(
            DeleteAccountRequestDto request,
            HttpSession session,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse
    ) {
        // \uBAA8\uBC14\uC77C\uC740 \uC138\uC158 \uC5C6\uC774 \uC561\uC138\uC2A4 \uD1A0\uD070\uC73C\uB85C \uB85C\uADF8\uC778\uD558\uBBC0\uB85C \uD1A0\uD070 \uC0AC\uC6A9\uC790\uB3C4 \uD568\uAED8 \uD655\uC778\uD55C\uB2E4.
        Long userId = getCurrentUserIdOrNull(httpRequest, session);
        if (userId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "\uB85C\uADF8\uC778\uC774 \uD544\uC694\uD574\uC694.");
        }

        UserEntity user = findUserEntity(userId);
        String confirmationText = request.confirmationText() == null ? "" : request.confirmationText().trim();
        if (!"탈퇴".equals(confirmationText)) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "ACCOUNT_DELETE_CONFIRMATION_REQUIRED",
                    "회원 탈퇴를 진행하려면 확인 문구에 '탈퇴'를 입력해 주세요."
            );
        }

        if (user.getSocialProvider() == null || user.getSocialProvider().isBlank()) {
            if (request.currentPassword() == null || request.currentPassword().isBlank()) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "CURRENT_PASSWORD_REQUIRED",
                        "회원 탈퇴를 진행하려면 현재 비밀번호를 입력해 주세요."
                );
            }

            if (!passwordEncoder.matches(request.currentPassword().trim(), user.getPasswordHash())) {
                throw new ApiException(
                        HttpStatus.BAD_REQUEST,
                        "INVALID_CURRENT_PASSWORD",
                        "현재 비밀번호가 올바르지 않아요."
                );
            }
        }

        // Apple 로그인 계정은 앱이 Apple 재인증 코드를 보내면 Apple 토큰부터 해지한다. 해지에 실패하면 탈퇴하지 않는다.
        // 코드가 없으면(예전 앱, Apple 로그인이 없는 기기) 지금처럼 해지 없이 탈퇴한다.
        if ("APPLE".equalsIgnoreCase(user.getSocialProvider())
                && request.appleAuthorizationCode() != null
                && !request.appleAuthorizationCode().isBlank()) {
            appleTokenRevocationService.revokeWithAuthorizationCode(request.appleAuthorizationCode().trim());
        }

        accountDataPurgeService.purgeUserData(userId);
        userRepository.delete(user);

        rememberLoginService.clearRememberedLogin(httpRequest, httpResponse);
        session.invalidate();

        return new AuthNoticeDto(user.getEmail(), "회원 탈퇴가 완료되었어요.");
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

    public UserEntity findUserEntity(Long userId) {
        return userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "사용자 정보를 찾을 수 없어요."));
    }

    @Transactional
    public UserEntity loadUserForTokenIssue(Long userId, ClientPlatform platform) {
        UserEntity user = findUserEntity(userId);
        user.updateLastClientPlatform(platform);
        return user;
    }

    public AuthResponseDto toAuthResponse(UserEntity user) {
        return toResponse(user);
    }

    public void requireAdmin(HttpSession session) {
        Long userId = getCurrentUserId(session);
        if (userId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "\uB85C\uADF8\uC778\uC774 \uD544\uC694\uD574\uC694.");
        }

        UserEntity user = findUserEntity(userId);
        if (!isAdminUser(user)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "관리자 권한이 필요해요.");
        }
    }

    public void requireAdmin(HttpServletRequest request, HttpSession session) {
        Long userId = getCurrentUserIdOrNull(request, session);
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

    public void startNaverLogin(
            String returnTo,
            boolean rememberMe,
            String appRedirect,
            String mobileState,
            HttpSession session,
            HttpServletResponse response
    ) throws IOException {
        if (!naverOAuthService.isConfigured()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "NAVER_LOGIN_NOT_CONFIGURED", "네이버 로그인이 아직 설정되지 않았어요.");
        }

        String state = UUID.randomUUID().toString();
        session.setAttribute(SESSION_NAVER_STATE, state);
        session.setAttribute(SESSION_NAVER_RETURN_TO, normalizeReturnTo(returnTo));
        session.setAttribute(SESSION_NAVER_REMEMBER_ME, rememberMe);
        session.setAttribute(SESSION_NAVER_APP_REDIRECT, normalizeAppRedirectUri(appRedirect));
        session.setAttribute(SESSION_NAVER_MOBILE_STATE, normalizeMobileState(mobileState));

        response.sendRedirect(naverOAuthService.buildAuthorizationUrl(state));
    }

    public void finishNaverLogin(
            String code,
            String state,
            HttpSession session,
            HttpServletRequest request,
            HttpServletResponse response
    ) throws IOException {
        String expectedState = (String) session.getAttribute(SESSION_NAVER_STATE);
        String returnTo = (String) session.getAttribute(SESSION_NAVER_RETURN_TO);
        boolean rememberMe = Boolean.TRUE.equals(session.getAttribute(SESSION_NAVER_REMEMBER_ME));
        String appRedirect = (String) session.getAttribute(SESSION_NAVER_APP_REDIRECT);
        String mobileState = (String) session.getAttribute(SESSION_NAVER_MOBILE_STATE);

        session.removeAttribute(SESSION_NAVER_STATE);
        session.removeAttribute(SESSION_NAVER_RETURN_TO);
        session.removeAttribute(SESSION_NAVER_REMEMBER_ME);
        session.removeAttribute(SESSION_NAVER_APP_REDIRECT);
        session.removeAttribute(SESSION_NAVER_MOBILE_STATE);

        if (expectedState == null || !expectedState.equals(state)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_SOCIAL_STATE", "소셜 로그인 상태 검증에 실패했어요.");
        }

        NaverOAuthService.NaverUserProfile profile = naverOAuthService.fetchUserProfile(code, state);
        finishSocialLogin(
                "NAVER",
                profile.providerUserId(),
                profile.email(),
                profile.displayName(),
                appRedirect,
                mobileState,
                returnTo,
                rememberMe,
                session,
                request,
                response
        );
    }

    public void startGoogleLogin(
            String returnTo,
            boolean rememberMe,
            String appRedirect,
            String mobileState,
            HttpSession session,
            HttpServletResponse response
    ) throws IOException {
        if (!googleOAuthService.isConfigured()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "GOOGLE_LOGIN_NOT_CONFIGURED", "구글 로그인이 아직 설정되지 않았어요.");
        }

        String state = UUID.randomUUID().toString();
        session.setAttribute(SESSION_GOOGLE_STATE, state);
        session.setAttribute(SESSION_GOOGLE_RETURN_TO, normalizeReturnTo(returnTo));
        session.setAttribute(SESSION_GOOGLE_REMEMBER_ME, rememberMe);
        session.setAttribute(SESSION_GOOGLE_APP_REDIRECT, normalizeAppRedirectUri(appRedirect));
        session.setAttribute(SESSION_GOOGLE_MOBILE_STATE, normalizeMobileState(mobileState));

        response.sendRedirect(googleOAuthService.buildAuthorizationUrl(state));
    }

    public void finishGoogleLogin(
            String code,
            String state,
            HttpSession session,
            HttpServletRequest request,
            HttpServletResponse response
    ) throws IOException {
        String expectedState = (String) session.getAttribute(SESSION_GOOGLE_STATE);
        String returnTo = (String) session.getAttribute(SESSION_GOOGLE_RETURN_TO);
        boolean rememberMe = Boolean.TRUE.equals(session.getAttribute(SESSION_GOOGLE_REMEMBER_ME));
        String appRedirect = (String) session.getAttribute(SESSION_GOOGLE_APP_REDIRECT);
        String mobileState = (String) session.getAttribute(SESSION_GOOGLE_MOBILE_STATE);

        session.removeAttribute(SESSION_GOOGLE_STATE);
        session.removeAttribute(SESSION_GOOGLE_RETURN_TO);
        session.removeAttribute(SESSION_GOOGLE_REMEMBER_ME);
        session.removeAttribute(SESSION_GOOGLE_APP_REDIRECT);
        session.removeAttribute(SESSION_GOOGLE_MOBILE_STATE);

        if (expectedState == null || !expectedState.equals(state)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_SOCIAL_STATE", "소셜 로그인 상태 검증에 실패했어요.");
        }

        GoogleOAuthService.GoogleUserProfile profile = googleOAuthService.fetchUserProfile(code);
        finishSocialLogin(
                "GOOGLE",
                profile.providerUserId(),
                profile.email(),
                profile.displayName(),
                appRedirect,
                mobileState,
                returnTo,
                rememberMe,
                session,
                request,
                response
        );
    }

    public void startKakaoLogin(
            String returnTo,
            boolean rememberMe,
            String appRedirect,
            String mobileState,
            HttpSession session,
            HttpServletResponse response
    ) throws IOException {
        if (!kakaoOAuthService.isConfigured()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "KAKAO_LOGIN_NOT_CONFIGURED", "카카오 로그인이 아직 설정되지 않았어요.");
        }

        String state = UUID.randomUUID().toString();
        session.setAttribute(SESSION_KAKAO_STATE, state);
        session.setAttribute(SESSION_KAKAO_RETURN_TO, normalizeReturnTo(returnTo));
        session.setAttribute(SESSION_KAKAO_REMEMBER_ME, rememberMe);
        session.setAttribute(SESSION_KAKAO_APP_REDIRECT, normalizeAppRedirectUri(appRedirect));
        session.setAttribute(SESSION_KAKAO_MOBILE_STATE, normalizeMobileState(mobileState));

        response.sendRedirect(kakaoOAuthService.buildAuthorizationUrl(state));
    }

    public void finishKakaoLogin(
            String code,
            String state,
            HttpSession session,
            HttpServletRequest request,
            HttpServletResponse response
    ) throws IOException {
        String expectedState = (String) session.getAttribute(SESSION_KAKAO_STATE);
        String returnTo = (String) session.getAttribute(SESSION_KAKAO_RETURN_TO);
        boolean rememberMe = Boolean.TRUE.equals(session.getAttribute(SESSION_KAKAO_REMEMBER_ME));
        String appRedirect = (String) session.getAttribute(SESSION_KAKAO_APP_REDIRECT);
        String mobileState = (String) session.getAttribute(SESSION_KAKAO_MOBILE_STATE);

        session.removeAttribute(SESSION_KAKAO_STATE);
        session.removeAttribute(SESSION_KAKAO_RETURN_TO);
        session.removeAttribute(SESSION_KAKAO_REMEMBER_ME);
        session.removeAttribute(SESSION_KAKAO_APP_REDIRECT);
        session.removeAttribute(SESSION_KAKAO_MOBILE_STATE);

        if (expectedState == null || !expectedState.equals(state)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_SOCIAL_STATE", "소셜 로그인 상태 검증에 실패했어요.");
        }

        KakaoOAuthService.KakaoUserProfile profile = kakaoOAuthService.fetchUserProfile(code);
        finishSocialLogin(
                "KAKAO",
                profile.providerUserId(),
                profile.email(),
                profile.displayName(),
                appRedirect,
                mobileState,
                returnTo,
                rememberMe,
                session,
                request,
                response
        );
    }

    private void finishSocialLogin(
            String provider,
            String providerUserId,
            String email,
            String providerDisplayName,
            String appRedirect,
            String mobileState,
            String returnTo,
            boolean rememberMe,
            HttpSession session,
            HttpServletRequest request,
            HttpServletResponse response
    ) throws IOException {
        Optional<UserEntity> existingUser = findSocialUser(provider, providerUserId);
        if (existingUser.isPresent()) {
            UserEntity user = updateSocialUser(existingUser.get(), provider, providerUserId);
            if (appRedirect != null && !appRedirect.isBlank()) {
                recordSuccessfulLogin(user, ClientPlatform.detect(request));
                String mobileAuthCode = mobileSocialAuthCodeService.issue(user.getId());
                response.sendRedirect(buildMobileSocialRedirectUri(appRedirect, mobileAuthCode, mobileState));
                return;
            }

            completeLogin(user, session, request, response, rememberMe);
            response.sendRedirect(frontendBaseUrl + normalizeReturnTo(returnTo));
            return;
        }

        String signupToken = pendingSocialRegistrationService.issue(new PendingSocialRegistrationSession(
                provider,
                providerUserId,
                email,
                providerDisplayName,
                normalizeReturnTo(returnTo),
                rememberMe
        ));

        if (appRedirect != null && !appRedirect.isBlank()) {
            response.sendRedirect(buildMobileSocialSignupRedirectUri(appRedirect, signupToken, provider, mobileState));
            return;
        }

        response.sendRedirect(buildWebSocialSignupRedirectUri(signupToken, returnTo));
    }

    private String buildMobileSocialRedirectUri(String appRedirect, String code, String mobileState) {
        UriComponentsBuilder builder = UriComponentsBuilder.fromUriString(appRedirect)
                .replaceQueryParam("code")
                .replaceQueryParam("state")
                .queryParam("code", code)
                .queryParamIfPresent("state", Optional.ofNullable(mobileState));
        return builder.build(true).toUriString();
    }

    private String buildMobileSocialSignupRedirectUri(String appRedirect, String token, String provider, String mobileState) {
        UriComponentsBuilder builder = UriComponentsBuilder.fromUriString(appRedirect)
                .replaceQueryParam("code")
                .replaceQueryParam("signupToken")
                .replaceQueryParam("provider")
                .replaceQueryParam("state")
                .queryParam("signupToken", token)
                .queryParam("provider", provider.toLowerCase(Locale.ROOT))
                .queryParamIfPresent("state", Optional.ofNullable(mobileState));
        return builder.build(true).toUriString();
    }

    private String buildWebSocialSignupRedirectUri(String token, String returnTo) {
        return UriComponentsBuilder.fromUriString(frontendBaseUrl + "/social-signup")
                .queryParam("token", token)
                .queryParam("returnTo", "{returnTo}")
                .encode()
                .buildAndExpand(normalizeReturnTo(returnTo))
                .toUriString();
    }

    private Optional<UserEntity> findSocialUser(String provider, String providerUserId) {
        return userRepository.findBySocialProviderAndSocialProviderUserId(provider, providerUserId);
    }

    private UserEntity updateSocialUser(
            UserEntity existing,
            String provider,
            String providerUserId
    ) {
        existing.linkSocialAccount(provider, providerUserId);
        if (!existing.isEmailVerified()) {
            existing.markEmailVerified();
        }
        return userRepository.save(existing);
    }

    private UserEntity createSocialUser(
            String provider,
            String providerUserId,
            String email,
            String displayName
    ) {
        String resolvedDisplayName = (displayName == null || displayName.isBlank())
                ? "writeLoop user"
                : displayName.trim();

        UserEntity user = new UserEntity(
                email,
                passwordEncoder.encode(UUID.randomUUID().toString()),
                resolvedDisplayName
        );
        user.linkSocialAccount(provider, providerUserId);
        user.markEmailVerified();
        return userRepository.save(user);
    }

    private String normalizeProviderUserId(String providerUserId) {
        if (providerUserId == null || providerUserId.isBlank()) {
            throw new ApiException(
                    HttpStatus.UNAUTHORIZED,
                    "INVALID_SOCIAL_PROVIDER_USER_ID",
                    "소셜 로그인 사용자 정보를 확인하지 못했어요."
            );
        }
        return providerUserId.trim();
    }

    public UserEntity authenticateLocalUser(LoginRequestDto request) {
        String email = normalizeEmail(request.email());
        String password = normalizePassword(request.password());

        UserEntity user = userRepository.findByEmail(email)
                .orElseThrow(() -> new ApiException(
                        HttpStatus.UNAUTHORIZED,
                        "INVALID_CREDENTIALS",
                        "이메일 또는 비밀번호가 올바르지 않아요."
                ));

        if (!user.isEmailVerified()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "EMAIL_NOT_VERIFIED", "이메일 인증을 먼저 완료해 주세요.");
        }

        if (!passwordEncoder.matches(password, user.getPasswordHash())) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS", "이메일 또는 비밀번호가 올바르지 않아요.");
        }

        return user;
    }

    private String resolveSocialSignupEmail(PendingSocialRegistrationSession pending) {
        if (pending != null && pending.email() != null && !pending.email().isBlank()) {
            String normalizedEmail = normalizeEmail(pending.email());
            if (!userRepository.existsByEmail(normalizedEmail)) {
                return normalizedEmail;
            }
        }

        return normalizeSocialEmail(
                pending == null ? null : pending.provider(),
                pending == null ? null : pending.providerUserId()
        );
    }

    private String resolveAppleSignupEmail(String email, String providerUserId) {
        if (email != null && !email.isBlank()) {
            String normalizedEmail = normalizeEmail(email);
            if (!userRepository.existsByEmail(normalizedEmail)) {
                return normalizedEmail;
            }
        }

        String syntheticEmail = normalizeSocialEmail("apple", providerUserId);
        if (!userRepository.existsByEmail(syntheticEmail)) {
            return syntheticEmail;
        }

        return normalizeSocialEmail("apple", providerUserId + "-" + UUID.randomUUID());
    }

    private String resolveUniqueSocialDisplayName(String providerDisplayName) {
        String base = providerDisplayName == null ? "" : providerDisplayName.trim();
        if (base.length() < 2) {
            base = "Apple user";
        }
        base = truncateDisplayName(base);

        if (!userRepository.existsByDisplayNameIgnoreCase(base)) {
            return base;
        }

        for (int attempt = 0; attempt < 20; attempt += 1) {
            String suffix = " " + RANDOM.nextInt(1000, 10000);
            String candidate = truncateDisplayName(base, suffix.length()) + suffix;
            if (!userRepository.existsByDisplayNameIgnoreCase(candidate)) {
                return candidate;
            }
        }

        return truncateDisplayName("Apple user " + UUID.randomUUID().toString().substring(0, 8));
    }

    private String truncateDisplayName(String value) {
        return truncateDisplayName(value, 0);
    }

    private String truncateDisplayName(String value, int reservedChars) {
        int maxLength = Math.max(2, 80 - Math.max(0, reservedChars));
        String trimmed = value == null ? "" : value.trim();
        if (trimmed.length() <= maxLength) {
            return trimmed;
        }
        return trimmed.substring(0, maxLength).trim();
    }

    private String normalizeSocialEmail(String provider, String providerUserId) {
        String normalizedProvider = provider == null || provider.isBlank()
                ? "social"
                : provider.trim().toLowerCase(Locale.ROOT);
        String normalizedProviderUserId = providerUserId == null || providerUserId.isBlank()
                ? UUID.randomUUID().toString()
                : providerUserId.trim().toLowerCase(Locale.ROOT);
        String localPart = ("social+" + normalizedProvider + "-" + normalizedProviderUserId)
                .replaceAll("[^a-z0-9+._-]", "");

        return localPart + "@writeloop.local";
    }

    private void completeLogin(
            UserEntity user,
            HttpSession session,
            HttpServletRequest request,
            HttpServletResponse response,
            boolean rememberMe
    ) {
        recordSuccessfulLogin(user, ClientPlatform.detect(request));
        refreshAuthenticatedSession(request, user.getId(), true);

        if (rememberMe) {
            rememberLoginService.rememberUser(user.getId(), response);
        } else {
            rememberLoginService.clearRememberedLogin(request, response);
        }
    }

    public void recordSuccessfulLogin(UserEntity user) {
        recordSuccessfulLogin(user, ClientPlatform.UNKNOWN);
    }

    public void recordSuccessfulLogin(UserEntity user, ClientPlatform platform) {
        user.updateLastClientPlatform(platform);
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

    private String normalizeEmail(String email) {
        if (email == null || email.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "이메일을 입력해 주세요.");
        }
        return email.trim().toLowerCase(Locale.ROOT);
    }

    private String normalizePassword(String password) {
        if (password == null || password.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "비밀번호를 입력해 주세요.");
        }
        String trimmed = password.trim();
        if (trimmed.length() < 8) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "비밀번호는 8자 이상이어야 해요.");
        }
        return trimmed;
    }

    private String normalizeDisplayName(String displayName) {
        if (displayName == null || displayName.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "표시 이름을 입력해 주세요.");
        }
        String trimmed = displayName.trim();
        if (trimmed.length() < 2) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "표시 이름은 2자 이상이어야 해요.");
        }
        return trimmed;
    }

    private void ensureDisplayNameAvailable(String displayName, Long currentUserId) {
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

    private String resolveSuggestedDisplayName(String providerDisplayName) {
        if (providerDisplayName == null || providerDisplayName.isBlank()) {
            return "";
        }

        return providerDisplayName.trim();
    }

    private String normalizeVerificationCode(String code) {
        if (code == null || code.isBlank()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VERIFICATION_CODE_REQUIRED", "인증 코드를 입력해 주세요.");
        }
        String trimmed = code.trim();
        if (trimmed.length() != 6) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_VERIFICATION_CODE", "인증 코드는 6자리여야 해요.");
        }
        return trimmed;
    }

    private String normalizeReturnTo(String returnTo) {
        if (returnTo == null || !returnTo.startsWith("/") || returnTo.startsWith("//")
                || returnTo.contains("\\") || returnTo.chars().anyMatch(Character::isISOControl)) {
            return "/";
        }
        try {
            URI uri = new URI(returnTo);
            if (uri.isAbsolute() || uri.getRawAuthority() != null || uri.getHost() != null || uri.getUserInfo() != null) {
                return "/";
            }
        } catch (URISyntaxException e) {
            return "/";
        }
        return returnTo;
    }

    private String normalizeAppRedirectUri(String appRedirect) {
        if (appRedirect == null || appRedirect.isBlank()) {
            return null;
        }

        String trimmed = appRedirect.trim();
        boolean allowed = Arrays.stream(mobileRedirectPrefixes.split(","))
                .map(String::trim)
                .filter(value -> !value.isBlank())
                .anyMatch(trimmed::startsWith);

        if (!allowed) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "INVALID_APP_REDIRECT",
                    "앱 로그인으로 돌아갈 주소가 올바르지 않아요."
            );
        }

        return trimmed;
    }

    private String normalizeMobileState(String mobileState) {
        if (mobileState == null || mobileState.isBlank()) {
            return null;
        }

        String trimmed = mobileState.trim();
        if (trimmed.length() < 16 || trimmed.length() > 128 || !trimmed.matches("[A-Za-z0-9._~-]+")) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "INVALID_MOBILE_STATE",
                    "앱 로그인 상태값이 올바르지 않아요."
            );
        }

        return trimmed;
    }

    private String defaultPendingDisplayName(String email) {
        String localPart = email == null ? "" : email.split("@", 2)[0].trim();
        if (localPart.length() >= 2) {
            return localPart;
        }
        return "writeLoop user";
    }

    private PasswordResetAvailabilityDto buildPasswordResetAvailability(String email) {
        return new PasswordResetAvailabilityDto(
                email,
                true,
                PASSWORD_RESET_GENERIC_NOTICE_MESSAGE
        );
    }

    private AuthNoticeDto buildPasswordResetCodeNotice(String email) {
        return new AuthNoticeDto(
                email,
                PASSWORD_RESET_GENERIC_NOTICE_MESSAGE
        );
    }

    private Optional<UserEntity> findPasswordResetEligibleUser(String email) {
        return userRepository.findByEmail(email)
                .filter(UserEntity::isEmailVerified)
                .filter(user -> user.getSocialProvider() == null || user.getSocialProvider().isBlank());
    }

    private ApiException invalidPasswordResetCodeException() {
        return new ApiException(
                HttpStatus.BAD_REQUEST,
                "INVALID_PASSWORD_RESET_CODE",
                "재설정 코드가 올바르지 않아요."
        );
    }

    private PasswordResetTokenEntity findValidPasswordResetToken(String email, String code) {
        Optional<PasswordResetTokenEntity> token = passwordResetTokenRepository
                .findFirstByEmailAndResetCodeAndUsedAtIsNullOrderByCreatedAtDesc(email, code);
        if (token.isPresent()) {
            return token.get();
        }
        List<PasswordResetTokenEntity> activeTokens = passwordResetTokenRepository.findAllByEmailAndUsedAtIsNull(email);
        Long latestTokenId = activeTokens.stream()
                .map(PasswordResetTokenEntity::getId)
                .filter(Objects::nonNull)
                .max(Long::compare)
                .orElse(null);
        recordVerificationCodeFailure("password-reset", latestTokenId, () -> markTokensUsed(activeTokens));
        throw new ApiException(
                HttpStatus.BAD_REQUEST,
                "INVALID_PASSWORD_RESET_CODE",
                "재설정 코드가 올바르지 않아요."
        );
    }

    private EmailVerificationTokenEntity findEmailVerificationToken(String email, String code, String invalidMessage) {
        Optional<EmailVerificationTokenEntity> token = emailVerificationTokenRepository
                .findFirstByEmailAndVerificationCodeAndUsedAtIsNullOrderByCreatedAtDesc(email, code);
        if (token.isPresent()) {
            return token.get();
        }
        Long latestTokenId = emailVerificationTokenRepository
                .findTopByEmailAndUsedAtIsNullOrderByCreatedAtDesc(email)
                .map(EmailVerificationTokenEntity::getId)
                .orElse(null);
        recordVerificationCodeFailure("email", latestTokenId, () -> invalidateEmailVerificationCodes(email));
        throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_VERIFICATION_CODE", invalidMessage);
    }

    // 틀린 횟수는 가장 최근에 발급한 코드 단위로 센다. 새 코드를 받으면 횟수도 새로 시작한다.
    private void recordVerificationCodeFailure(String purpose, Long latestTokenId, Runnable invalidateActiveCodes) {
        if (latestTokenId == null) {
            return;
        }
        RequestRateLimiter.RateLimitDecision decision = requestRateLimiter.tryConsume(
                "verification-code-failure:" + purpose,
                String.valueOf(latestTokenId),
                MAX_VERIFICATION_CODE_FAILURES,
                VERIFICATION_CODE_TTL.plusMinutes(1)
        );
        if (!decision.allowed()) {
            invalidateActiveCodes.run();
            throw new ApiException(
                    HttpStatus.TOO_MANY_REQUESTS,
                    "VERIFICATION_CODE_ATTEMPTS_EXCEEDED",
                    "인증 코드를 여러 번 틀렸어요. 새 코드를 받아 주세요."
            );
        }
    }

    private void invalidateEmailVerificationCodes(String email) {
        List<EmailVerificationTokenEntity> activeTokens = emailVerificationTokenRepository.findAllByEmailAndUsedAtIsNull(email);
        if (activeTokens.isEmpty()) {
            return;
        }
        activeTokens.forEach(EmailVerificationTokenEntity::markUsed);
        emailVerificationTokenRepository.saveAll(activeTokens);
    }

    private void markTokensUsed(List<PasswordResetTokenEntity> activeTokens) {
        if (activeTokens.isEmpty()) {
            return;
        }
        activeTokens.forEach(PasswordResetTokenEntity::markUsed);
        passwordResetTokenRepository.saveAll(activeTokens);
    }

    private void issuePasswordResetCode(UserEntity user) {
        var existingTokens = passwordResetTokenRepository.findAllByEmailAndUsedAtIsNull(user.getEmail());
        for (PasswordResetTokenEntity existingToken : existingTokens) {
            existingToken.markUsed();
        }

        String code = generateVerificationCode();
        PasswordResetTokenEntity token = new PasswordResetTokenEntity(
                user.getId(),
                user.getEmail(),
                code,
                Instant.now().plus(VERIFICATION_CODE_TTL)
        );

        if (!existingTokens.isEmpty()) {
            passwordResetTokenRepository.saveAll(existingTokens);
        }
        passwordResetTokenRepository.save(token);
        verificationMailService.sendPasswordResetCode(user.getEmail(), code);
    }

    private void issueVerificationCode(UserEntity user) {
        // 예전 코드가 살아 있으면 맞힐 수 있는 코드가 여러 개가 되므로, 새 코드를 보내기 전에 무효로 만든다.
        invalidateEmailVerificationCodes(user.getEmail());
        String code = generateVerificationCode();
        EmailVerificationTokenEntity token = new EmailVerificationTokenEntity(
                user.getId(),
                user.getEmail(),
                code,
                Instant.now().plus(VERIFICATION_CODE_TTL)
        );
        emailVerificationTokenRepository.save(token);
        verificationMailService.sendVerificationCode(user.getEmail(), code);
    }

    private String generateVerificationCode() {
        return String.format("%06d", RANDOM.nextInt(0, 1_000_000));
    }

    private AuthResponseDto toResponse(UserEntity user) {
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
