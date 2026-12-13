package com.writeloop.controller;

import com.writeloop.dto.ProductFunnelEventRequestDto;
import com.writeloop.service.AuthService;
import com.writeloop.service.ProductFunnelEventService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class ProductFunnelEventController {
    private final AuthService authService;
    private final ProductFunnelEventService events;

    @PostMapping("/api/analytics/events")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void collect(@RequestBody ProductFunnelEventRequestDto event, HttpServletRequest request) {
        events.collect(event, authService.getCurrentUserIdOrNull(request));
    }
}
