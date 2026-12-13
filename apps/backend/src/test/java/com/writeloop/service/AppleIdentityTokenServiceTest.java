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
import java.time.Instant;
import java.util.Date;
import java.util.concurrent.atomic.AtomicInteger;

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
    void reusesJwksUntilExpiryAndRefreshesOnceForUnknownKid() throws Exception {
        RSAKey first = new RSAKeyGenerator(2048).keyID("first").generate();
        RSAKey next = new RSAKeyGenerator(2048).keyID("next").generate();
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
            var service = new AppleIdentityTokenService();
            ReflectionTestUtils.setField(service, "jwksUri", "http://127.0.0.1:" + server.getAddress().getPort() + "/keys");
            ReflectionTestUtils.setField(service, "issuer", "issuer");
            ReflectionTestUtils.setField(service, "audience", "audience");
            String original = signedToken(first);
            String rotated = signedToken(next);
            service.verify(original, null);
            service.verify(original, null);
            assertThat(calls.get()).isOne();
            service.verify(rotated, null);
            assertThat(calls.get()).isEqualTo(2);
            ReflectionTestUtils.setField(service, "keysExpireAt", Instant.EPOCH);
            service.verify(rotated, null);
            assertThat(calls.get()).isEqualTo(3);
            assertThatThrownBy(() -> service.verify(original, null)).isInstanceOf(ApiException.class);
            assertThat(calls.get()).isEqualTo(4);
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
