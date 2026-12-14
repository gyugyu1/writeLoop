package com.writeloop.persistence;

import jakarta.persistence.*;
import lombok.Getter;
import org.hibernate.annotations.DynamicUpdate;

import java.time.Instant;

@Entity
@Table(name = "admin_webhook_settings")
@Getter
@DynamicUpdate
public class AdminWebhookSettingEntity {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(length = 100)
    private String name;
    @Column(length = 16)
    private String provider;
    @Column(length = 2048)
    private String webhookUrl;
    @Column(length = 128)
    private String telegramChatId;
    private boolean enabled;
    private boolean notifyUserFeedback;
    private boolean notifyLlmFailure;
    private double llmFailureRateThreshold;
    private int llmFailureMinCalls;
    private int cooldownMinutes;
    private Instant lastLlmAlertAt;
    private Instant lastNotifiedAt;
    private String lastError;
    private Instant createdAt;
    private Instant updatedAt;

    public void configure(String name, String provider, String url, String chatId, boolean enabled,
                          boolean feedback, boolean failure, double threshold, int minCalls, int cooldown) {
        this.name = name;
        this.provider = provider;
        webhookUrl = url;
        telegramChatId = chatId;
        this.enabled = enabled;
        notifyUserFeedback = feedback;
        notifyLlmFailure = failure;
        llmFailureRateThreshold = threshold;
        llmFailureMinCalls = minCalls;
        cooldownMinutes = cooldown;
        updatedAt = Instant.now();
        if (createdAt == null) createdAt = updatedAt;
    }
}
