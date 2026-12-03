package com.writeloop.controller;

import static org.assertj.core.api.Assertions.assertThat;

import com.writeloop.dto.VillageLayoutDto;
import com.writeloop.service.AccessTokenService;
import com.writeloop.support.IntegrationTestSupport;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;

class VillageControllerTest extends IntegrationTestSupport {

    @Autowired
    private AccessTokenService tokens;

    @Test
    void anonymousRequestRequiresLogin() {
        assertThat(rest.getForEntity("/api/village", String.class).getStatusCode())
                .isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void firstRequestPersistsLayoutAndLaterRequestsReturnIt() {
        long userId = newUser();
        String token = tokens.issueAccessToken(userId);

        VillageLayoutDto first = getVillage(token);

        assertThat(first.seed()).isBetween(1L, 0xFFFFFFFFL);
        assertThat(first.layoutVersion()).isEqualTo(1);
        assertThat(storedVillage(userId)).isEqualTo(first);
        assertThat(getVillage(token)).isEqualTo(first);
    }

    @Test
    void accountsOwnIndependentRowsAndCanReadTheLargestUnsignedSeed() {
        long firstId = newUser();
        long secondId = newUser();
        String firstToken = tokens.issueAccessToken(firstId);
        String secondToken = tokens.issueAccessToken(secondId);

        getVillage(firstToken);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM user_villages WHERE user_id = ?",
                Integer.class, secondId)).isZero();
        VillageLayoutDto second = getVillage(secondToken);
        assertThat(second.seed()).isBetween(1L, 0xFFFFFFFFL);
        assertThat(storedVillage(secondId)).isEqualTo(second);
        jdbc.update("UPDATE user_villages SET village_seed = 4294967295 WHERE user_id = ?", firstId);
        assertThat(getVillage(firstToken)).isEqualTo(new VillageLayoutDto(0xFFFFFFFFL, 1));
        assertThat(getVillage(secondToken)).isEqualTo(second);
    }

    @Test
    void simultaneousFirstRequestsReturnTheSamePersistedLayout() throws Exception {
        long userId = newUser();
        String token = tokens.issueAccessToken(userId);
        int clients = 6;
        var start = new CyclicBarrier(clients);
        try (var pool = Executors.newFixedThreadPool(clients)) {
            List<Future<VillageLayoutDto>> requests = new ArrayList<>();
            for (int i = 0; i < clients; i++) {
                requests.add(pool.submit(() -> {
                    start.await(10, TimeUnit.SECONDS);
                    return getVillage(token);
                }));
            }
            VillageLayoutDto first = requests.getFirst().get(30, TimeUnit.SECONDS);
            for (var request : requests) {
                assertThat(request.get(30, TimeUnit.SECONDS)).isEqualTo(first);
            }
            assertThat(storedVillage(userId)).isEqualTo(first);
        }
    }

    private long newUser() {
        String name = "village-" + UUID.randomUUID();
        String email = name + "@example.com";
        jdbc.update("INSERT INTO users (email, password_hash, display_name, email_verified) VALUES (?, ?, ?, 1)",
                email, "unused", name);
        return jdbc.queryForObject("SELECT id FROM users WHERE email = ?", Long.class, email);
    }

    private VillageLayoutDto getVillage(String token) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        var response = rest.exchange("/api/village", HttpMethod.GET, new HttpEntity<>(headers),
                VillageLayoutDto.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).isNotNull();
        return response.getBody();
    }

    private VillageLayoutDto storedVillage(long userId) {
        return jdbc.queryForObject("SELECT village_seed, layout_version FROM user_villages WHERE user_id = ?",
                (rs, row) -> new VillageLayoutDto(rs.getLong("village_seed"), rs.getInt("layout_version")), userId);
    }
}
