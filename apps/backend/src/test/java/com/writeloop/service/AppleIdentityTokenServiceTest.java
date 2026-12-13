package com.writeloop.service;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.sun.net.httpserver.HttpServer;
import com.writeloop.exception.ApiException;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.net.InetSocketAddress;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Date;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import static org.assertj.core.api.Assertions.assertThat;

class AppleIdentityTokenServiceTest {

    @Test
    void resolveVerifiedEmail_usesSignedEmailClaim() throws Exception {
        JWTClaimsSet claims = new JWTClaimsSet.Builder()
                .subject("apple-user")
                .claim("email", " learner@example.com ")
                .claim("email_verified", "true")
                .build();

        assertThat(AppleIdentityTokenService.resolveVerifiedEmail(claims)).isEqualTo("learner@example.com");
    }

    @Test
    void resolveVerifiedEmail_acceptsBooleanVerifiedClaim() throws Exception {
        JWTClaimsSet claims = new JWTClaimsSet.Builder()
                .subject("apple-user")
                .claim("email", "learner@example.com")
                .claim("email_verified", true)
                .build();

        assertThat(AppleIdentityTokenService.resolveVerifiedEmail(claims)).isEqualTo("learner@example.com");
    }

    @Test
    void resolveVerifiedEmail_returnsBlankWhenTokenHasNoEmail() throws Exception {
        JWTClaimsSet claims = new JWTClaimsSet.Builder()
                .subject("apple-user")
                .build();

        assertThat(AppleIdentityTokenService.resolveVerifiedEmail(claims)).isEmpty();
    }

    @Test
    void resolveVerifiedEmail_rejectsUnverifiedEmail() throws Exception {
        JWTClaimsSet claims = new JWTClaimsSet.Builder()
                .subject("apple-user")
                .claim("email", "learner@example.com")
                .claim("email_verified", "false")
                .build();

        assertThat(AppleIdentityTokenService.resolveVerifiedEmail(claims)).isEmpty();
    }

    @Test
    void reusesJwksUntilExpiryThrottlesUnknownKidAndRefreshesAfterCooldown() throws Exception {
        RSAKey first = new RSAKeyGenerator(2048).keyID("first").generate();
        RSAKey next = new RSAKeyGenerator(2048).keyID("next").generate();
        RSAKey unknown = new RSAKeyGenerator(2048).keyID("unknown").generate();
        AtomicInteger calls = new AtomicInteger();
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/keys", exchange -> {
            try (exchange) {
                RSAKey key = calls.incrementAndGet() == 1 ? first : next;
                byte[] body = new JWKSet(key.toPublicJWK()).toString().getBytes(UTF_8);
                exchange.sendResponseHeaders(200, body.length);
                exchange.getResponseBody().write(body);
            }
        });
        server.start();
        try {
            AtomicReference<Instant> current = new AtomicReference<>(Instant.now());
            Clock mutableClock = new Clock() {
                @Override
                public ZoneOffset getZone() {
                    return ZoneOffset.UTC;
                }

                @Override
                public Clock withZone(java.time.ZoneId zone) {
                    return this;
                }

                @Override
                public Instant instant() {
                    return current.get();
                }
            };
            var service = new AppleIdentityTokenService(mutableClock);
            ReflectionTestUtils.setField(service, "jwksUri", "http://127.0.0.1:" + server.getAddress().getPort() + "/keys");
            ReflectionTestUtils.setField(service, "issuer", "issuer");
            ReflectionTestUtils.setField(service, "audience", "audience");
            String original = signedToken(first);
            String rotated = signedToken(next);
            String bogus = signedToken(unknown);

            service.verify(original, null);
            service.verify(original, null);
            assertThat(calls.get()).isOne();

            // 쿨다운(60초) 안에서는 미지 kid 요청이 반복되어도 외부 JWKS를 다시 조회하지 않는다.
            assertThatThrownBy(() -> service.verify(bogus, null)).isInstanceOf(ApiException.class);
            assertThatThrownBy(() -> service.verify(rotated, null)).isInstanceOf(ApiException.class);
            assertThat(calls.get()).isOne();

            // 쿨다운이 지나면 키 교체 시 1회 재조회해 새 키를 받아들인다.
            current.set(current.get().plusSeconds(61));
            service.verify(rotated, null);
            assertThat(calls.get()).isEqualTo(2);

            // 직후 다시 없는 kid가 와도 쿨다운 내이므로 재조회 없이 거부한다.
            assertThatThrownBy(() -> service.verify(original, null)).isInstanceOf(ApiException.class);
            assertThat(calls.get()).isEqualTo(2);

            // TTL(1시간)이 만료되면 정상 키라도 재조회한다.
            current.set(current.get().plusSeconds(3601));
            service.verify(rotated, null);
            assertThat(calls.get()).isEqualTo(3);
        } finally {
            server.stop(0);
        }
    }

    private String signedToken(RSAKey key) throws Exception {
        var jwt = new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.RS256).keyID(key.getKeyID()).build(),
                new JWTClaimsSet.Builder().subject("user").issuer("issuer").audience("audience")
                        .expirationTime(Date.from(Instant.now().plusSeconds(300))).build());
        jwt.sign(new RSASSASigner(key));
        return jwt.serialize();
    }
}
