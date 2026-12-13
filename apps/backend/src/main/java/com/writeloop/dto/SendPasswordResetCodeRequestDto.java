package com.writeloop.dto;

import jakarta.validation.constraints.NotBlank;

public record SendPasswordResetCodeRequestDto(
        @NotBlank(message = "이메일을 입력해 주세요.") String email
) {
}
