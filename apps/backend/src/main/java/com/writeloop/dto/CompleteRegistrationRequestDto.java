package com.writeloop.dto;

import jakarta.validation.constraints.NotBlank;

public record CompleteRegistrationRequestDto(
        @NotBlank(message = "이메일을 입력해 주세요.") String email,
        String code,
        @NotBlank(message = "비밀번호를 입력해 주세요.") String password,
        @NotBlank(message = "표시 이름을 입력해 주세요.") String displayName
) {
}
