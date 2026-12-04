package com.writeloop.controller;

import com.writeloop.dto.VillageLayoutDto;
import com.writeloop.dto.VillageNotebookDto;
import com.writeloop.dto.VillagePostcardDto;
import com.writeloop.service.AuthService;
import com.writeloop.service.UserVillageService;
import com.writeloop.service.VillagePostcardService;
import com.writeloop.service.VillageNotebookService;
import com.writeloop.service.VillageStampService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/village")
@RequiredArgsConstructor
public class VillageController {

    private final AuthService authService;
    private final UserVillageService villageService;
    private final VillagePostcardService postcards;
    private final VillageNotebookService notebooks;
    private final VillageStampService stamps;

    @GetMapping
    public VillageLayoutDto getVillage(HttpServletRequest request) {
        return villageService.getLayout(user(request));
    }

    @GetMapping("/postcards/today")
    public VillagePostcardDto today(HttpServletRequest request) {
        return postcards.today(user(request));
    }

    @PostMapping("/postcards/today/open")
    public VillagePostcardDto.OpenResponse open(HttpServletRequest request) {
        return postcards.open(user(request));
    }

    @GetMapping("/notebook")
    public VillageNotebookDto notebook(HttpServletRequest request, @RequestParam(defaultValue = "30") int postcardLimit) {
        return notebooks.notebook(user(request), postcardLimit);
    }

    @PostMapping("/stamps/claim")
    public VillageNotebookDto.ClaimResponse claim(HttpServletRequest request) {
        return stamps.claim(user(request));
    }

    private Long user(HttpServletRequest request) {
        Long userId = authService.getCurrentUserIdOrNull(request);
        if (userId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "로그인이 필요해요.");
        }
        return userId;
    }
}
