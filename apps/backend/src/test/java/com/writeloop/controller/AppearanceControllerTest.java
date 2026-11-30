package com.writeloop.controller;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.support.IntegrationTestSupport;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.crypto.password.PasswordEncoder;

/**
 * 플레이어 캐릭터 외모 API: 조회(처음 고르기 필요 여부), 고르기 저장(처음에는 기본만, 그 뒤에는 기본·가진 것),
 * 특별 모양 구매(룹 차감과 소유를 함께, 실패하면 아무것도 바뀌지 않음), 로그인한 계정만, 아이템 목록에 외모가 보이는지.
 * 목록 값: 처음 값 look-hair-buzz-cut·look-eyes-basic·look-nose-none·look-mouth-basic·look-skin-basic·look-hair-color-basic,
 * 기본 look-eyes-round·look-skin-tan, 특별 look-hair-spiky·look-eyes-star·look-hair-color-pink(임시 가격 100).
 */
class AppearanceControllerTest extends IntegrationTestSupport {

    private static final ObjectMapper JSON = new ObjectMapper();

    @Autowired
    private PasswordEncoder passwordEncoder;

    private final HttpClient client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build();

    @Test
    void newAccountNeedsFirstPickAndSeesDefaults() throws Exception {
        TestUser u = newUser("get");
        HttpResponse<String> r = send(u.token(), "GET", "/api/appearance", null);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        JsonNode b = JSON.readTree(r.body());
        List<String> keys = new ArrayList<>();
        b.fieldNames().forEachRemaining(keys::add);
        assertThat(keys).containsExactly("look", "owned", "needsFirstPick");
        assertThat(b.path("needsFirstPick").asBoolean()).isTrue();
        assertThat(b.path("owned").size()).isZero();
        assertThat(lookOf(b)).containsExactlyEntriesOf(defaults());
        assertThat(lookRows(u.id())).isZero();
    }

    @Test
    void loginRequired() throws Exception {
        assertThat(send(null, "GET", "/api/appearance", null).statusCode()).isEqualTo(401);
        assertThat(send(null, "PUT", "/api/appearance/look", look("hair", "look-hair-buzz-cut")).statusCode()).isEqualTo(401);
        assertThat(send(null, "POST", "/api/appearance/purchases", purchase("look-hair-spiky", 100)).statusCode()).isEqualTo(401);
    }

    @Test
    void firstPickSavesBasicsAndKeepsMissingSlotsAtDefault() throws Exception {
        TestUser u = newUser("first");
        Map<String, Object> body = look("eyes", "look-eyes-round");
        body.put("skin", "look-skin-tan");
        HttpResponse<String> r = send(u.token(), "PUT", "/api/appearance/look", body);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        JsonNode b = JSON.readTree(r.body());
        assertThat(b.path("needsFirstPick").asBoolean()).isFalse();
        Map<String, String> expected = defaults();
        expected.put("eyes", "look-eyes-round");
        expected.put("skin", "look-skin-tan");
        assertThat(lookOf(b)).containsExactlyEntriesOf(expected);
        assertThat(lookRows(u.id())).isEqualTo(1);
        JsonNode fromGet = JSON.readTree(send(u.token(), "GET", "/api/appearance", null).body());
        assertThat(fromGet).isEqualTo(b);
    }

    @Test
    void firstPickRejectsSpecialEvenIfOwned() throws Exception {
        TestUser u = newUser("first-special");
        setBalance(u, 500);
        assertThat(send(u.token(), "POST", "/api/appearance/purchases", purchase("look-hair-spiky", 100)).statusCode()).isEqualTo(200);
        Map<String, Object> body = look("hair", "look-hair-spiky");
        body.put("eyes", "look-eyes-round");
        assertInvalid(u, body);
        assertThat(lookRows(u.id())).isZero();
        assertThat(JSON.readTree(send(u.token(), "GET", "/api/appearance", null).body()).path("needsFirstPick").asBoolean()).isTrue();
    }

    @Test
    void laterSaveAllowsOwnedSpecialButNotUnownedSpecial() throws Exception {
        TestUser u = newUser("later");
        assertThat(send(u.token(), "PUT", "/api/appearance/look", look("eyes", "look-eyes-round")).statusCode()).isEqualTo(200);
        assertInvalid(u, look("hair", "look-hair-spiky"));
        setBalance(u, 500);
        assertThat(send(u.token(), "POST", "/api/appearance/purchases", purchase("look-hair-spiky", 100)).statusCode()).isEqualTo(200);
        HttpResponse<String> r = send(u.token(), "PUT", "/api/appearance/look", look("hair", "look-hair-spiky"));
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        Map<String, String> expected = defaults();
        expected.put("eyes", "look-eyes-round");
        expected.put("hair", "look-hair-spiky");
        assertThat(lookOf(JSON.readTree(r.body()))).containsExactlyEntriesOf(expected);
        // 기본으로 되돌리는 것도 무료다
        HttpResponse<String> back = send(u.token(), "PUT", "/api/appearance/look", look("hair", "look-hair-buzz-cut"));
        assertThat(lookOf(JSON.readTree(back.body())).get("hair")).isEqualTo("look-hair-buzz-cut");
        assertThat(balanceRow(u.id())).isEqualTo(400);
    }

    @Test
    void saveRejectsUnknownWrongSlotAndNonAppearanceIds() throws Exception {
        TestUser u = newUser("invalid");
        assertInvalid(u, look("hair", "look-nope"));
        assertInvalid(u, look("hair", "look-eyes-round"));
        assertInvalid(u, look("hair", "capOrange"));
        // 하나라도 틀리면 맞는 부위도 저장하지 않는다
        Map<String, Object> mixed = look("eyes", "look-eyes-round");
        mixed.put("nose", "look-hair-spiky");
        assertInvalid(u, mixed);
        assertThat(lookRows(u.id())).isZero();
    }

    @Test
    void purchaseSpendsLoopPointsAndGrantsOwnership() throws Exception {
        TestUser u = newUser("buy");
        setBalance(u, 250);
        HttpResponse<String> r = send(u.token(), "POST", "/api/appearance/purchases", purchase("look-eyes-star", 100));
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        JsonNode b = JSON.readTree(r.body());
        List<String> keys = new ArrayList<>();
        b.fieldNames().forEachRemaining(keys::add);
        assertThat(keys).containsExactly("itemId", "price", "balance", "appearance");
        assertThat(b.path("itemId").asText()).isEqualTo("look-eyes-star");
        assertThat(b.path("price").asInt()).isEqualTo(100);
        assertThat(b.path("balance").asInt()).isEqualTo(150);
        JsonNode owned = b.path("appearance").path("owned");
        assertThat(owned.size()).isEqualTo(1);
        assertThat(owned.get(0).path("itemId").asText()).isEqualTo("look-eyes-star");
        assertThat(owned.get(0).path("slot").asText()).isEqualTo("eyes");
        assertThat(owned.get(0).path("acquiredAt").isTextual()).isTrue();
        // 사는 것만으로 고른 모양은 바뀌지 않는다
        assertThat(lookOf(b.path("appearance"))).containsExactlyEntriesOf(defaults());
        assertThat(balanceRow(u.id())).isEqualTo(150);
        assertThat(ownedRows(u.id())).containsExactly("look-eyes-star");
        assertThat(purchaseEntries(u.id())).containsExactly("PURCHASE:appearance-look-eyes-star:-100");
    }

    @Test
    void purchaseFailuresChangeNothing() throws Exception {
        TestUser u = newUser("buy-fail");
        setBalance(u, 99);
        rejected(u, purchase("look-eyes-star", 100), 409, "NOT_ENOUGH_LOOP_POINTS", 99, List.of());
        rejected(u, purchase("look-nope", 100), 404, "APPEARANCE_NOT_FOUND", 99, List.of());
        rejected(u, purchase("capOrange", 60), 404, "APPEARANCE_NOT_FOUND", 99, List.of());
        rejected(u, purchase("look-eyes-round", 0), 409, "NOT_FOR_SALE", 99, List.of());
        rejected(u, purchase("look-eyes-star", 90), 409, "PRICE_CHANGED", 99, List.of());
        rejected(u, purchase(null, 100), 400, "INVALID_ORDER", 99, List.of());
        rejected(u, purchase("look-eyes-star", null), 400, "INVALID_ORDER", 99, List.of());

        setBalance(u, 300);
        assertThat(send(u.token(), "POST", "/api/appearance/purchases", purchase("look-eyes-star", 100)).statusCode()).isEqualTo(200);
        HttpResponse<String> again = send(u.token(), "POST", "/api/appearance/purchases", purchase("look-eyes-star", 100));
        assertThat(again.statusCode()).as(again.body()).isEqualTo(409);
        assertThat(JSON.readTree(again.body()).path("code").asText()).isEqualTo("ALREADY_OWNED");
        assertThat(balanceRow(u.id())).isEqualTo(200);
        assertThat(ownedRows(u.id())).containsExactly("look-eyes-star");
    }

    @Test
    void catalogListsAppearanceWithTierAndDefault() throws Exception {
        HttpResponse<String> r = send(null, "GET", "/api/catalog", null);
        assertThat(r.statusCode()).isEqualTo(200);
        JsonNode buzz = null;
        JsonNode spiky = null;
        JsonNode cap = null;
        for (JsonNode item : JSON.readTree(r.body()).path("items")) {
            switch (item.path("id").asText()) {
                case "look-hair-buzz-cut" -> buzz = item;
                case "look-hair-spiky" -> spiky = item;
                case "capOrange" -> cap = item;
                default -> { }
            }
        }
        assertThat(buzz.path("kind").asText()).isEqualTo("appearance");
        assertThat(buzz.path("slot").asText()).isEqualTo("hair");
        assertThat(buzz.path("tier").asText()).isEqualTo("basic");
        assertThat(buzz.path("isDefault").asBoolean()).isTrue();
        assertThat(buzz.path("price").asInt()).isEqualTo(0);
        assertThat(spiky.path("tier").asText()).isEqualTo("special");
        assertThat(spiky.path("isDefault").asBoolean(true)).isFalse();
        assertThat(spiky.path("isDefault").isBoolean()).isTrue();
        assertThat(spiky.path("price").asInt()).isEqualTo(100);
        assertThat(cap.has("tier")).isFalse();
        assertThat(cap.has("isDefault")).isFalse();
    }

    private void assertInvalid(TestUser u, Map<String, Object> body) throws Exception {
        HttpResponse<String> r = send(u.token(), "PUT", "/api/appearance/look", body);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(400);
        assertThat(JSON.readTree(r.body()).path("code").asText()).isEqualTo("APPEARANCE_INVALID");
    }

    private void rejected(TestUser u, Map<String, Object> body, int status, String code, int balance, List<String> owned) throws Exception {
        JsonNode before = JSON.readTree(send(u.token(), "GET", "/api/appearance", null).body());
        HttpResponse<String> r = send(u.token(), "POST", "/api/appearance/purchases", body);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(status);
        assertThat(JSON.readTree(r.body()).path("code").asText()).isEqualTo(code);
        assertThat(balanceRow(u.id())).isEqualTo(balance);
        assertThat(ownedRows(u.id())).isEqualTo(owned);
        assertThat(purchaseEntries(u.id())).isEmpty();
        assertThat(JSON.readTree(send(u.token(), "GET", "/api/appearance", null).body())).isEqualTo(before);
    }

    private static Map<String, String> defaults() {
        Map<String, String> m = new LinkedHashMap<>();
        m.put("hair", "look-hair-buzz-cut");
        m.put("eyes", "look-eyes-basic");
        m.put("nose", "look-nose-none");
        m.put("mouth", "look-mouth-basic");
        m.put("skin", "look-skin-basic");
        m.put("hairColor", "look-hair-color-basic");
        return m;
    }

    private static Map<String, String> lookOf(JsonNode appearance) {
        Map<String, String> m = new LinkedHashMap<>();
        appearance.path("look").fields().forEachRemaining(e -> m.put(e.getKey(), e.getValue().isNull() ? null : e.getValue().asText()));
        return m;
    }

    private static Map<String, Object> look(String slot, String id) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put(slot, id);
        return m;
    }

    private static Map<String, Object> purchase(String itemId, Integer price) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("itemId", itemId);
        m.put("price", price);
        return m;
    }

    private void setBalance(TestUser u, int balance) throws Exception {
        assertThat(send(u.token(), "GET", "/api/loop-points", null).statusCode()).isEqualTo(200);
        jdbc.update("UPDATE loop_point_balances SET balance = ? WHERE user_id = ?", balance, u.id());
    }

    private int balanceRow(long id) {
        return jdbc.queryForObject("SELECT balance FROM loop_point_balances WHERE user_id = ?", Integer.class, id);
    }

    private int lookRows(long id) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM appearance_looks WHERE user_id = ?", Integer.class, id);
    }

    private List<String> ownedRows(long id) {
        return jdbc.queryForList("SELECT item_id FROM appearance_items WHERE user_id = ? ORDER BY id", String.class, id);
    }

    private List<String> purchaseEntries(long id) {
        return jdbc.queryForList(
                "SELECT CONCAT(reason, ':', source_key, ':', amount) FROM loop_point_entries WHERE user_id = ? AND amount < 0 ORDER BY id",
                String.class, id);
    }

    private record TestUser(long id, String token) {
    }

    private TestUser newUser(String tag) throws Exception {
        String suffix = UUID.randomUUID().toString().replace("-", "").substring(0, 20);
        String email = "appearance-" + tag + "-" + suffix + "@example.com";
        String password = "pass-" + suffix;
        jdbc.update(
                "INSERT INTO users (email, password_hash, display_name, email_verified, verified_at) VALUES (?, ?, ?, 1, NOW())",
                email, passwordEncoder.encode(password), "appearance-" + suffix);
        long id = jdbc.queryForObject("SELECT id FROM users WHERE email = ?", Long.class, email);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("email", email);
        body.put("password", password);
        HttpResponse<String> login = send(null, "POST", "/api/auth/token/login", body);
        assertThat(login.statusCode()).as(login.body()).isEqualTo(200);
        return new TestUser(id, JSON.readTree(login.body()).path("accessToken").asText());
    }

    private HttpResponse<String> send(String token, String method, String path, Map<String, Object> body) throws Exception {
        HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(rest.getRootUri() + path));
        if (body == null) {
            b.method(method, HttpRequest.BodyPublishers.noBody());
        } else {
            b.header("Content-Type", "application/json")
                    .method(method, HttpRequest.BodyPublishers.ofString(JSON.writeValueAsString(body)));
        }
        if (token != null) {
            b.header("Authorization", "Bearer " + token);
        }
        return client.send(b.build(), HttpResponse.BodyHandlers.ofString());
    }
}
