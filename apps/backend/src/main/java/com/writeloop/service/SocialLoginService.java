package com.writeloop.service;

import com.writeloop.dto.AuthResponseDto;
import com.writeloop.dto.CompleteSocialRegistrationRequestDto;
import com.writeloop.dto.PendingSocialRegistrationDto;
import com.writeloop.exception.ApiException;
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

import java.io.IOException;
import java.util.Arrays;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;

@Service
@RequiredArgsConstructor
public class SocialLoginService {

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

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final MobileSocialAuthCodeService mobileSocialAuthCodeService;
    private final PendingSocialRegistrationService pendingSocialRegistrationService;
    private final NaverOAuthService naverOAuthService;
    private final GoogleOAuthService googleOAuthService;
    private final KakaoOAuthService kakaoOAuthService;
    private final AuthSessionResolver authSessionResolver;
    private final AuthUserProfileService authUserProfileService;

    @Value("${app.frontend-base-url:}")
    private String frontendBaseUrl;

    @Value("${app.auth.mobile-redirect-prefixes:writeloop://}")
    private String mobileRedirectPrefixes;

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
        authSessionResolver.completeLogin(user, httpRequest, httpResponse, pending.rememberMe());
        return authUserProfileService.toAuthResponse(user);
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
        String displayName = authUserProfileService.normalizeDisplayName(request == null ? null : request.displayName());
        authUserProfileService.ensureDisplayNameAvailable(displayName, null);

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
                authSessionResolver.recordSuccessfulLogin(user);
                String mobileAuthCode = mobileSocialAuthCodeService.issue(user.getId());
                response.sendRedirect(buildMobileSocialRedirectUri(appRedirect, mobileAuthCode, mobileState));
                return;
            }

            authSessionResolver.completeLogin(user, request, response, rememberMe);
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
                .queryParam("returnTo", normalizeReturnTo(returnTo))
                .build(true)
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

    private String resolveSocialSignupEmail(PendingSocialRegistrationSession pending) {
        if (pending != null && pending.email() != null && !pending.email().isBlank()) {
            String normalizedEmail = authUserProfileService.normalizeEmail(pending.email());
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
            String normalizedEmail = authUserProfileService.normalizeEmail(email);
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
            String suffix = " " + ThreadLocalRandom.current().nextInt(1000, 10000);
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

    private String resolveSuggestedDisplayName(String providerDisplayName) {
        if (providerDisplayName == null || providerDisplayName.isBlank()) {
            return "";
        }

        return providerDisplayName.trim();
    }

    private String normalizeReturnTo(String returnTo) {
        if (returnTo == null || returnTo.isBlank() || !returnTo.startsWith("/")) {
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
}
