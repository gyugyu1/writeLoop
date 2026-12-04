package com.writeloop.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.config.HttpClientConfig;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.util.UriComponentsBuilder;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;

@Service
public class GoogleOAuthService {

    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    @Value("${app.oauth.google.client-id:}")
    private String clientId;

    @Value("${app.oauth.google.client-secret:}")
    private String clientSecret;

    @Value("${app.oauth.google.authorization-uri:https://accounts.google.com/o/oauth2/v2/auth}")
    private String authorizationUri;

    @Value("${app.oauth.google.token-uri:https://oauth2.googleapis.com/token}")
    private String tokenUri;

    @Value("${app.oauth.google.user-info-uri:https://openidconnect.googleapis.com/v1/userinfo}")
    private String userInfoUri;

    @Value("${app.oauth.google.redirect-uri:}")
    private String redirectUri;

    public GoogleOAuthService(ObjectMapper objectMapper) {
        this(HttpClientConfig.httpClient15s(), objectMapper);
    }

    @Autowired
    public GoogleOAuthService(@Qualifier("httpClient15s") HttpClient httpClient, ObjectMapper objectMapper) {
        this.httpClient = httpClient;
        this.objectMapper = objectMapper;
    }

    public boolean isConfigured() {
        return clientId != null && !clientId.isBlank() && clientSecret != null && !clientSecret.isBlank();
    }

    public String buildAuthorizationUrl(String state) {
        return UriComponentsBuilder.fromUriString(authorizationUri)
                .queryParam("response_type", "code")
                .queryParam("client_id", clientId)
                .queryParam("redirect_uri", redirectUri)
                .queryParam("scope", "openid email profile")
                .queryParam("state", state)
                .queryParam("access_type", "offline")
                .queryParam("prompt", "consent")
                .build()
                .toUriString();
    }

    public GoogleUserProfile fetchUserProfile(String code) {
        if (!isConfigured()) {
            throw new IllegalStateException("Google OAuth is not configured");
        }

        try {
            String accessToken = requestAccessToken(code);
            return requestUserProfile(accessToken);
        } catch (IOException | InterruptedException exception) {
            if (exception instanceof InterruptedException) {
                Thread.currentThread().interrupt();
            }
            throw new IllegalStateException("Failed to communicate with Google OAuth API", exception);
        }
    }

    private String requestAccessToken(String code) throws IOException, InterruptedException {
        String requestBody = "code=" + encode(code)
                + "&client_id=" + encode(clientId)
                + "&client_secret=" + encode(clientSecret)
                + "&redirect_uri=" + encode(redirectUri)
                + "&grant_type=authorization_code";

        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(tokenUri))
                .timeout(Duration.ofSeconds(20))
                .header(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_FORM_URLENCODED_VALUE)
                .POST(HttpRequest.BodyPublishers.ofString(requestBody))
                .build();

        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() >= 400) {
            throw new IllegalStateException("Google token request failed with status " + response.statusCode());
        }

        JsonNode root = objectMapper.readTree(response.body());
        String accessToken = root.path("access_token").asText("");
        if (accessToken.isBlank()) {
            throw new IllegalStateException("Google token response did not contain access_token");
        }

        return accessToken;
    }

    private GoogleUserProfile requestUserProfile(String accessToken) throws IOException, InterruptedException {
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(userInfoUri))
                .timeout(Duration.ofSeconds(20))
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + accessToken)
                .header(HttpHeaders.ACCEPT, MediaType.APPLICATION_JSON_VALUE)
                .GET()
                .build();

        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() >= 400) {
            throw new IllegalStateException("Google profile request failed with status " + response.statusCode());
        }

        JsonNode root = objectMapper.readTree(response.body());
        String providerUserId = root.path("sub").asText("");
        String email = resolveVerifiedEmail(root);
        String displayName = root.path("name").asText("");

        if (providerUserId.isBlank()) {
            throw new IllegalStateException("Google profile did not contain a user id");
        }

        return new GoogleUserProfile(providerUserId, email, displayName);
    }

    // Google이 인증했다고 확인한 이메일만 계정 이메일로 쓴다. email_verified는 불리언 또는 문자열로 올 수 있다.
    // 인증되지 않았으면 빈 값을 돌려 대체 이메일로 가입하게 한다.
    static String resolveVerifiedEmail(JsonNode profile) {
        if (profile == null) {
            return "";
        }
        JsonNode verified = profile.path("email_verified");
        boolean emailVerified = verified.isBoolean() ? verified.asBoolean() : "true".equalsIgnoreCase(verified.asText(""));
        return emailVerified ? profile.path("email").asText("") : "";
    }

    private String encode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }

    public record GoogleUserProfile(
            String providerUserId,
            String email,
            String displayName
    ) {
    }
}
