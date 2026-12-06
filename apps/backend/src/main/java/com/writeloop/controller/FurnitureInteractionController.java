package com.writeloop.controller;

import com.writeloop.dto.FurnitureInteractionDto.*;
import com.writeloop.exception.ApiException;
import com.writeloop.service.AuthService;
import com.writeloop.service.FurnitureInteractionService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/room/furniture-interactions")
@RequiredArgsConstructor
public class FurnitureInteractionController {
    private final FurnitureInteractionService interactions;
    private final AuthService auth;

    @GetMapping("/today")
    public Today today(HttpServletRequest request) {
        return interactions.today(userId(request));
    }

    @PostMapping
    public Result interact(HttpServletRequest request, @RequestBody(required = false) Request body) {
        return interactions.interact(userId(request), body);
    }

    private long userId(HttpServletRequest request) {
        var user = auth.getCurrentUserIdOrNull(request);
        if (user == null) throw new ApiException(HttpStatus.UNAUTHORIZED, "LOGIN_REQUIRED", "로그인이 필요해요.");
        return user;
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    Map<String, String> invalidJson() {
        return Map.of("code", "INVALID_FURNITURE_INTERACTION", "message", "가구 요청의 JSON 형식을 확인해 주세요.");
    }
}
