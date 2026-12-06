package com.writeloop.controller;

import com.writeloop.dto.SuggestionBoard.*;
import com.writeloop.service.AuthService;
import com.writeloop.service.SuggestionBoardQueries;
import com.writeloop.service.SuggestionBoardService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/admin/village/suggestions")
@RequiredArgsConstructor
public class AdminSuggestionController {
    private final AuthService auth;
    private final SuggestionBoardQueries queries;
    private final SuggestionBoardService service;

    @GetMapping
    public ResponseEntity<Page<Moderated>> list(HttpServletRequest request, HttpSession session,
                                @RequestParam(required = false) Boolean hidden,
                                @RequestParam(required = false) Boolean reported,
                                @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        auth.requireAdmin(request, session);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(
                queries.moderation(auth.getCurrentUserIdOrNull(request, session), hidden, reported, page, size));
    }

    @GetMapping("/{id}/reports")
    public ResponseEntity<Page<Report>> reports(HttpServletRequest request, HttpSession session, @PathVariable long id,
                                @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        auth.requireAdmin(request, session);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(queries.reports(id, page, size));
    }

    @PatchMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void edit(HttpServletRequest request, HttpSession session, @PathVariable long id, @RequestBody Edit body) {
        auth.requireAdmin(request, session);
        service.edit(id, body);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(HttpServletRequest request, HttpSession session, @PathVariable long id) {
        auth.requireAdmin(request, session);
        service.deletePost(id);
    }
}
