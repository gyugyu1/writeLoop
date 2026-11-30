package com.writeloop.controller;

import com.writeloop.dto.AppearanceDto;
import com.writeloop.dto.AppearancePurchaseRequestDto;
import com.writeloop.dto.AppearancePurchaseResponseDto;
import com.writeloop.service.AppearanceService;
import com.writeloop.service.AuthService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** 플레이어 캐릭터 외모: 고른 모양·산 특별 모양 조회, 고르기 저장, 특별 모양 구매. 로그인한 사용자만. */
@RestController
@RequestMapping("/api/appearance")
@RequiredArgsConstructor
public class AppearanceController {

    private final AuthService authService;
    private final AppearanceService appearanceService;

    @GetMapping
    public AppearanceDto getAppearance(HttpServletRequest request) {
        return appearanceService.getAppearance(requireCurrentUserId(request));
    }

    @PutMapping("/look")
    public AppearanceDto saveLook(@RequestBody(required = false) AppearanceDto.Look look, HttpServletRequest request) {
        return appearanceService.saveLook(requireCurrentUserId(request), look);
    }

    @PostMapping("/purchases")
    public AppearancePurchaseResponseDto purchase(
            @RequestBody(required = false) AppearancePurchaseRequestDto body,
            HttpServletRequest request
    ) {
        return appearanceService.purchase(requireCurrentUserId(request), body);
    }

    private Long requireCurrentUserId(HttpServletRequest request) {
        Long currentUserId = authService.getCurrentUserIdOrNull(request);
        if (currentUserId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "로그인이 필요해요.");
        }
        return currentUserId;
    }
}
