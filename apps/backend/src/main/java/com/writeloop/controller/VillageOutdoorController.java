package com.writeloop.controller;

import com.writeloop.dto.VillageOutdoorDto;
import com.writeloop.exception.ApiException;
import com.writeloop.service.AuthService;
import com.writeloop.service.VillageOutdoorService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/village/outdoor")
@RequiredArgsConstructor
public class VillageOutdoorController {
    private final AuthService auth;
    private final VillageOutdoorService outdoor;

    @GetMapping
    public VillageOutdoorDto state(HttpServletRequest request) {
        return outdoor.state(userId(request));
    }

    @PostMapping("/purchases")
    public VillageOutdoorDto purchase(@RequestBody(required = false) VillageOutdoorDto.Purchase purchase,
                                      HttpServletRequest request) {
        return outdoor.purchase(userId(request), purchase);
    }

    @PutMapping("/placed")
    public VillageOutdoorDto replace(@RequestBody(required = false) VillageOutdoorDto.Layout layout,
                                     HttpServletRequest request) {
        return outdoor.replace(userId(request), layout);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<Map<String, String>> unreadable() {
        return ResponseEntity.badRequest().body(Map.of("code", "INVALID_OUTDOOR_REQUEST",
                "message", "야외 소품 요청 형식을 확인해 주세요."));
    }

    private long userId(HttpServletRequest request) {
        Long id = auth.getCurrentUserIdOrNull(request);
        if (id == null) throw new ApiException(HttpStatus.UNAUTHORIZED, "LOGIN_REQUIRED", "로그인이 필요해요.");
        return id;
    }
}
