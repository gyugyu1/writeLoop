package com.writeloop.service;

import com.writeloop.dto.AuthNoticeDto;
import com.writeloop.dto.DeleteAccountRequestDto;
import com.writeloop.exception.ApiException;
import com.writeloop.support.IntegrationTestSupport;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.doAnswer;

class AppleAccountDeletionTest extends IntegrationTestSupport {

    @Autowired
    private AuthService authService;

    @MockitoBean
    private AppleTokenRevocationService appleTokens;

    @Test
    void revokesOutsideTransactionAndDeletesDataOnlyAfterSuccessfulRevocation() {
        String providerId = UUID.randomUUID().toString();
        String email = providerId + "@example.com";
        jdbc.update("""
                INSERT INTO users (email, password_hash, display_name, social_provider, social_provider_user_id)
                VALUES (?, 'unused', ?, 'APPLE', ?)
                """, email, providerId.substring(0, 20), providerId);
        long userId = jdbc.queryForObject("SELECT id FROM users WHERE email = ?", Long.class, email);
        jdbc.update("INSERT INTO user_villages (user_id, village_seed, layout_version) VALUES (?, 1, 1)", userId);
        MockHttpSession session = new MockHttpSession();
        session.setAttribute(AuthService.SESSION_USER_ID, userId);
        MockHttpServletRequest request = new MockHttpServletRequest();
        MockHttpServletResponse response = new MockHttpServletResponse();

        ApiException failure = new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "APPLE_REVOKE_UNAVAILABLE", "retry");
        doAnswer(invocation -> {
            assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
            throw failure;
        }).when(appleTokens).revokeWithAuthorizationCode("expired");

        assertThatThrownBy(() -> authService.deleteAccount(
                new DeleteAccountRequestDto("탈퇴", null, "expired"), session, request, response))
                .isSameAs(failure);
        assertThat(session.isInvalid()).isFalse();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM users WHERE id = ?", Integer.class, userId)).isOne();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM user_villages WHERE user_id = ?", Integer.class, userId)).isOne();

        doAnswer(invocation -> {
            assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
            return null;
        }).when(appleTokens).revokeWithAuthorizationCode("fresh");
        AuthNoticeDto notice = authService.deleteAccount(
                new DeleteAccountRequestDto("탈퇴", null, "fresh"), session, request, response);

        assertThat(notice).isEqualTo(new AuthNoticeDto(email, "회원 탈퇴가 완료되었어요."));
        assertThat(session.isInvalid()).isTrue();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM users WHERE id = ?", Integer.class, userId)).isZero();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM user_villages WHERE user_id = ?", Integer.class, userId)).isZero();
    }
}
