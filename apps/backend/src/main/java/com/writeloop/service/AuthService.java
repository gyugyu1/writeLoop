package com.writeloop.service;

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
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;

@Service
@RequiredArgsConstructor
public class AuthService {

    public static final String SESSION_USER_ID = AuthSessionResolver.SESSION_USER_ID;
    public static final String REQUEST_USER_ID_ATTRIBUTE = AuthSessionResolver.REQUEST_USER_ID_ATTRIBUTE;

    private static final Duration VERIFICATION_CODE_TTL = Duration.ofMinutes(3);
    // 인증 코드는 6자리라 틀린 횟수를 세지 않으면 계속 추측해서 맞힐 수 있다.
    // 발급한 코드 하나당 5번까지 틀릴 수 있고, 6번째로 틀리면 그 이메일의 남은 코드를 모두 무효로 만든다.
    private static final int MAX_VERIFICATION_CODE_FAILURES = 5;
    private static final String PASSWORD_RESET_GENERIC_NOTICE_MESSAGE = "입력한 이메일로 계정이 확인되면 비밀번호 재설정 코드를 보내드릴게요.";

    private final UserRepository userRepository;
    private final EmailVerificationTokenRepository emailVerificationTokenRepository;
    private final PasswordResetTokenRepository passwordResetTokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final VerificationMailService verificationMailService;
    private final RequestRateLimiter requestRateLimiter;
    private final AuthSessionResolver authSessionResolver;
    private final AuthUserProfileService authUserProfileService;
    private final SocialLoginService socialLoginService;
    private final AccountDeletionService accountDeletionService;

    public AuthNoticeDto register(RegisterRequestDto request) {
        String email = authUserProfileService.normalizeEmail(request.email());
        String password = authUserProfileService.normalizePassword(request.password());
        String displayName = authUserProfileService.normalizeDisplayName(request.displayName());

        if (userRepository.existsByEmail(email)) {
            throw new ApiException(HttpStatus.CONFLICT, "EMAIL_ALREADY_EXISTS", "이미 가입된 이메일이에요.");
        }

        authUserProfileService.ensureDisplayNameAvailable(displayName, null);

        UserEntity user = userRepository.save(new UserEntity(
                email,
                passwordEncoder.encode(password),
                displayName
        ));

        issueVerificationCode(user);
        return new AuthNoticeDto(
                user.getEmail(),
                "인증 코드를 이메일로 보냈어요. 코드를 입력하면 바로 로그인할 수 있어요."
        );
    }

    public AuthNoticeDto sendRegistrationCode(SendRegistrationCodeRequestDto request) {
        String email = authUserProfileService.normalizeEmail(request.email());

        UserEntity user = userRepository.findByEmail(email)
                .map(existing -> {
                    if (existing.isEmailVerified()) {
                        throw new ApiException(HttpStatus.CONFLICT, "EMAIL_ALREADY_EXISTS", "이미 가입된 이메일이에요.");
                    }
                    return existing;
                })
                .orElseGet(() -> userRepository.save(new UserEntity(
                        email,
                        passwordEncoder.encode(UUID.randomUUID().toString()),
                        defaultPendingDisplayName(email)
                )));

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
        String email = authUserProfileService.normalizeEmail(request.email());
        String code = normalizeVerificationCode(request.code());
        String password = authUserProfileService.normalizePassword(request.password());
        String displayName = authUserProfileService.normalizeDisplayName(request.displayName());

        UserEntity user = userRepository.findByEmail(email)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "가입 중인 사용자를 찾을 수 없어요."));

        if (user.isEmailVerified()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "EMAIL_ALREADY_VERIFIED", "이미 이메일 인증이 완료된 계정이에요.");
        }

        EmailVerificationTokenEntity token = findEmailVerificationToken(email, code, "인증코드가 올바르지 않아요.");

        if (token.isExpired()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VERIFICATION_CODE_EXPIRED", "인증코드가 만료됐어요. 다시 받아 주세요.");
        }

        authUserProfileService.ensureDisplayNameAvailable(displayName, user.getId());
        user.completeLocalRegistration(passwordEncoder.encode(password), displayName);
        user.markEmailVerified();
        userRepository.save(user);

        token.markUsed();
        emailVerificationTokenRepository.save(token);

        authSessionResolver.completeLogin(user, httpRequest, httpResponse, false);
        return authUserProfileService.toAuthResponse(user);
    }

    public AuthResponseDto login(
            LoginRequestDto request,
            HttpSession session,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse
    ) {
        String email = authUserProfileService.normalizeEmail(request.email());
        String password = authUserProfileService.normalizePassword(request.password());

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

        authSessionResolver.completeLogin(user, httpRequest, httpResponse, Boolean.TRUE.equals(request.rememberMe()));
        return authUserProfileService.toAuthResponse(user);
    }

    public AuthResponseDto verifyEmail(
            VerifyEmailRequestDto request,
            HttpSession session,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse
    ) {
        String email = authUserProfileService.normalizeEmail(request.email());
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

        authSessionResolver.completeLogin(user, httpRequest, httpResponse, false);
        return authUserProfileService.toAuthResponse(user);
    }

    public AuthNoticeDto resendVerificationEmail(ResendVerificationRequestDto request) {
        String email = authUserProfileService.normalizeEmail(request.email());
        UserEntity user = userRepository.findByEmail(email)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "가입한 사용자를 찾을 수 없어요."));

        if (user.isEmailVerified()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "EMAIL_ALREADY_VERIFIED", "이미 이메일 인증이 완료된 계정이에요.");
        }

        issueVerificationCode(user);
        return new AuthNoticeDto(user.getEmail(), "인증 코드를 다시 보냈어요.");
    }

    public PasswordResetAvailabilityDto checkPasswordResetEmail(SendPasswordResetCodeRequestDto request) {
        String email = authUserProfileService.normalizeEmail(request.email());
        return buildPasswordResetAvailability(email);
    }

    public AuthNoticeDto sendPasswordResetCode(SendPasswordResetCodeRequestDto request) {
        String email = authUserProfileService.normalizeEmail(request.email());
        findPasswordResetEligibleUser(email).ifPresent(this::issuePasswordResetCode);
        return buildPasswordResetCodeNotice(email);
    }

    public AuthNoticeDto verifyPasswordResetCode(VerifyPasswordResetCodeRequestDto request) {
        String email = authUserProfileService.normalizeEmail(request.email());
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
        String email = authUserProfileService.normalizeEmail(request.email());
        String code = normalizeVerificationCode(request.code());
        String newPassword = authUserProfileService.normalizePassword(request.newPassword());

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
        authSessionResolver.revokePersistentLoginState(user.getId());

        return new AuthNoticeDto(
                user.getEmail(),
                "비밀번호를 재설정했어요. 새 비밀번호로 로그인해 주세요."
        );
    }

    public void logout(HttpSession session, HttpServletRequest request, HttpServletResponse response) {
        authSessionResolver.logout(session, request, response);
    }

    public AuthResponseDto getCurrentUser(HttpServletRequest request) {
        return authUserProfileService.getCurrentUser(request);
    }

    public AuthResponseDto getCurrentUser(HttpSession session) {
        return authUserProfileService.getCurrentUser(session);
    }

    public PendingSocialRegistrationDto getPendingSocialRegistration(String token) {
        return socialLoginService.getPendingSocialRegistration(token);
    }

    public AuthResponseDto completeSocialRegistration(
            CompleteSocialRegistrationRequestDto request,
            HttpSession session,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse
    ) {
        return socialLoginService.completeSocialRegistration(request, session, httpRequest, httpResponse);
    }

    public UserEntity completeSocialRegistration(CompleteSocialRegistrationRequestDto request) {
        return socialLoginService.completeSocialRegistration(request);
    }

    public UserEntity authenticateAppleUser(String providerUserId, String email, String providerDisplayName) {
        return socialLoginService.authenticateAppleUser(providerUserId, email, providerDisplayName);
    }

    public AuthResponseDto updateProfile(
            UpdateProfileRequestDto request,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse
    ) {
        return authUserProfileService.updateProfile(request, httpRequest, httpResponse);
    }

    public AuthResponseDto updateProfile(UpdateProfileRequestDto request, HttpSession session) {
        return authUserProfileService.updateProfile(request, session);
    }

    public AuthNoticeDto deleteAccount(
            DeleteAccountRequestDto request,
            HttpSession session,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse
    ) {
        return accountDeletionService.deleteAccount(request, session, httpRequest, httpResponse);
    }

    public Long getCurrentUserIdOrNull(HttpSession session) {
        return authSessionResolver.getCurrentUserIdOrNull(session);
    }

    public Long getCurrentUserIdOrNull(HttpServletRequest request, HttpSession session) {
        return authSessionResolver.getCurrentUserIdOrNull(request, session);
    }

    public Long getCurrentUserIdOrNull(HttpServletRequest request) {
        return authSessionResolver.getCurrentUserIdOrNull(request);
    }

    public UserEntity findUserEntity(Long userId) {
        return authUserProfileService.findUserEntity(userId);
    }

    public AuthResponseDto toAuthResponse(UserEntity user) {
        return authUserProfileService.toAuthResponse(user);
    }

    public void requireAdmin(HttpSession session) {
        authUserProfileService.requireAdmin(session);
    }

    public void requireAdmin(HttpServletRequest request, HttpSession session) {
        authUserProfileService.requireAdmin(request, session);
    }

    public boolean isAdminUser(UserEntity user) {
        return authUserProfileService.isAdminUser(user);
    }

    public void startNaverLogin(
            String returnTo,
            boolean rememberMe,
            String appRedirect,
            String mobileState,
            HttpSession session,
            HttpServletResponse response
    ) throws IOException {
        socialLoginService.startNaverLogin(returnTo, rememberMe, appRedirect, mobileState, session, response);
    }

    public void finishNaverLogin(
            String code,
            String state,
            HttpSession session,
            HttpServletRequest request,
            HttpServletResponse response
    ) throws IOException {
        socialLoginService.finishNaverLogin(code, state, session, request, response);
    }

    public void startGoogleLogin(
            String returnTo,
            boolean rememberMe,
            String appRedirect,
            String mobileState,
            HttpSession session,
            HttpServletResponse response
    ) throws IOException {
        socialLoginService.startGoogleLogin(returnTo, rememberMe, appRedirect, mobileState, session, response);
    }

    public void finishGoogleLogin(
            String code,
            String state,
            HttpSession session,
            HttpServletRequest request,
            HttpServletResponse response
    ) throws IOException {
        socialLoginService.finishGoogleLogin(code, state, session, request, response);
    }

    public void startKakaoLogin(
            String returnTo,
            boolean rememberMe,
            String appRedirect,
            String mobileState,
            HttpSession session,
            HttpServletResponse response
    ) throws IOException {
        socialLoginService.startKakaoLogin(returnTo, rememberMe, appRedirect, mobileState, session, response);
    }

    public void finishKakaoLogin(
            String code,
            String state,
            HttpSession session,
            HttpServletRequest request,
            HttpServletResponse response
    ) throws IOException {
        socialLoginService.finishKakaoLogin(code, state, session, request, response);
    }

    public UserEntity authenticateLocalUser(LoginRequestDto request) {
        String email = authUserProfileService.normalizeEmail(request.email());
        String password = authUserProfileService.normalizePassword(request.password());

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

    public void recordSuccessfulLogin(UserEntity user) {
        authSessionResolver.recordSuccessfulLogin(user);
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
        return String.format("%06d", ThreadLocalRandom.current().nextInt(0, 1_000_000));
    }
}
