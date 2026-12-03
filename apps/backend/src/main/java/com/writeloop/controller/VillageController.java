package com.writeloop.controller;

import com.writeloop.dto.VillageLayoutDto;
import com.writeloop.service.AuthService;
import com.writeloop.service.UserVillageService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/village")
@RequiredArgsConstructor
public class VillageController {

    private final AuthService authService;
    private final UserVillageService villageService;

    @GetMapping
    public VillageLayoutDto getVillage(HttpServletRequest request) {
        Long userId = authService.getCurrentUserIdOrNull(request);
        if (userId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "로그인이 필요해요.");
        }
        return villageService.getLayout(userId);
    }
}
