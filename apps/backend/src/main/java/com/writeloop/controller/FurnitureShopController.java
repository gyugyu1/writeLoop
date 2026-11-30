package com.writeloop.controller;

import com.writeloop.dto.FurnitureShopDto;
import com.writeloop.dto.FurnitureShopOrderRequestDto;
import com.writeloop.dto.FurnitureShopOrderResponseDto;
import com.writeloop.service.AuthService;
import com.writeloop.service.FurnitureShopService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** 마을 가구점 진열(로그인하지 않아도 본다)과 계산대 주문(로그인한 계정만). */
@RestController
@RequestMapping("/api/furniture-shop")
@RequiredArgsConstructor
public class FurnitureShopController {

    private final FurnitureShopService furnitureShopService;
    private final AuthService authService;

    @GetMapping
    @ResponseStatus(HttpStatus.OK)
    public FurnitureShopDto getShop(HttpServletRequest request) {
        return furnitureShopService.getShop(authService.getCurrentUserIdOrNull(request));
    }

    @PostMapping("/orders")
    @ResponseStatus(HttpStatus.OK)
    public FurnitureShopOrderResponseDto order(
            @RequestBody(required = false) FurnitureShopOrderRequestDto body,
            HttpServletRequest request
    ) {
        Long currentUserId = authService.getCurrentUserIdOrNull(request);
        if (currentUserId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Login required");
        }
        return furnitureShopService.order(currentUserId, body);
    }
}
