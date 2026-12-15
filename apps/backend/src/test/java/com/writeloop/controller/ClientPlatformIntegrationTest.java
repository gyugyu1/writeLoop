package com.writeloop.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class ClientPlatformIntegrationTest extends IntegrationTestSupport {
    @Autowired PasswordEncoder encoder;

    @Test
    void tokenRefreshChangesLastPlatformButSyncPreservesOriginalWritingPlatform() {
        String id = UUID.randomUUID().toString();
        String email = id + "@example.com";
        jdbc.update("INSERT INTO users(email,password_hash,display_name,email_verified,verified_at) VALUES (?,?,?,1,NOW())",
                email, encoder.encode(id), id.substring(0, 16));
        long user = jdbc.queryForObject("SELECT id FROM users WHERE email=?", Long.class, email);
        var headers = new HttpHeaders();
        headers.set("X-WriteLoop-Platform", "ios");
        var login = post("auth/token/login", headers, Map.of("email", email, "password", id));
        String lastPlatform = "SELECT last_client_platform FROM users WHERE id=?";
        assertThat(jdbc.queryForObject(lastPlatform, String.class, user)).isEqualTo("IOS_APP");

        headers.set("X-WriteLoop-Platform", "android");
        var refresh = post("auth/token/refresh", headers, Map.of("refreshToken", login.required("refreshToken").asText()));
        assertThat(jdbc.queryForObject(lastPlatform, String.class, user)).isEqualTo("ANDROID_APP");

        headers.setBearerAuth(refresh.required("accessToken").asText());
        post("diary/entries", headers, Map.of("content", "A sunny day.", "entryDate", "2020-01-01"));
        assertThat(jdbc.queryForObject("SELECT client_platform FROM diary_entries WHERE user_id=?", String.class, user))
                .isEqualTo("ANDROID_APP");
        post("now-in-english/entries", headers, Map.of("id", id, "text", "Hello."));
        headers.set("X-WriteLoop-Platform", "ios");
        post("now-in-english/entries/sync", headers, Map.of("entries", List.of(
                Map.of("id", id, "text", "Edited."), Map.of("id", id + "-new", "text", "New."))));
        String platform = "SELECT client_platform FROM now_in_english_entries WHERE user_id=? AND entry_id=?";
        assertThat(jdbc.queryForObject(platform, String.class, user, id)).isEqualTo("ANDROID_APP");
        assertThat(jdbc.queryForObject(platform, String.class, user, id + "-new")).isEqualTo("IOS_APP");
    }

    private JsonNode post(String path, HttpHeaders headers, Object body) {
        var response = rest.postForEntity("/api/" + path, new HttpEntity<>(body, headers), JsonNode.class);
        assertThat(response.getStatusCode().is2xxSuccessful()).as(path).isTrue();
        return response.getBody();
    }
}
