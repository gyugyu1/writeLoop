package com.writeloop.controller;

import jakarta.servlet.http.HttpServletResponse;
import com.writeloop.dto.NpcMissionDto;
import com.writeloop.service.AuthService;
import com.writeloop.service.NpcGiftService;
import com.writeloop.service.NpcLaroopChanceService;
import com.writeloop.service.NpcMissionService;
import com.writeloop.service.NpcWordLookupService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

@RestController
@RequestMapping("/api/npc-missions")
@RequiredArgsConstructor
public class NpcMissionController {
    private final AuthService auth;
    private final NpcMissionService missions;
    private final NpcGiftService gifts;
    private final NpcLaroopChanceService laroop;
    private final NpcWordLookupService words;

    @PostMapping("/word-lookup")
    public NpcMissionDto.WordLookupResponse wordLookup(@RequestBody(required = false) NpcMissionDto.WordLookupRequest body,
                                                       HttpServletRequest request, HttpServletResponse response) {
        response.setHeader("Cache-Control", "private, no-store");
        return words.lookup(user(request), body);
    }

    @GetMapping("/{npcId}/gift-candidates")
    public NpcMissionDto.GiftCandidates candidates(@PathVariable String npcId, HttpServletRequest request) {
        return gifts.candidates(user(request), npcId);
    }

    @PostMapping("/{npcId}/today/gift")
    public NpcMissionDto.GiftReplyResponse gift(@PathVariable String npcId,
            @RequestBody(required = false) NpcMissionDto.GiftRequest body, HttpServletRequest request) {
        return missions.gift(user(request), npcId, body);
    }

    @GetMapping("/{npcId}/today")
    public NpcMissionDto today(@PathVariable String npcId, @ModelAttribute NpcMissionDto.VisitQuery visit,
                               @RequestParam(required = false) String placeTag,
                               @RequestParam(required = false) String chatterId,
                               @RequestParam(required = false) String chatterPartner,
                               HttpServletRequest request, HttpServletResponse response) {
        response.setHeader("Cache-Control", "private, no-store");
        return missions.today(user(request), npcId, visit, placeTag, chatterId, chatterPartner, moodUx(request));
    }

    @PostMapping("/{npcId}/today/laroop-chance")
    public NpcMissionDto.LaroopChanceResponse laroopChance(@PathVariable String npcId,
            @RequestBody(required = false) NpcMissionDto.LaroopChanceRequest body, HttpServletRequest request) {
        return laroop.request(user(request), npcId, body == null ? null : body.koreanIdea(),
                body == null ? null : body.revisit());
    }

    @PostMapping("/{npcId}/today/reply")
    public NpcMissionDto.ReplyResponse reply(@PathVariable String npcId,
            @RequestBody(required = false) NpcMissionDto.ReplyRequest body, HttpServletRequest request) {
        return missions.reply(user(request), npcId, body, moodUx(request));
    }

    @GetMapping("/records")
    public List<NpcMissionDto> records(@RequestParam(defaultValue = "30") int limit, HttpServletRequest request) {
        return missions.records(user(request), limit);
    }

    private boolean moodUx(HttpServletRequest request) {
        return "1".equals(request.getHeader("X-Npc-Mood-UX"));
    }

    private Long user(HttpServletRequest request) {
        Long id = auth.getCurrentUserIdOrNull(request);
        if (id == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "로그인이 필요해요.");
        return id;
    }
}
