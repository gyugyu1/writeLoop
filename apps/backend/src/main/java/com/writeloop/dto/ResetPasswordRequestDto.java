package com.writeloop.dto;

import jakarta.validation.constraints.NotBlank;

public record ResetPasswordRequestDto(
        @NotBlank(message = "이메일을 입력해 주세요.") String email,
        String code,
        @NotBlank(message = "비밀번호를 입력해 주세요.") String newPassword
) {
}
