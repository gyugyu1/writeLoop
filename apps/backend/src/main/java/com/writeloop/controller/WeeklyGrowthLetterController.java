package com.writeloop.controller;

import com.writeloop.dto.WeeklyGrowthLetterDto;
import com.writeloop.dto.WeeklyGrowthLetterDto.ArchiveItem;
import com.writeloop.dto.WeeklyGrowthLetterDto.Status;
import com.writeloop.exception.ApiException;
import com.writeloop.service.AuthService;
import com.writeloop.service.WeeklyGrowthLetterService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/village/weekly-growth-letters")
public class WeeklyGrowthLetterController {
    private final AuthService auth;
    private final WeeklyGrowthLetterService letters;

    @GetMapping("/status")
    public ResponseEntity<Status> status(HttpServletRequest request) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(letters.status(user(request)));
    }

    @GetMapping("/archive")
    public List<ArchiveItem> archive(HttpServletRequest request) {
        return letters.archive(user(request));
    }

    @GetMapping("/{week}")
    public WeeklyGrowthLetterDto saved(@PathVariable String week, HttpServletRequest request) {
        return letters.saved(user(request), letters.completedWeek(week));
    }

    @PostMapping("/{week}/generate")
    public WeeklyGrowthLetterDto generate(@PathVariable String week, HttpServletRequest request) {
        return letters.generate(user(request), letters.completedWeek(week));
    }

    @PostMapping("/{week}/open")
    public WeeklyGrowthLetterDto open(@PathVariable String week, HttpServletRequest request) {
        return letters.open(user(request), letters.completedWeek(week));
    }

    private long user(HttpServletRequest request) {
        Long userId = auth.getCurrentUserIdOrNull(request);
        if (userId == null) throw new ApiException(HttpStatus.UNAUTHORIZED, "LOGIN_REQUIRED", "로그인이 필요해요.");
        return userId;
    }
}
