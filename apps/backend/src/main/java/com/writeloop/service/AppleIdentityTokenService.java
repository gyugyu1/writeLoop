package com.writeloop.service;

import com.nimbusds.jose.JWSVerifier;
import com.nimbusds.jose.crypto.RSASSAVerifier;
import com.nimbusds.jose.jwk.JWK;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.writeloop.exception.ApiException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.List;

@Service
public class AppleIdentityTokenService {

    private static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(8);

    private static final Duration JWKS_TTL = Duration.ofHours(1);
    private static final Duration UNKNOWN_KID_REFRESH_COOLDOWN = Duration.ofSeconds(60);

    private record CachedJwks(JWKSet keys, Instant fetchedAt, Instant expiresAt) {
    }

    private final Clock clock;
    private volatile CachedJwks cachedJwks;
    private final Object jwksRefreshLock = new Object();

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(REQUEST_TIMEOUT)
            .build();

    @Autowired
    public AppleIdentityTokenService() {
        this(Clock.systemUTC());
    }

    AppleIdentityTokenService(Clock clock) {
        this.clock = clock;
    }

    @Value("${app.oauth.apple.audience:kr.writeloop}")
    private String audience;

    @Value("${app.oauth.apple.issuer:https://appleid.apple.com}")
    private String issuer;

    @Value("${app.oauth.apple.jwks-uri:https://appleid.apple.com/auth/keys}")
    private String jwksUri;

    public AppleUserProfile verify(String identityToken, String fallbackDisplayName) {
        if (identityToken == null || identityToken.isBlank()) {
            throw invalidAppleToken();
        }

        try {
            SignedJWT signedJwt = SignedJWT.parse(identityToken.trim());
            JWK signingKey = loadSigningKey(signedJwt.getHeader().getKeyID());
            if (!(signingKey instanceof RSAKey rsaKey)) {
                throw invalidAppleToken();
            }

            JWSVerifier verifier = new RSASSAVerifier(rsaKey.toRSAPublicKey());
            if (!signedJwt.verify(verifier)) {
                throw invalidAppleToken();
            }

            JWTClaimsSet claims = signedJwt.getJWTClaimsSet();
            validateClaims(claims);

            String providerUserId = claims.getSubject();
            String email = resolveVerifiedEmail(claims);
            String displayName = firstNonBlank(fallbackDisplayName, "Apple user");

            return new AppleUserProfile(providerUserId, email, displayName);
        } catch (ApiException exception) {
            throw exception;
        } catch (Exception exception) {
            throw invalidAppleToken();
        }
    }

    private JWK loadSigningKey(String keyId) throws Exception {
        if (keyId == null || keyId.isBlank()) {
            throw invalidAppleToken();
        }

        Instant now = clock.instant();
        CachedJwks snapshot = cachedJwks;
        if (snapshot != null && now.isBefore(snapshot.expiresAt())) {
            JWK key = snapshot.keys().getKeyByKeyId(keyId);
            if (key != null) {
                return key;
            }
            if (now.isBefore(snapshot.fetchedAt().plus(UNKNOWN_KID_REFRESH_COOLDOWN))) {
                throw invalidAppleToken();
            }
        }

        synchronized (jwksRefreshLock) {
            now = clock.instant();
            snapshot = cachedJwks;
            if (snapshot != null && now.isBefore(snapshot.expiresAt())) {
                JWK key = snapshot.keys().getKeyByKeyId(keyId);
                if (key != null) {
                    return key;
                }
                if (now.isBefore(snapshot.fetchedAt().plus(UNKNOWN_KID_REFRESH_COOLDOWN))) {
                    throw invalidAppleToken();
                }
            }

            // 만료 또는 쿨다운 경과 후 미지 kid 요청 시 한 번만 조회하고, 검증할 키가 여전히 없으면 거부한다.
            JWKSet fresh = fetchKeys();
            Instant fetchedAt = clock.instant();
            cachedJwks = new CachedJwks(fresh, fetchedAt, fetchedAt.plus(JWKS_TTL));
            JWK key = fresh.getKeyByKeyId(keyId);
            if (key == null) {
                throw invalidAppleToken();
            }
            return key;
        }
    }

    private JWKSet fetchKeys() throws Exception {
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(jwksUri))
                .timeout(REQUEST_TIMEOUT)
                .GET()
                .build();
        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw invalidAppleToken();
        }

        return JWKSet.parse(response.body());
    }

    private void validateClaims(JWTClaimsSet claims) {
        if (claims == null || claims.getSubject() == null || claims.getSubject().isBlank()) {
            throw invalidAppleToken();
        }

        if (!issuer.equals(claims.getIssuer())) {
            throw invalidAppleToken();
        }

        List<String> audiences = claims.getAudience();
        if (audiences == null || audiences.stream().noneMatch(audience::equals)) {
            throw invalidAppleToken();
        }

        Date expirationTime = claims.getExpirationTime();
        if (expirationTime == null || expirationTime.toInstant().isBefore(Instant.now())) {
            throw invalidAppleToken();
        }
    }

    // 서명된 토큰의 email만 신뢰한다. 요청 본문의 email은 위조할 수 있으므로 계정 이메일로 쓰지 않는다.
    // 토큰에 email이 없으면 빈 값을 반환하고, 가입 시 Apple 사용자 ID 기반의 대체 이메일이 사용된다.
    static String resolveVerifiedEmail(JWTClaimsSet claims) throws java.text.ParseException {
        String email = claims.getStringClaim("email");
        if (email == null || email.isBlank()) {
            return "";
        }

        Object emailVerified = claims.getClaim("email_verified");
        if (emailVerified != null && !Boolean.parseBoolean(String.valueOf(emailVerified))) {
            return "";
        }

        return email.trim();
    }

    private String firstNonBlank(String... values) {
        if (values == null) {
            return "";
        }
        for (String value : values) {
            if (value != null && !value.isBlank()) {
                return value.trim();
            }
        }
        return "";
    }

    private ApiException invalidAppleToken() {
        return new ApiException(
                HttpStatus.UNAUTHORIZED,
                "INVALID_APPLE_IDENTITY_TOKEN",
                "Apple 로그인 정보를 확인하지 못했어요. 다시 시도해 주세요."
        );
    }

    public record AppleUserProfile(
            String providerUserId,
            String email,
            String displayName
    ) {
    }
}
