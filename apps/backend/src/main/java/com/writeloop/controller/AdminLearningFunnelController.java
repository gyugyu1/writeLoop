package com.writeloop.controller;

import com.writeloop.dto.AdminLearningFunnelDto;
import com.writeloop.service.AdminLearningFunnelService;
import com.writeloop.service.AuthService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;

@RestController
@RequiredArgsConstructor
public class AdminLearningFunnelController {
    private final AuthService authService;
    private final AdminLearningFunnelService funnel;

    @GetMapping("/api/admin/metrics/learning-funnel")
    public AdminLearningFunnelDto summarize(
            @RequestParam(name = "from", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(name = "to", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            HttpServletRequest request, HttpSession session
    ) {
        authService.requireAdmin(request, session);
        return funnel.summarize(from, to);
    }
}
