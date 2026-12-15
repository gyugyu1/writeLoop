package com.writeloop.controller;

import com.writeloop.util.ClientPlatform;
import com.writeloop.dto.FeedbackFinishRequestDto;
import com.writeloop.dto.FeedbackRequestDto;
import com.writeloop.dto.FeedbackResponseDto;
import com.writeloop.dto.FeedbackSessionStatusDto;
import com.writeloop.exception.GuestLimitExceededException;
import com.writeloop.service.AuthService;
import com.writeloop.service.FeedbackService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.ExceptionHandler;

import java.util.Map;

@RestController
@RequestMapping("/api/feedback")
@RequiredArgsConstructor
public class FeedbackController {

    private static final Logger LOGGER = LoggerFactory.getLogger(FeedbackController.class);

    private final AuthService authService;
    private final FeedbackService feedbackService;

    @PostMapping
    @ResponseStatus(HttpStatus.OK)
    public FeedbackResponseDto review(
            @Valid @RequestBody FeedbackRequestDto request,
            HttpServletRequest httpRequest,
            HttpSession session
    ) {
        return feedbackService.review(request, authService.getCurrentUserIdOrNull(httpRequest, session),
                ClientPlatform.detect(httpRequest));
    }

    @PostMapping("/{sessionId}/complete")
    @ResponseStatus(HttpStatus.OK)
    public FeedbackSessionStatusDto finish(
            @PathVariable String sessionId,
            @RequestBody(required = false) FeedbackFinishRequestDto request,
            HttpServletRequest httpRequest,
            HttpSession session
    ) {
        return feedbackService.finish(
                sessionId,
                request,
                authService.getCurrentUserIdOrNull(httpRequest, session)
        );
    }

    @ExceptionHandler(IllegalStateException.class)
    public ResponseEntity<Map<String, String>> handleIllegalState(IllegalStateException exception) {
        LOGGER.error("Feedback request failed", exception);
        return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                .body(Map.of("code", "FEEDBACK_UNAVAILABLE",
                        "message", "피드백을 가져오지 못했어요. 잠시 후 다시 시도해 주세요."));
    }

    @ExceptionHandler(GuestLimitExceededException.class)
    public ResponseEntity<Map<String, String>> handleGuestLimit(GuestLimitExceededException exception) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(Map.of(
                        "code", "GUEST_LIMIT_REACHED",
                        "message", exception.getMessage()
                ));
    }
}
