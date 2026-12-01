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
 * 모양은 부위와 part(앱의 부품·색 id)로 가리킨다. 목록 값: 처음 값 hair buzz-cut·eyes button·nose none·mouth classic·skin peach·hairColor ink,
 * 기본 eyes sharp·skin wheat, 특별 hair curl-cloud(120룹)·eyes wink-charm(80룹).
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
    void legacyLookIsNormalizedOnReadAndPartialSave() throws Exception {
        TestUser u = newUser("legacy");
        jdbc.update("INSERT INTO appearance_looks (user_id,hair_item,eyes_item,nose_item,mouth_item,skin_item,hair_color_item,chosen_at,updated_at) "
                + "VALUES (?, 'crop', 'pebble', 'none', 'smile', 'peach', 'ink', NOW(), NOW())", u.id());
        jdbc.update("INSERT INTO appearance_items (user_id,item_id,acquired_at) VALUES (?, 'look-mouth-kitty', NOW()), (?, 'look-hair-ponytail', NOW())", u.id(), u.id());
        JsonNode legacy = JSON.readTree(send(u.token(), "GET", "/api/appearance", null).body());
        assertThat(legacy.path("owned").size()).isZero();
        assertThat(lookOf(legacy)).isEqualTo(defaults());
        Map<String, String> expected = defaults();
        expected.put("skin", "amber");
        for (String mouth : new String[]{null, "", "smile", "classic"}) {
            Map<String, Object> request = look("skin", "amber");
            if (mouth != null) request.put("mouth", mouth);
            HttpResponse<String> response = send(u.token(), "PUT", "/api/appearance/look", request);
            assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
            assertThat(lookOf(JSON.readTree(response.body()))).isEqualTo(expected);
            assertThat(jdbc.queryForObject("SELECT CONCAT_WS('/',hair_item,eyes_item,nose_item,mouth_item) FROM appearance_looks WHERE user_id = ?",
                    String.class, u.id())).isEqualTo("buzz-cut/button/triangle/classic");
        }
        assertInvalid(u, look("hair", "crop"));
        assertInvalid(u, look("eyes", "pebble"));
        assertInvalid(u, look("nose", "none"));
        assertInvalid(u, look("skin", "unknown"));
        assertInvalid(u, look("hairColor", "unknown"));
    }

    @Test
    void loginRequired() throws Exception {
        assertThat(send(null, "GET", "/api/appearance", null).statusCode()).isEqualTo(401);
        assertThat(send(null, "PUT", "/api/appearance/look", look("hair", "buzz-cut")).statusCode()).isEqualTo(401);
        assertThat(send(null, "POST", "/api/appearance/purchases", purchase("hair", "curl-cloud", 120)).statusCode()).isEqualTo(401);
    }

    @Test
    void firstPickSavesBasicsAndKeepsMissingSlotsAtDefault() throws Exception {
        TestUser u = newUser("first");
        Map<String, Object> body = look("eyes", "sharp");
        body.put("skin", "wheat");
        HttpResponse<String> r = send(u.token(), "PUT", "/api/appearance/look", body);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        JsonNode b = JSON.readTree(r.body());
        assertThat(b.path("needsFirstPick").asBoolean()).isFalse();
        Map<String, String> expected = defaults();
        expected.put("eyes", "sharp");
        expected.put("skin", "wheat");
        assertThat(lookOf(b)).containsExactlyEntriesOf(expected);
        assertThat(lookRows(u.id())).isEqualTo(1);
        JsonNode fromGet = JSON.readTree(send(u.token(), "GET", "/api/appearance", null).body());
        assertThat(fromGet).isEqualTo(b);
    }

    @Test
    void firstPickSaveKeepsLookChosenFirstOnAnotherDevice() throws Exception {
        TestUser u = newUser("first-twice");
        // 기기 A가 먼저 처음 고르기를 마친다
        HttpResponse<String> a = send(u.token(), "PUT", "/api/appearance/look?firstPick=true", look("hair", "spiky-crop"));
        assertThat(a.statusCode()).as(a.body()).isEqualTo(200);
        // 같이 열어 둔 기기 B의 처음 고르기 저장은 A의 외모를 덮지 않고 지금 외모를 돌려준다
        HttpResponse<String> b = send(u.token(), "PUT", "/api/appearance/look?firstPick=true", look("hair", "bob"));
        assertThat(b.statusCode()).as(b.body()).isEqualTo(200);
        JsonNode body = JSON.readTree(b.body());
        assertThat(body.path("needsFirstPick").asBoolean()).isFalse();
        assertThat(lookOf(body)).containsEntry("hair", "spiky-crop");
        assertThat(lookOf(JSON.readTree(send(u.token(), "GET", "/api/appearance", null).body()))).containsEntry("hair", "spiky-crop");
        // 처음 고르기가 아닌 저장(거울 창)은 지금처럼 바꾼다
        HttpResponse<String> later = send(u.token(), "PUT", "/api/appearance/look", look("hair", "bob"));
        assertThat(lookOf(JSON.readTree(later.body()))).containsEntry("hair", "bob");
    }

    @Test
    void concurrentFirstPicksKeepOneChoice() throws Exception {
        TestUser u = newUser("first-race");
        List<HttpResponse<String>> r = together(
                () -> send(u.token(), "PUT", "/api/appearance/look?firstPick=true", look("hair", "spiky-crop")),
                () -> send(u.token(), "PUT", "/api/appearance/look?firstPick=true", look("hair", "bob")));
        assertThat(r.stream().map(HttpResponse::statusCode).toList()).containsOnly(200);
        String kept = lookOf(JSON.readTree(send(u.token(), "GET", "/api/appearance", null).body())).get("hair");
        assertThat(kept).isIn("spiky-crop", "bob");
        // 두 응답 모두 남은 하나의 선택을 돌려준다
        for (HttpResponse<String> each : r) assertThat(lookOf(JSON.readTree(each.body()))).containsEntry("hair", kept);
        assertThat(lookRows(u.id())).isEqualTo(1);
    }

    @Test
    void concurrentSavesOfDifferentSlotsKeepBoth() throws Exception {
        TestUser u = newUser("concurrent");
        // 처음 저장이 겹쳐도 외모 행은 하나다
        List<HttpResponse<String>> first = together(
                () -> send(u.token(), "PUT", "/api/appearance/look", look("hair", "spiky-crop")),
                () -> send(u.token(), "PUT", "/api/appearance/look", look("eyes", "sharp")));
        assertThat(first.stream().map(HttpResponse::statusCode).toList()).as("%s", first.stream().map(HttpResponse::body).toList()).containsOnly(200);
        assertThat(lookRows(u.id())).isEqualTo(1);
        assertThat(lookOf(JSON.readTree(send(u.token(), "GET", "/api/appearance", null).body()))).containsEntry("hair", "spiky-crop").containsEntry("eyes", "sharp");
        // 두 기기가 서로 다른 부위(머리 모양, 눈)를 동시에 바꿔도 둘 다 남는다(여러 번 겨룬다)
        String[][] rounds = {{"bob", "relaxed"}, {"long-straight", "happy-arc"}, {"side-part", "round-lash"}, {"soft-fringe", "sharp"}, {"spiky-crop", "relaxed"}, {"bob", "round-lash"}};
        for (String[] round : rounds) {
            List<HttpResponse<String>> r = together(
                    () -> send(u.token(), "PUT", "/api/appearance/look", look("hair", round[0])),
                    () -> send(u.token(), "PUT", "/api/appearance/look", look("eyes", round[1])));
            assertThat(r.stream().map(HttpResponse::statusCode).toList()).containsOnly(200);
            Map<String, String> now = lookOf(JSON.readTree(send(u.token(), "GET", "/api/appearance", null).body()));
            assertThat(now).as("round %s", String.join(",", round)).containsEntry("hair", round[0]).containsEntry("eyes", round[1]);
        }
    }

    /** 요청 둘을 동시에 보낸다(같이 출발). */
    private List<HttpResponse<String>> together(java.util.concurrent.Callable<HttpResponse<String>> a, java.util.concurrent.Callable<HttpResponse<String>> b) throws Exception {
        java.util.concurrent.CountDownLatch start = new java.util.concurrent.CountDownLatch(1);
        java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(2);
        try {
            List<java.util.concurrent.Future<HttpResponse<String>>> futures = new ArrayList<>();
            for (java.util.concurrent.Callable<HttpResponse<String>> call : List.of(a, b)) {
                futures.add(pool.submit(() -> {
                    start.await();
                    return call.call();
                }));
            }
            start.countDown();
            List<HttpResponse<String>> out = new ArrayList<>();
            for (java.util.concurrent.Future<HttpResponse<String>> f : futures) out.add(f.get(60, java.util.concurrent.TimeUnit.SECONDS));
            return out;
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void firstPickRejectsSpecialEvenIfOwned() throws Exception {
        TestUser u = newUser("first-special");
        setBalance(u, 500);
        assertThat(send(u.token(), "POST", "/api/appearance/purchases", purchase("hair", "curl-cloud", 120)).statusCode()).isEqualTo(200);
        Map<String, Object> body = look("hair", "curl-cloud");
        body.put("eyes", "sharp");
        assertInvalid(u, body);
        assertThat(lookRows(u.id())).isZero();
        assertThat(JSON.readTree(send(u.token(), "GET", "/api/appearance", null).body()).path("needsFirstPick").asBoolean()).isTrue();
    }

    @Test
    void laterSaveAllowsOwnedSpecialButNotUnownedSpecial() throws Exception {
        TestUser u = newUser("later");
        assertThat(send(u.token(), "PUT", "/api/appearance/look", look("eyes", "sharp")).statusCode()).isEqualTo(200);
        assertInvalid(u, look("hair", "curl-cloud"));
        setBalance(u, 500);
        assertThat(send(u.token(), "POST", "/api/appearance/purchases", purchase("hair", "curl-cloud", 120)).statusCode()).isEqualTo(200);
        HttpResponse<String> r = send(u.token(), "PUT", "/api/appearance/look", look("hair", "curl-cloud"));
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        Map<String, String> expected = defaults();
        expected.put("eyes", "sharp");
        expected.put("hair", "curl-cloud");
        assertThat(lookOf(JSON.readTree(r.body()))).containsExactlyEntriesOf(expected);
        // 기본으로 되돌리는 것도 무료다
        HttpResponse<String> back = send(u.token(), "PUT", "/api/appearance/look", look("hair", "buzz-cut"));
        assertThat(lookOf(JSON.readTree(back.body())).get("hair")).isEqualTo("buzz-cut");
        assertThat(balanceRow(u.id())).isEqualTo(380);
    }

    @Test
    void saveRejectsUnknownWrongSlotAndNonAppearanceIds() throws Exception {
        TestUser u = newUser("invalid");
        assertInvalid(u, look("hair", "nope"));
        assertInvalid(u, look("hair", "sharp"));
        assertInvalid(u, look("hair", "capOrange"));
        // 목록 id(look-부위-part)가 아니라 part를 보낸다
        assertInvalid(u, look("hair", "look-hair-spiky-crop"));
        // 하나라도 틀리면 맞는 부위도 저장하지 않는다
        Map<String, Object> mixed = look("eyes", "sharp");
        mixed.put("nose", "curl-cloud");
        assertInvalid(u, mixed);
        assertThat(lookRows(u.id())).isZero();
    }

    @Test
    void purchaseSpendsLoopPointsAndGrantsOwnership() throws Exception {
        TestUser u = newUser("buy");
        setBalance(u, 250);
        HttpResponse<String> r = send(u.token(), "POST", "/api/appearance/purchases", purchase("eyes", "wink-charm", 80));
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        JsonNode b = JSON.readTree(r.body());
        List<String> keys = new ArrayList<>();
        b.fieldNames().forEachRemaining(keys::add);
        assertThat(keys).containsExactly("slot", "id", "price", "balance", "appearance");
        assertThat(b.path("slot").asText()).isEqualTo("eyes");
        assertThat(b.path("id").asText()).isEqualTo("wink-charm");
        assertThat(b.path("price").asInt()).isEqualTo(80);
        assertThat(b.path("balance").asInt()).isEqualTo(170);
        JsonNode owned = b.path("appearance").path("owned");
        assertThat(owned.size()).isEqualTo(1);
        assertThat(owned.get(0).path("slot").asText()).isEqualTo("eyes");
        assertThat(owned.get(0).path("id").asText()).isEqualTo("wink-charm");
        assertThat(owned.get(0).path("acquiredAt").isTextual()).isTrue();
        // 사는 것만으로 고른 모양은 바뀌지 않는다
        assertThat(lookOf(b.path("appearance"))).containsExactlyEntriesOf(defaults());
        assertThat(balanceRow(u.id())).isEqualTo(170);
        assertThat(ownedRows(u.id())).containsExactly("look-eyes-wink-charm");
        assertThat(purchaseEntries(u.id())).containsExactly("PURCHASE:appearance-look-eyes-wink-charm:-80");
    }

    @Test
    void purchaseFailuresChangeNothing() throws Exception {
        TestUser u = newUser("buy-fail");
        setBalance(u, 79);
        rejected(u, purchase("eyes", "wink-charm", 80), 409, "NOT_ENOUGH_LOOP_POINTS", 79, List.of());
        rejected(u, purchase("mouth", "kitty", 70), 404, "APPEARANCE_NOT_FOUND", 79, List.of());
        rejected(u, purchase("nose", "bridge", 60), 404, "APPEARANCE_NOT_FOUND", 79, List.of());
        rejected(u, purchase("eyes", "nope", 80), 404, "APPEARANCE_NOT_FOUND", 79, List.of());
        rejected(u, purchase("hair", "wink-charm", 80), 404, "APPEARANCE_NOT_FOUND", 79, List.of());
        rejected(u, purchase("hat", "capOrange", 60), 404, "APPEARANCE_NOT_FOUND", 79, List.of());
        rejected(u, purchase("eyes", "sharp", 0), 409, "NOT_FOR_SALE", 79, List.of());
        rejected(u, purchase("skin", "wheat", 0), 409, "NOT_FOR_SALE", 79, List.of());
        rejected(u, purchase("eyes", "wink-charm", 70), 409, "PRICE_CHANGED", 79, List.of());
        rejected(u, purchase(null, "wink-charm", 80), 400, "INVALID_ORDER", 79, List.of());
        rejected(u, purchase("eyes", null, 80), 400, "INVALID_ORDER", 79, List.of());
        rejected(u, purchase("eyes", "wink-charm", null), 400, "INVALID_ORDER", 79, List.of());

        setBalance(u, 300);
        assertThat(send(u.token(), "POST", "/api/appearance/purchases", purchase("eyes", "wink-charm", 80)).statusCode()).isEqualTo(200);
        HttpResponse<String> again = send(u.token(), "POST", "/api/appearance/purchases", purchase("eyes", "wink-charm", 80));
        assertThat(again.statusCode()).as(again.body()).isEqualTo(409);
        assertThat(JSON.readTree(again.body()).path("code").asText()).isEqualTo("ALREADY_OWNED");
        assertThat(balanceRow(u.id())).isEqualTo(220);
        assertThat(ownedRows(u.id())).containsExactly("look-eyes-wink-charm");
    }

    @Test
    void sameIdInDifferentSlotsIsKeptApart() throws Exception {
        TestUser u = newUser("same-id");
        Map<String, Object> body = look("skin", "chestnut");
        body.put("hairColor", "chestnut");
        body.put("nose", "small-button");
        HttpResponse<String> r = send(u.token(), "PUT", "/api/appearance/look", body);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        Map<String, String> look = lookOf(JSON.readTree(r.body()));
        assertThat(look.get("skin")).isEqualTo("chestnut");
        assertThat(look.get("hairColor")).isEqualTo("chestnut");
        assertThat(look.get("nose")).isEqualTo("small-button");
        assertThat(look.get("eyes")).isEqualTo("button");
    }

    @Test
    void catalogListsAppearanceWithPartTierAndDefault() throws Exception {
        HttpResponse<String> r = send(null, "GET", "/api/catalog", null);
        assertThat(r.statusCode()).isEqualTo(200);
        Map<String, JsonNode> byId = new LinkedHashMap<>();
        for (JsonNode item : JSON.readTree(r.body()).path("items")) {
            byId.put(item.path("id").asText(), item);
        }
        JsonNode buzz = byId.get("look-hair-buzz-cut");
        JsonNode curl = byId.get("look-hair-curl-cloud");
        JsonNode skin = byId.get("look-skin-peach");
        JsonNode cap = byId.get("capOrange");
        assertThat(buzz.path("kind").asText()).isEqualTo("appearance");
        assertThat(buzz.path("slot").asText()).isEqualTo("hair");
        assertThat(buzz.path("part").asText()).isEqualTo("buzz-cut");
        assertThat(buzz.path("tier").asText()).isEqualTo("basic");
        assertThat(buzz.path("isDefault").asBoolean()).isTrue();
        assertThat(buzz.path("price").isNull()).isTrue();
        assertThat(curl.path("part").asText()).isEqualTo("curl-cloud");
        assertThat(curl.path("tier").asText()).isEqualTo("special");
        assertThat(curl.path("isDefault").isBoolean()).isTrue();
        assertThat(curl.path("isDefault").asBoolean()).isFalse();
        assertThat(curl.path("price").asInt()).isEqualTo(120);
        assertThat(skin.path("name").asText()).isEqualTo("복숭아빛");
        assertThat(skin.path("draw").path("color").asText()).isEqualTo("#EFBA99");
        assertThat(skin.path("isDefault").asBoolean()).isTrue();
        assertThat(cap.has("part")).isFalse();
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
        m.put("hair", "buzz-cut");
        m.put("eyes", "button");
        m.put("nose", "triangle");
        m.put("mouth", "classic");
        m.put("skin", "peach");
        m.put("hairColor", "ink");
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

    private static Map<String, Object> purchase(String slot, String id, Integer price) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("slot", slot);
        m.put("id", id);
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
