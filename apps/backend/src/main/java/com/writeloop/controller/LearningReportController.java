package com.writeloop.controller;

import com.writeloop.dto.LearningReportDto;
import com.writeloop.dto.LearningReportDto.WeeklyReport;
import com.writeloop.service.AuthService;
import com.writeloop.service.LearningReportService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api")
public class LearningReportController {
    private final AuthService auth;
    private final LearningReportService reports;

    @GetMapping({"/learning/report", "/learning-report"})
    public LearningReportDto live(HttpServletRequest request) {
        return reports.live(user(request));
    }

    @PostMapping("/learning/reports/weekly/{weekStartDate}/generate")
    public WeeklyReport generate(@PathVariable LocalDate weekStartDate, HttpServletRequest request) {
        return reports.generate(user(request), weekStartDate);
    }

    @GetMapping("/learning/reports/weekly/{weekStartDate}")
    public WeeklyReport detail(@PathVariable LocalDate weekStartDate, HttpServletRequest request) {
        return reports.detail(user(request), weekStartDate);
    }

    @PostMapping("/learning/reports/weekly/{weekStartDate}/open")
    public WeeklyReport open(@PathVariable LocalDate weekStartDate, HttpServletRequest request) {
        return reports.open(user(request), weekStartDate);
    }

    private long user(HttpServletRequest request) {
        Long user = auth.getCurrentUserIdOrNull(request);
        if (user == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "로그인이 필요해요.");
        return user;
    }
}
