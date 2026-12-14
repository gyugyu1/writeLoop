package com.writeloop.service;

import com.writeloop.persistence.AdminWebhookSettingEntity;
import com.writeloop.persistence.AdminWebhookSettingRepository;
import jakarta.annotation.PreDestroy;
import jakarta.validation.constraints.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.concurrent.*;

@Service
@RequiredArgsConstructor
@Slf4j
public class AdminWebhookService {
    private final AdminWebhookSettingRepository settings;
    private final AdminWebhookClient client;
    private final JdbcTemplate jdbc;
    private final ExecutorService worker = new ThreadPoolExecutor(2, 2, 30, TimeUnit.SECONDS,
            new ArrayBlockingQueue<>(128), Thread.ofPlatform().daemon().name("admin-webhook-", 1).factory());

    @PreDestroy
    void stop() {
        worker.shutdownNow();
    }

    public enum Provider { SLACK, DISCORD, TELEGRAM, GENERIC }
    public record Input(@NotBlank @Size(max=100) String name, @NotNull Provider provider,
                        @NotBlank @Size(max=2048) String webhookUrl, @Size(max=128) String telegramChatId,
                        boolean enabled, boolean notifyUserFeedback, boolean notifyLlmFailure,
                        @NotNull @DecimalMin("0") @DecimalMax("1") Double llmFailureRateThreshold,
                        @NotNull @Positive Integer llmFailureMinCalls, @NotNull @PositiveOrZero Integer cooldownMinutes) {}

    public List<AdminWebhookSettingEntity> list() {
        return settings.findAll();
    }

    private AdminWebhookSettingEntity find(long id) {
        return settings.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    public AdminWebhookSettingEntity save(Long id, Input input) {
        boolean telegram = input.provider() == Provider.TELEGRAM;
        if (telegram && (input.telegramChatId() == null || input.telegramChatId().isBlank())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Telegram 채팅 ID가 필요합니다.");
        }
        AdminWebhookClient.validate(input.webhookUrl().trim());
        var setting = id == null ? new AdminWebhookSettingEntity() : find(id);
        setting.configure(input.name().trim(), input.provider().name(), input.webhookUrl().trim(),
                telegram ? input.telegramChatId().trim() : null, input.enabled(), input.notifyUserFeedback(), input.notifyLlmFailure(),
                input.llmFailureRateThreshold(), input.llmFailureMinCalls(), input.cooldownMinutes());
        return settings.saveAndFlush(setting);
    }

    public void delete(long id) {
        settings.delete(find(id));
    }

    public AdminWebhookClient.Result test(long id) {
        return notify(find(id), "WriteLoop 관리자 테스트 알림");
    }

    private AdminWebhookClient.Result notify(AdminWebhookSettingEntity setting, String message) {
        var result = client.send(setting, message);
        jdbc.update("""
                UPDATE admin_webhook_settings SET last_error=?,
                       last_notified_at=IF(?,CURRENT_TIMESTAMP(6),last_notified_at) WHERE id=?
                """, result.success() ? null : result.message(), result.success(), setting.getId());
        return result;
    }

    public void submitted(long id, String category) {
        Runnable task = () -> enqueue(() -> settings.findByEnabledTrueAndNotifyUserFeedbackTrue()
                .forEach(s -> notify(s, "WriteLoop 새 제보 #" + id + " (" + category + ")")));
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override public void afterCommit() { task.run(); }
            });
        } else {
            task.run();
        }
    }

    public void llmFailed() {
        enqueue(this::checkFailures);
    }

    void checkFailures() {
        var targets = settings.findByEnabledTrueAndNotifyLlmFailureTrue();
        if (targets.isEmpty()) return;
        record Window(long calls, long failures) {}
        var window = jdbc.queryForObject("""
                SELECT COUNT(*), COUNT(IF(success=0,1,NULL)) FROM feedback_timing_logs
                WHERE phase_scope='LLM' AND created_at BETWEEN CURRENT_TIMESTAMP(6)-INTERVAL 15 MINUTE AND CURRENT_TIMESTAMP(6)
                """, (rs, i) -> new Window(rs.getLong(1), rs.getLong(2)));
        if (window.failures() == 0) return;
        double rate = (double) window.failures() / window.calls();
        for (var target : targets) {
            if (window.calls() < target.getLlmFailureMinCalls() || rate < target.getLlmFailureRateThreshold()) continue;
            // 동시 실패가 발생해도 한 작업만 발송권을 얻는다.
            int claimed = jdbc.update("""
                    UPDATE admin_webhook_settings SET last_llm_alert_at=CURRENT_TIMESTAMP(6)
                    WHERE id=? AND enabled AND notify_llm_failure AND (last_llm_alert_at IS NULL
                       OR last_llm_alert_at<=CURRENT_TIMESTAMP(6)-INTERVAL cooldown_minutes MINUTE)
                    """, target.getId());
            if (claimed == 1) notify(target, "WriteLoop 최근 15분 LLM 실패율 %.1f%% (%d/%d)"
                    .formatted(rate * 100, window.failures(), window.calls()));
        }
    }

    private void enqueue(Runnable task) {
        try {
            worker.execute(() -> {
                try {
                    task.run();
                } catch (RuntimeException ex) {
                    log.warn("관리자 알림 처리 실패 ({})", ex.getClass().getSimpleName());
                }
            });
        } catch (RejectedExecutionException ex) {
            log.warn("관리자 알림 대기열 포화 또는 종료");
        }
    }
}
