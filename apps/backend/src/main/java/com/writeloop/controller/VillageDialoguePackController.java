package com.writeloop.controller;

import com.writeloop.dto.VillageDialoguePackDto;
import com.writeloop.service.VillageDialoguePackService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class VillageDialoguePackController {
    private final VillageDialoguePackService service;

    @GetMapping("/api/village/dialogue-pack")
    public VillageDialoguePackDto current() {
        return service.current();
    }
}
