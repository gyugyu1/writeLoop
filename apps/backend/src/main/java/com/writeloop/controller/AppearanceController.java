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
import org.springframework.web.bind.annotation.RequestParam;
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

    /**
     * 외모 저장. firstPick=true는 처음 고르기 화면의 저장이다: 그사이 다른 기기에서 처음 고르기를 마쳤으면 그 외모를 그대로 두고 돌려준다
     * (두 기기에서 처음 고르기를 열어 두었을 때 나중 저장이 앞선 선택을 덮지 않게). 빼면 지금까지처럼 바꾼다(옛 앱 그대로).
     */
    @PutMapping("/look")
    public AppearanceDto saveLook(
            @RequestBody(required = false) AppearanceDto.Look look,
            @RequestParam(name = "firstPick", required = false, defaultValue = "false") boolean firstPick,
            HttpServletRequest request
    ) {
        return appearanceService.saveLook(requireCurrentUserId(request), look, firstPick);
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
