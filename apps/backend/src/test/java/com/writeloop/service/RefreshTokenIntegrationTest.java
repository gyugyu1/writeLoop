package com.writeloop.service;

import com.writeloop.dto.TokenRefreshRequestDto;
import com.writeloop.exception.ApiException;
import com.writeloop.persistence.UserEntity;
import com.writeloop.persistence.UserRepository;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;

import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

class RefreshTokenIntegrationTest extends IntegrationTestSupport {

    @Autowired private RefreshTokenService tokens;
    @Autowired private TokenAuthService auth;
    @Autowired private UserRepository users;
    @Autowired private StringRedisTemplate redis;

    @Test
    void onlyOneConcurrentRefreshCanRotateTheSameToken() throws Exception {
        String name = UUID.randomUUID().toString();
        Long id = users.save(new UserEntity(name + "@example.com", "encoded", name)).getId();
        String original = tokens.issue(id).token();
        var request = new TokenRefreshRequestDto(original);
        var barrier = new CyclicBarrier(2);
        Callable<String> refresh = () -> {
            barrier.await(5, TimeUnit.SECONDS);
            try {
                return auth.refresh(request).refreshToken();
            } catch (ApiException ex) {
                assertThat(ex.getStatus().value()).isEqualTo(401);
                assertThat(ex.getCode()).isEqualTo("INVALID_REFRESH_TOKEN");
                return null;
            }
        };
        try (var executor = Executors.newFixedThreadPool(2)) {
            var first = executor.submit(refresh);
            var second = executor.submit(refresh);
            var active = redis.opsForSet();
            String a = first.get(10, TimeUnit.SECONDS);
            String b = second.get(10, TimeUnit.SECONDS);
            assertThat(a == null).isNotEqualTo(b == null);
            assertThat(active.members("auth:refresh:user:" + id)).containsExactly(a == null ? b : a)
                    .doesNotContain(original);
        }
    }
}
