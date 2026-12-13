package com.writeloop.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.writeloop.dto.VillageOutdoorDto.Placed;
import com.writeloop.service.AccessTokenService;
import com.writeloop.service.AccountDataPurgeService;
import com.writeloop.service.LoopPointService;
import com.writeloop.support.IntegrationTestSupport;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.http.HttpMethod.GET;
import static org.springframework.http.HttpMethod.POST;
import static org.springframework.http.HttpMethod.PUT;

class VillageOutdoorIntegrationTest extends IntegrationTestSupport {
    private static final String API = "/api/village/outdoor";
    private static final String STONE = "stepping-stones";
    private static final String PLANK = "plank-walkway";
    @Autowired AccessTokenService tokens;
    @Autowired AccountDataPurgeService purge;

    @Test
    void allEndpointsRequireLogin() {
        assertThat(call(null, GET, null).getStatusCode().value()).isEqualTo(401);
        assertThat(call(null, POST, Map.of("propId", STONE)).getStatusCode().value()).isEqualTo(401);
        assertThat(call(null, PUT, Map.of("placed", List.of())).getStatusCode().value()).isEqualTo(401);
    }

    @Test
    void startsEmptyAndChargesExactlyOncePerPurchase() {
        long user = user();
        var initial = ok(user, GET, null);
        assertThat(initial.required("balance").asInt()).isEqualTo(LoopPointService.START_GIFT);
        assertThat(initial.required("maxPlaced").asInt()).isEqualTo(80);
        assertThat(initial.required("catalog").size()).isEqualTo(34);
        assertThat(initial.required("placed").isEmpty()).isTrue();
        for (var product : initial.required("catalog")) {
            String id = product.required("propId").asText();
            assertThat(initial.required("ownedCounts").required(id).intValue()).isZero();
            assertThat(initial.required("pocketCounts").required(id).intValue()).isZero();
        }

        var first = ok(user, POST, Map.of("propId", STONE));
        assertThat(first.at("/ownedCounts/" + STONE).intValue()).isEqualTo(1);
        var next = buy(user, STONE, 3);
        assertThat(next.required("balance").intValue()).isEqualTo(LoopPointService.START_GIFT - 120);
        assertThat(next.at("/ownedCounts/" + STONE).intValue()).isEqualTo(4);
        assertThat(next.at("/pocketCounts/" + STONE).intValue()).isEqualTo(4);
        error(user, POST, Map.of("propId", "rock-spring-pool"), 409, "NOT_ENOUGH_LOOP_POINTS");
        assertThat(ok(user, GET, null)).isEqualTo(next);
        assertThat(charges(user)).containsExactlyInAnyOrder(-30, -90);
    }

    @Test
    void rejectsInvalidOrdersWithoutSpending() {
        long user = user();
        var before = ok(user, GET, null);
        for (Object count : List.of(0, -1, 11, 1.5, "2", true, 4294967297L)) {
            error(user, POST, Map.of("propId", STONE, "quantity", count), 400, "INVALID_OUTDOOR_QUANTITY");
        }
        error(user, POST, Map.of("propId", "pond-lilypads"), 400, "UNKNOWN_OUTDOOR_PROP");
        error(user, POST, Map.of(), 400, "UNKNOWN_OUTDOOR_PROP");
        assertThat(ok(user, GET, null)).isEqualTo(before);
        assertThat(charges(user)).isEmpty();
    }

    @Test
    void concurrentPurchasesCannotExceedForty() throws Exception {
        long user = fundedUser();
        for (int i = 0; i < 3; i++) buy(user, STONE, 10);
        var start = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var orders = IntStream.range(0, 2).mapToObj(i -> pool.submit(() -> {
                start.await();
                return call(user, POST, Map.of("propId", STONE, "quantity", 10));
            })).toList();
            start.countDown();
            var responses = List.of(orders.getFirst().get(20, TimeUnit.SECONDS), orders.getLast().get(20, TimeUnit.SECONDS));
            assertThat(responses).extracting(r -> r.getStatusCode().value()).containsExactlyInAnyOrder(200, 409);
            var conflict = responses.stream().filter(r -> r.getStatusCode().value() == 409).findFirst().orElseThrow();
            assertThat(conflict.getBody().required("code").asText()).isEqualTo("OUTDOOR_OWNED_LIMIT");
        }
        var state = ok(user, GET, null);
        assertThat(state.at("/ownedCounts/" + STONE).intValue()).isEqualTo(40);
        assertThat(state.required("balance").intValue()).isEqualTo(3000 - 1200);
        assertThat(charges(user)).containsExactly(-300, -300, -300, -300);
    }

    @Test
    void replacementPickupAndPurgeAreScopedToOneUserEvenWithSameClientId() {
        long owner = user(), neighbor = user();
        buy(owner, STONE, 2);
        buy(neighbor, PLANK, 1);
        var first = new Placed("same", STONE, 1000, -1000, -0.5);
        var second = new Placed("SAME", STONE, -1.25, 0.25, 3.14);
        var saved = place(owner, List.of(first, second));
        assertThat(saved.at("/pocketCounts/" + STONE).intValue()).isZero();
        var other = place(neighbor, List.of(new Placed("same", PLANK, 0, 2, 0)));
        assertThat(ok(owner, GET, null)).isEqualTo(saved);
        var moved = place(owner, List.of(new Placed("same", STONE, 3.5, 0, 1.57)));
        assertThat(moved.at("/pocketCounts/" + STONE).intValue()).isEqualTo(1);
        assertThat(ok(owner, GET, null)).isEqualTo(moved);
        assertThat(place(owner, List.of()).at("/pocketCounts/" + STONE).intValue()).isEqualTo(2);
        assertThat(ok(owner, GET, null).required("placed").isEmpty()).isTrue();

        place(owner, List.of(first));
        purge.purgeUserData(owner);
        assertThat(jdbc.queryForObject("select count(*) from user_village_outdoor_props where user_id=?", Integer.class, owner)).isZero();
        assertThat(jdbc.queryForObject("select count(*) from user_outdoor_prop_inventory where user_id=?", Integer.class, owner)).isZero();
        assertThat(ok(neighbor, GET, null)).isEqualTo(other);
    }

    @Test
    void invalidReplacementLeavesExistingLayoutUntouched() {
        long user = user();
        buy(user, STONE, 1);
        var stone = new Placed("one", STONE, 0, 0, 0);
        var saved = place(user, List.of(stone));
        error(user, PUT, Map.of("placed", List.of(stone, stone)), 400, "INVALID_OUTDOOR_LAYOUT");
        error(user, PUT, Map.of("placed", List.of(stone, new Placed("two", STONE, 0, 0, 0))), 409, "OUTDOOR_NOT_OWNED");
        error(user, PUT, Map.of("placed", List.of(new Placed("a", PLANK, 0, 0, 0))), 409, "OUTDOOR_NOT_OWNED");
        error(user, PUT, Map.of("placed", List.of(new Placed("a", "pond-lilypads", 0, 0, 0))), 400, "UNKNOWN_OUTDOOR_PROP");
        error(user, PUT, Map.of(), 400, "INVALID_OUTDOOR_LAYOUT");
        error(user, PUT, Map.of("placed", "invalid"), 400, "INVALID_OUTDOOR_REQUEST");
        for (Object bad : List.of(new Placed(" ", STONE, 0, 0, 0), new Placed("x".repeat(65), STONE, 0, 0, 0),
                new Placed("a", STONE, -1000.01, 0, 0), new Placed("a", STONE, 0, 1001, 0),
                new Placed("a", STONE, 0, 0, Double.NaN), new Placed("a", STONE, Double.POSITIVE_INFINITY, 0, 0),
                Map.of("id", "a", "propId", STONE, "x", 1, "z", 0))) {
            error(user, PUT, Map.of("placed", List.of(bad)), 400, "INVALID_OUTDOOR_LAYOUT");
        }
        assertThat(ok(user, GET, null)).isEqualTo(saved);
    }

    @Test
    void acceptsEightyAndRejectsEightyOneEvenWhenOwned() {
        long user = fundedUser();
        for (int i = 0; i < 4; i++) {
            buy(user, STONE, 10);
            buy(user, PLANK, 10);
        }
        buy(user, "log-stool", 1);
        var rows = new ArrayList<Placed>();
        for (int i = 0; i < 80; i++) rows.add(new Placed("id-" + i, i < 40 ? STONE : PLANK, i, 0, 0));
        var saved = place(user, rows);
        rows.add(new Placed("id-80", "log-stool", 80, 0, 0));
        error(user, PUT, Map.of("placed", rows), 400, "INVALID_OUTDOOR_LAYOUT");
        assertThat(ok(user, GET, null)).isEqualTo(saved);
    }

    private long user() {
        String email = UUID.randomUUID() + "@example.test";
        jdbc.update("insert into users(email,password_hash,display_name) values (?,'unused',?)", email, "outdoor-" + UUID.randomUUID());
        return jdbc.queryForObject("select id from users where email=?", Long.class, email);
    }

    private long fundedUser() {
        long id = user();
        ok(id, GET, null);
        jdbc.update("update loop_point_balances set balance=3000 where user_id=?", id);
        return id;
    }

    private List<Integer> charges(long id) {
        return jdbc.queryForList("select amount from loop_point_entries where user_id=? and reason='OUTDOOR_PROP_PURCHASE'",
                Integer.class, id);
    }

    private JsonNode buy(long id, String prop, int count) {
        return ok(id, POST, Map.of("propId", prop, "quantity", count));
    }

    private JsonNode place(long id, List<Placed> placed) {
        return ok(id, PUT, Map.of("placed", placed));
    }

    private void error(long id, HttpMethod method, Object body, int status, String code) {
        var result = call(id, method, body);
        assertThat(result.getStatusCode().value()).as(result.toString()).isEqualTo(status);
        assertThat(result.getBody().required("code").asText()).isEqualTo(code);
        assertThat(result.getBody().required("message").asText()).isNotBlank();
    }

    private JsonNode ok(long id, HttpMethod method, Object body) {
        var result = call(id, method, body);
        assertThat(result.getStatusCode().value()).as(result.toString()).isEqualTo(200);
        return result.getBody();
    }

    private ResponseEntity<JsonNode> call(Long id, HttpMethod method, Object body) {
        var headers = new HttpHeaders();
        if (id != null) headers.setBearerAuth(tokens.issueAccessToken(id));
        String path = method == GET ? API : API + (method == POST ? "/purchases" : "/placed");
        return rest.exchange(path, method, new HttpEntity<>(body, headers), JsonNode.class);
    }
}
