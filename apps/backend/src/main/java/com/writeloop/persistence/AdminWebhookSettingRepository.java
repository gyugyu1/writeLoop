package com.writeloop.persistence;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface AdminWebhookSettingRepository extends JpaRepository<AdminWebhookSettingEntity, Long> {
    List<AdminWebhookSettingEntity> findByEnabledTrueAndNotifyUserFeedbackTrue();
    List<AdminWebhookSettingEntity> findByEnabledTrueAndNotifyLlmFailureTrue();
}
