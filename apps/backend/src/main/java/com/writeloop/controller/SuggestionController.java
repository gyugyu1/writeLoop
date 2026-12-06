package com.writeloop.controller;

import com.writeloop.dto.SuggestionBoard.*;
import com.writeloop.exception.ApiException;
import com.writeloop.service.AuthService;
import com.writeloop.service.SuggestionBoardQueries;
import com.writeloop.service.SuggestionBoardService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/village/suggestions")
@RequiredArgsConstructor
public class SuggestionController {
    private final AuthService auth;
    private final SuggestionBoardQueries queries;
    private final SuggestionBoardService service;

    private long viewer(HttpServletRequest request) {
        Long id = auth.getCurrentUserIdOrNull(request);
        if (id == null) throw new ApiException(HttpStatus.UNAUTHORIZED, "LOGIN_REQUIRED", "로그인이 필요해요.");
        return auth.findUserEntity(id).getId();
    }

    @GetMapping
    public ResponseEntity<Page<Post>> list(HttpServletRequest request, @RequestParam(defaultValue = "latest") String tab,
                           @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(queries.list(viewer(request), tab, page, size));
    }

    @GetMapping("/summary")
    public ResponseEntity<Summary> summary(HttpServletRequest request) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(queries.summary(viewer(request)));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Post create(HttpServletRequest request, @RequestBody Create body) {
        return service.create(viewer(request), body);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(HttpServletRequest request, @PathVariable long id) {
        service.deleteOwn(viewer(request), id);
    }

    @PostMapping("/{id}/upvote")
    public Vote upvote(HttpServletRequest request, @PathVariable long id) {
        return service.upvote(viewer(request), id);
    }

    @PostMapping("/{id}/report")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void report(HttpServletRequest request, @PathVariable long id, @RequestBody ReportRequest body) {
        service.report(viewer(request), id, body);
    }

    @PostMapping("/{id}/hide")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void hide(HttpServletRequest request, @PathVariable long id) {
        service.hide(viewer(request), id);
    }

    @PostMapping("/{id}/block-author")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void block(HttpServletRequest request, @PathVariable long id) {
        service.block(viewer(request), id);
    }
}
