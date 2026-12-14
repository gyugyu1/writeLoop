package com.writeloop.service;

import com.writeloop.persistence.AdminWebhookSettingEntity;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.web.server.ResponseStatusException;

import static org.assertj.core.api.Assertions.*;

class AdminWebhookClientTest {
    @ParameterizedTest
    @ValueSource(strings = {"http://8.8.8.8", "https://localhost", "https://localhost.", "https://127.1",
            "https://127.0.0.1", "https://[::1]", "https://[fd00::1]", "https://[::ffff:10.0.0.1]",
            "https://169.254.169.254", "https://100.100.100.200", "https://metadata.google.internal",
            "https://172.16.2.1", "https://192.168.1.2", "https://user@8.8.8.8", "https://0.0.0.0"})
    void rejectsNonPublicTargets(String target) {
        assertThatThrownBy(() -> AdminWebhookClient.validate(target)).isInstanceOf(ResponseStatusException.class);
    }

    @Test
    void usesProviderPayloads() {
        for (var provider : AdminWebhookService.Provider.values()) {
            var setting = new AdminWebhookSettingEntity();
            setting.configure("test",provider.name(),"https://8.8.8.8","123",true,true,true,0.5,5,10);
            var payload = AdminWebhookClient.payload(setting,"hello");
            assertThat(payload).containsEntry(provider == AdminWebhookService.Provider.DISCORD ? "content" : "text","hello");
            if (provider == AdminWebhookService.Provider.TELEGRAM) assertThat(payload).containsEntry("chat_id","123");
        }
    }
}
