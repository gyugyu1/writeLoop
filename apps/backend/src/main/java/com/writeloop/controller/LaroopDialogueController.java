package com.writeloop.controller;

import com.writeloop.dto.LaroopDialogueDto;
import com.writeloop.service.AuthService;
import com.writeloop.service.LaroopDialogueService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class LaroopDialogueController {
    private final AuthService auth;
    private final LaroopDialogueService dialogue;

    @PostMapping("/api/village/laroop/dialogue/today")
    public ResponseEntity<LaroopDialogueDto> today(HttpServletRequest request,
                                                    @RequestBody(required = false) LaroopDialogueDto.Scene scene) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(dialogue.today(auth.getCurrentUserIdOrNull(request), scene));
    }
}
