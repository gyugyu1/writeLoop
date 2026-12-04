package com.writeloop.service;

import com.writeloop.dto.AuthNoticeDto;
import com.writeloop.dto.DeleteAccountRequestDto;
import com.writeloop.exception.ApiException;
import com.writeloop.persistence.UserEntity;
import com.writeloop.persistence.UserRepository;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@Service
@RequiredArgsConstructor
public class AccountDeletionService {

    private final UserRepository userRepository;
    private final AccountDataPurgeService accountDataPurgeService;
    private final PasswordEncoder passwordEncoder;
    private final AppleTokenRevocationService appleTokenRevocationService;
    private final TransactionTemplate transactionTemplate;
    private final AuthSessionResolver authSessionResolver;
    private final AuthUserProfileService authUserProfileService;

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public AuthNoticeDto deleteAccount(
            DeleteAccountRequestDto request,
            HttpSession session,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse
    ) {
        // \uBAA8\uBC14\uC77C\uC740 \uC138\uC158 \uC5C6\uC774 \uC561\uC138\uC2A4 \uD1A0\uD070\uC73C\uB85C \uB85C\uADF8\uC778\uD558\uBBC0\uB85C \uD1A0\uD070 \uC0AC\uC6A9\uC790\uB3C4 \uD568\uAED8 \uD655\uC778\uD55C\uB2E4.
        Long userId = authSessionResolver.getCurrentUserIdOrNull(httpRequest, session);
        if (userId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "\uB85C\uADF8\uC778\uC774 \uD544\uC694\uD574\uC694.");
        }

        UserEntity user = authUserProfileService.findUserEntity(userId);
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

        transactionTemplate.executeWithoutResult(status -> {
            accountDataPurgeService.purgeUserData(userId);
            userRepository.delete(user);
            authSessionResolver.logout(session, httpRequest, httpResponse);
        });

        return new AuthNoticeDto(user.getEmail(), "회원 탈퇴가 완료되었어요.");
    }
}
