package com.writeloop.controller;

import com.writeloop.service.AdminDailyKpiService;
import com.writeloop.service.AdminPeriod;
import com.writeloop.service.AdminRetentionService;
import com.writeloop.service.AdminReviewService;
import com.writeloop.service.AuthService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.time.LocalDate;

@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
public class AdminOperationsController {
    private final AuthService authService;
    private final AdminDailyKpiService metrics;
    private final AdminRetentionService retention;
    private final AdminReviewService reviews;

    @ModelAttribute
    void authorize(HttpServletRequest request, HttpSession session) {
        authService.requireAdmin(request, session);
    }

    @GetMapping("/metrics/daily-kpi")
    public AdminDailyKpiService.Result daily(@RequestParam(required = false) LocalDate from,
                                             @RequestParam(required = false) LocalDate to) {
        return metrics.daily(new AdminPeriod(from, to));
    }

    @GetMapping("/metrics/retention")
    public AdminRetentionService.Result retention(@RequestParam(required = false) String from,
                                                   @RequestParam(required = false) String to,
                                                   @RequestParam(required = false) String granularity,
                                                   @RequestParam(required = false) String provider,
                                                   @RequestParam(required = false) String platform) {
        return retention.report(from, to, granularity, provider, platform);
    }

    @GetMapping("/feedback-reviews/sessions")
    public AdminReviewService.Page sessions(@ModelAttribute AdminReviewService.Filter filter) {
        return reviews.sessions(filter);
    }

    @GetMapping("/feedback-reviews/sessions/{sessionId}")
    public Map<String,Object> session(@PathVariable String sessionId) {
        return reviews.session(sessionId);
    }

    @GetMapping("/feedback-reviews/diaries")
    public AdminReviewService.Page diaries(@ModelAttribute AdminReviewService.Filter filter) {
        return reviews.diaries(filter);
    }

    @GetMapping("/feedback-reviews/now-in-english")
    public AdminReviewService.Page now(@ModelAttribute AdminReviewService.Filter filter) {
        return reviews.now(filter);
    }

    @GetMapping("/feedback-reviews/now-reflections")
    public AdminReviewService.Page reflections(@ModelAttribute AdminReviewService.Filter filter) {
        return reviews.reflections(filter);
    }

    @GetMapping("/user-feedback")
    public Map<String,Object> inbox(@ModelAttribute AdminReviewService.Inbox filter) {
        return reviews.inbox(filter);
    }

    @PatchMapping("/user-feedback/{id}")
    public Map<String,Object> update(@PathVariable long id, @RequestBody AdminReviewService.Update update) {
        return reviews.update(id, update);
    }
}
