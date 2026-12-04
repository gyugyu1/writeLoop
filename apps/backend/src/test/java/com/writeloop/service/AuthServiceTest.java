package com.writeloop.service;

import com.writeloop.dto.AuthNoticeDto;
import com.writeloop.dto.AuthResponseDto;
import com.writeloop.dto.CompleteSocialRegistrationRequestDto;
import com.writeloop.dto.DeleteAccountRequestDto;
import com.writeloop.dto.LoginRequestDto;
import com.writeloop.dto.PasswordResetAvailabilityDto;
import com.writeloop.dto.SendPasswordResetCodeRequestDto;
import com.writeloop.dto.SendRegistrationCodeRequestDto;
import com.writeloop.dto.VerifyPasswordResetCodeRequestDto;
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
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.lenient;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private AccountDataPurgeService accountDataPurgeService;

    @Mock
    private EmailVerificationTokenRepository emailVerificationTokenRepository;

    @Mock
    private PasswordResetTokenRepository passwordResetTokenRepository;

    @Mock
    private PasswordEncoder passwordEncoder;

    @Mock
    private VerificationMailService verificationMailService;

    @Mock
    private RememberLoginService rememberLoginService;

    @Mock
    private RefreshTokenService refreshTokenService;

    @Mock
    private MobileSocialAuthCodeService mobileSocialAuthCodeService;

    @Mock
    private PendingSocialRegistrationService pendingSocialRegistrationService;

    @Mock
    private NaverOAuthService naverOAuthService;

    @Mock
    private GoogleOAuthService googleOAuthService;

    @Mock
    private KakaoOAuthService kakaoOAuthService;

    @Mock
    private AppleTokenRevocationService appleTokenRevocationService;

    @Mock
    private PlatformTransactionManager transactionManager;

    @Mock
    private HttpSession session;

    @Mock
    private HttpServletRequest httpRequest;

    @Mock
    private HttpServletResponse httpResponse;

    private AuthService authService;
    private SocialLoginService socialLoginService;

    @BeforeEach
    void setUp() {
        AuthSessionResolver sessionResolver = new AuthSessionResolver(userRepository, rememberLoginService, refreshTokenService);
        AuthUserProfileService profiles = new AuthUserProfileService(userRepository, passwordEncoder, rememberLoginService, sessionResolver);
        socialLoginService = new SocialLoginService(
                userRepository, passwordEncoder, mobileSocialAuthCodeService, pendingSocialRegistrationService,
                naverOAuthService, googleOAuthService, kakaoOAuthService, sessionResolver, profiles
        );
        AccountDeletionService deletion = new AccountDeletionService(
                userRepository, accountDataPurgeService, passwordEncoder, appleTokenRevocationService,
                new TransactionTemplate(transactionManager), sessionResolver, profiles
        );
        authService = new AuthService(
                userRepository,
                emailVerificationTokenRepository,
                passwordResetTokenRepository,
                passwordEncoder,
                verificationMailService,
                new RequestRateLimiter(Clock.systemUTC(), Duration.ofHours(1)),
                sessionResolver,
                profiles,
                socialLoginService,
                deletion
        );
        lenient().when(httpRequest.getSession(true)).thenReturn(session);
        lenient().when(httpRequest.getSession(false)).thenReturn(session);
    }

    @Test
    void login_records_last_login_at_when_credentials_are_valid() {
        UserEntity user = new UserEntity("user@example.com", "encoded-password", "Writer");
        user.markEmailVerified();
        ReflectionTestUtils.setField(user, "id", 7L);

        when(userRepository.findByEmail("user@example.com")).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("password123", "encoded-password")).thenReturn(true);
        when(userRepository.save(user)).thenAnswer(invocation -> invocation.getArgument(0));

        AuthResponseDto response = authService.login(
                new LoginRequestDto("user@example.com", "password123", false),
                session,
                httpRequest,
                httpResponse
        );

        ArgumentCaptor<UserEntity> userCaptor = ArgumentCaptor.forClass(UserEntity.class);
        verify(userRepository).save(userCaptor.capture());
        verify(session).setAttribute(AuthService.SESSION_USER_ID, 7L);

        UserEntity savedUser = userCaptor.getValue();
        assertThat(savedUser.getLastLoginAt()).isNotNull();
        assertThat(savedUser.getLastLoginAt()).isAfterOrEqualTo(savedUser.getVerifiedAt());
        assertThat(response.id()).isEqualTo(7L);
        assertThat(response.email()).isEqualTo("user@example.com");
    }

    @Test
    void checkPasswordResetEmail_returns_generic_notice_for_unknown_email() {
        PasswordResetAvailabilityDto response = authService.checkPasswordResetEmail(
                new SendPasswordResetCodeRequestDto("missing@example.com")
        );

        assertThat(response.email()).isEqualTo("missing@example.com");
        assertThat(response.available()).isTrue();
        assertThat(response.message()).isEqualTo("입력한 이메일로 계정이 확인되면 비밀번호 재설정 코드를 보내드릴게요.");
    }

    @Test
    void sendPasswordResetCode_returns_generic_notice_without_sending_mail_for_unknown_email() {
        when(userRepository.findByEmail("missing@example.com")).thenReturn(Optional.empty());

        AuthNoticeDto response = authService.sendPasswordResetCode(
                new SendPasswordResetCodeRequestDto("missing@example.com")
        );

        assertThat(response.email()).isEqualTo("missing@example.com");
        assertThat(response.message()).isEqualTo("입력한 이메일로 계정이 확인되면 비밀번호 재설정 코드를 보내드릴게요.");
        verifyNoInteractions(verificationMailService);
    }

    @Test
    void wrong_password_reset_codes_invalidate_the_active_code_after_five_failures() {
        UserEntity user = new UserEntity("user@example.com", "encoded-password", "Writer");
        user.markEmailVerified();
        PasswordResetTokenEntity activeToken = new PasswordResetTokenEntity(
                7L, "user@example.com", "654321", Instant.now().plusSeconds(180)
        );
        ReflectionTestUtils.setField(activeToken, "id", 41L);
        when(userRepository.findByEmail("user@example.com")).thenReturn(Optional.of(user));
        when(passwordResetTokenRepository.findFirstByEmailAndResetCodeAndUsedAtIsNullOrderByCreatedAtDesc(
                "user@example.com", "123456"
        )).thenReturn(Optional.empty());
        when(passwordResetTokenRepository.findAllByEmailAndUsedAtIsNull("user@example.com"))
                .thenReturn(List.of(activeToken));

        for (int attempt = 1; attempt <= 5; attempt++) {
            assertThatThrownBy(() -> authService.verifyPasswordResetCode(
                    new VerifyPasswordResetCodeRequestDto("user@example.com", "123456")
            ))
                    .isInstanceOf(ApiException.class)
                    .extracting("code")
                    .isEqualTo("INVALID_PASSWORD_RESET_CODE");
        }
        assertThat(activeToken.getUsedAt()).isNull();

        assertThatThrownBy(() -> authService.verifyPasswordResetCode(
                new VerifyPasswordResetCodeRequestDto("user@example.com", "123456")
        ))
                .isInstanceOf(ApiException.class)
                .extracting("code")
                .isEqualTo("VERIFICATION_CODE_ATTEMPTS_EXCEEDED");
        assertThat(activeToken.getUsedAt()).isNotNull();
        verify(passwordResetTokenRepository).saveAll(List.of(activeToken));
    }

    @Test
    void issuing_a_new_registration_code_invalidates_older_unused_codes() {
        UserEntity pendingUser = new UserEntity("new@example.com", "encoded-password", "new");
        EmailVerificationTokenEntity olderToken = new EmailVerificationTokenEntity(
                9L, "new@example.com", "111111", Instant.now().plusSeconds(120)
        );
        when(userRepository.findByEmail("new@example.com")).thenReturn(Optional.of(pendingUser));
        when(emailVerificationTokenRepository.findAllByEmailAndUsedAtIsNull("new@example.com"))
                .thenReturn(List.of(olderToken));

        authService.sendRegistrationCode(new SendRegistrationCodeRequestDto("new@example.com"));

        assertThat(olderToken.getUsedAt()).isNotNull();
        verify(emailVerificationTokenRepository).saveAll(List.of(olderToken));
        verify(verificationMailService).sendVerificationCode(org.mockito.ArgumentMatchers.eq("new@example.com"), anyString());
    }

    @Test
    void verifyPasswordResetCode_returns_generic_invalid_code_for_unknown_email() {
        when(userRepository.findByEmail("missing@example.com")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> authService.verifyPasswordResetCode(
                new VerifyPasswordResetCodeRequestDto("missing@example.com", "123456")
        ))
                .isInstanceOf(ApiException.class)
                .extracting("code")
                .isEqualTo("INVALID_PASSWORD_RESET_CODE");
    }

    @Test
    void completeSocialRegistration_rejects_duplicate_display_name() {
        when(pendingSocialRegistrationService.require("signup-token"))
                .thenReturn(new PendingSocialRegistrationService.PendingSocialRegistrationSession(
                        "google",
                        "provider-user-1",
                        "social@example.com",
                        "Writer",
                        "/",
                        false
                ));
        when(userRepository.existsByDisplayNameIgnoreCase("Writer")).thenReturn(true);

        assertThatThrownBy(() -> authService.completeSocialRegistration(
                new CompleteSocialRegistrationRequestDto("signup-token", "Writer")
        ))
                .isInstanceOf(ApiException.class)
                .extracting("code")
                .isEqualTo("DISPLAY_NAME_ALREADY_EXISTS");
    }

    @Test
    void mobile_social_login_redirect_includes_verified_mobile_state() throws Exception {
        ReflectionTestUtils.setField(socialLoginService, "mobileRedirectPrefixes", "writeloop://");

        MockHttpSession oauthSession = new MockHttpSession();
        MockHttpServletResponse startResponse = new MockHttpServletResponse();
        when(googleOAuthService.isConfigured()).thenReturn(true);
        when(googleOAuthService.buildAuthorizationUrl(anyString())).thenReturn("https://provider.example/login");

        authService.startGoogleLogin(
                null,
                false,
                "writeloop://auth/callback?state=stale",
                "mobile-state-123456",
                oauthSession,
                startResponse
        );

        ArgumentCaptor<String> providerStateCaptor = ArgumentCaptor.forClass(String.class);
        verify(googleOAuthService).buildAuthorizationUrl(providerStateCaptor.capture());

        UserEntity user = new UserEntity("social@example.com", "", "Writer");
        user.linkSocialAccount("GOOGLE", "provider-user-1");
        ReflectionTestUtils.setField(user, "id", 7L);

        when(googleOAuthService.fetchUserProfile("provider-code"))
                .thenReturn(new GoogleOAuthService.GoogleUserProfile("provider-user-1", "social@example.com", "Writer"));
        when(userRepository.findBySocialProviderAndSocialProviderUserId("GOOGLE", "provider-user-1"))
                .thenReturn(Optional.of(user));
        when(userRepository.save(user)).thenReturn(user);
        when(mobileSocialAuthCodeService.issue(7L)).thenReturn("mobile-code");

        MockHttpServletResponse finishResponse = new MockHttpServletResponse();
        authService.finishGoogleLogin(
                "provider-code",
                providerStateCaptor.getValue(),
                oauthSession,
                new MockHttpServletRequest(),
                finishResponse
        );

        assertThat(finishResponse.getRedirectedUrl())
                .isEqualTo("writeloop://auth/callback?code=mobile-code&state=mobile-state-123456");
    }

    @Test
    void deleteAccount_purges_user_data_before_deleting_user() {
        UserEntity user = new UserEntity("user@example.com", "encoded-password", "Writer");
        ReflectionTestUtils.setField(user, "id", 7L);
        MockHttpSession accountSession = new MockHttpSession();
        accountSession.setAttribute(AuthService.SESSION_USER_ID, 7L);

        when(userRepository.findById(7L)).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("password123", "encoded-password")).thenReturn(true);

        authService.deleteAccount(
                new DeleteAccountRequestDto("탈퇴", "password123"),
                accountSession,
                httpRequest,
                httpResponse
        );

        InOrder deletionOrder = inOrder(accountDataPurgeService, userRepository);
        deletionOrder.verify(accountDataPurgeService).purgeUserData(7L);
        deletionOrder.verify(userRepository).delete(user);
        assertThat(accountSession.isInvalid()).isTrue();
    }

    @Test
    void deleteAccount_accepts_access_token_user_without_session_login() {
        UserEntity user = new UserEntity("user@example.com", "encoded-password", "Writer");
        ReflectionTestUtils.setField(user, "id", 7L);
        MockHttpServletRequest tokenRequest = new MockHttpServletRequest();
        tokenRequest.setAttribute(AuthService.REQUEST_USER_ID_ATTRIBUTE, 7L);
        MockHttpSession emptySession = new MockHttpSession();

        when(userRepository.findById(7L)).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("password123", "encoded-password")).thenReturn(true);

        authService.deleteAccount(
                new DeleteAccountRequestDto("탈퇴", "password123"),
                emptySession,
                tokenRequest,
                new MockHttpServletResponse()
        );

        InOrder deletionOrder = inOrder(accountDataPurgeService, userRepository);
        deletionOrder.verify(accountDataPurgeService).purgeUserData(7L);
        deletionOrder.verify(userRepository).delete(user);
    }

    @Test
    void deleteAccount_revokes_apple_tokens_before_deleting_an_apple_user() {
        UserEntity user = new UserEntity("apple@example.com", "encoded-password", "Writer");
        ReflectionTestUtils.setField(user, "id", 8L);
        ReflectionTestUtils.setField(user, "socialProvider", "APPLE");
        MockHttpSession accountSession = new MockHttpSession();
        accountSession.setAttribute(AuthService.SESSION_USER_ID, 8L);
        when(userRepository.findById(8L)).thenReturn(Optional.of(user));

        SimpleTransactionStatus deletionTransaction = new SimpleTransactionStatus();
        when(transactionManager.getTransaction(any())).thenReturn(deletionTransaction);
        authService.deleteAccount(
                new DeleteAccountRequestDto("탈퇴", null, "apple-authorization-code"),
                accountSession,
                new MockHttpServletRequest(),
                new MockHttpServletResponse()
        );

        InOrder deletionOrder = inOrder(appleTokenRevocationService, transactionManager, accountDataPurgeService, userRepository);
        deletionOrder.verify(appleTokenRevocationService).revokeWithAuthorizationCode("apple-authorization-code");
        deletionOrder.verify(transactionManager).getTransaction(any());
        deletionOrder.verify(accountDataPurgeService).purgeUserData(8L);
        deletionOrder.verify(userRepository).delete(user);
        deletionOrder.verify(transactionManager).commit(deletionTransaction);
    }

    @Test
    void deleteAccount_keeps_the_apple_user_when_token_revocation_fails() {
        UserEntity user = new UserEntity("apple@example.com", "encoded-password", "Writer");
        ReflectionTestUtils.setField(user, "id", 8L);
        ReflectionTestUtils.setField(user, "socialProvider", "APPLE");
        MockHttpSession accountSession = new MockHttpSession();
        accountSession.setAttribute(AuthService.SESSION_USER_ID, 8L);
        when(userRepository.findById(8L)).thenReturn(Optional.of(user));
        org.mockito.Mockito.doThrow(new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "APPLE_REVOKE_UNAVAILABLE", "retry"))
                .when(appleTokenRevocationService).revokeWithAuthorizationCode("apple-authorization-code");

        assertThatThrownBy(() -> authService.deleteAccount(
                new DeleteAccountRequestDto("탈퇴", null, "apple-authorization-code"),
                accountSession,
                new MockHttpServletRequest(),
                new MockHttpServletResponse()
        )).isInstanceOf(ApiException.class);

        verifyNoInteractions(transactionManager, accountDataPurgeService);
        verify(userRepository, never()).delete(user);
    }

    @Test
    void deleteAccount_keeps_data_when_password_is_wrong() {
        UserEntity user = new UserEntity("user@example.com", "encoded-password", "Writer");
        ReflectionTestUtils.setField(user, "id", 7L);
        MockHttpSession accountSession = new MockHttpSession();
        accountSession.setAttribute(AuthService.SESSION_USER_ID, 7L);

        when(userRepository.findById(7L)).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("wrong-password", "encoded-password")).thenReturn(false);

        assertThatThrownBy(() -> authService.deleteAccount(
                new DeleteAccountRequestDto("탈퇴", "wrong-password"),
                accountSession,
                httpRequest,
                httpResponse
        )).isInstanceOf(ApiException.class);

        verifyNoInteractions(accountDataPurgeService);
        verify(userRepository, never()).delete(user);
    }
}
