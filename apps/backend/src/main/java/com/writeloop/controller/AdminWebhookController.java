package com.writeloop.controller;

import com.writeloop.persistence.AdminWebhookSettingEntity;
import com.writeloop.service.AdminWebhookClient;
import com.writeloop.service.AdminWebhookService;
import com.writeloop.service.AuthService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/admin/webhooks")
@RequiredArgsConstructor
public class AdminWebhookController {
    private final AuthService authService;
    private final AdminWebhookService webhooks;

    @ModelAttribute
    void authorize(HttpServletRequest request, HttpSession session) {
        authService.requireAdmin(request, session);
    }

    @GetMapping
    public List<AdminWebhookSettingEntity> list() {
        return webhooks.list();
    }

    @PostMapping
    public AdminWebhookSettingEntity create(@Valid @RequestBody AdminWebhookService.Input input) {
        return webhooks.save(null, input);
    }

    @PutMapping("/{id}")
    public AdminWebhookSettingEntity update(@PathVariable long id, @Valid @RequestBody AdminWebhookService.Input input) {
        return webhooks.save(id, input);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable long id) {
        webhooks.delete(id);
    }

    @PostMapping("/{id}/test")
    public AdminWebhookClient.Result test(@PathVariable long id) {
        return webhooks.test(id);
    }
}
