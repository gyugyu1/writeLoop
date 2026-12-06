package com.writeloop.controller;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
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
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.crypto.password.PasswordEncoder;

/**
 * 마을 가구점 진열(GET /api/furniture-shop)과 계산대 주문(POST /api/furniture-shop/orders).
 * 진열과 가격은 catalog/furniture-shop-stock.json의 값이다(명세 private/specs/furniture-shop.md의 초안 가격).
 */
class FurnitureShopControllerTest extends IntegrationTestSupport {

    private static final ObjectMapper JSON = new ObjectMapper();
    /** 진열대 순서의 처음 진열(아무것도 가지지 않은 계정)과 가격. */
    private static final List<String> FULL_DISPLAY = List.of(
            "rainbootPlanter:60", "catPostDesk:220", "stargazerBed:320", "walnutBed:320", "grandmasFloorBedding:200", "cloudDesk:220");

    @Autowired
    private PasswordEncoder passwordEncoder;

    private final HttpClient client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build();

    @Test
    void guestSeesFullDisplayWithShopPrices() throws Exception {
        HttpResponse<String> r = send("GET", null, "/api/furniture-shop", null);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        assertThat(slots(JSON.readTree(r.body()))).isEqualTo(FULL_DISPLAY);
    }

    @Test
    void buyTwoAddsToStorageSpendsAndEmptiesThoseSlots() throws Exception {
        TestUser u = newUser("buy2");
        setBalance(u, 500);
        assertThat(slots(JSON.readTree(send("GET", u.token(), "/api/furniture-shop", null).body()))).isEqualTo(FULL_DISPLAY);

        HttpResponse<String> r = order(u, item("rainbootPlanter", 60), item("cloudDesk", 220));

        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        JsonNode b = JSON.readTree(r.body());
        assertThat(fieldNames(b)).containsExactly("items", "total", "balance", "layout", "shop");
        List<String> bought = new ArrayList<>();
        b.path("items").forEach(i -> bought.add(i.path("type").asText() + ":" + i.path("price").asInt() + ":" + i.path("itemId").asText()));
        assertThat(bought).containsExactly("rainbootPlanter:60:rainbootPlanter-1", "cloudDesk:220:cloudDesk-1");
        assertThat(b.path("total").asInt()).isEqualTo(280);
        assertThat(b.path("balance").asInt()).isEqualTo(220);
        assertThat(balanceRow(u.id())).isEqualTo(220);
        assertThat(purchases(u.id())).containsExactly("rainbootPlanter:60:rainbootPlanter-1", "cloudDesk:220:cloudDesk-1");
        assertThat(negativeAmounts(u.id())).containsExactly(-60, -220);
        // 보관함에 둘 다 들어 있다(응답의 배치와 저장된 배치가 같다)
        assertThat(storedIds(b.path("layout"))).containsExactly("rainbootPlanter-1", "cloudDesk-1");
        JsonNode saved = JSON.readTree(send("GET", u.token(), "/api/lobby-layout", null).body());
        assertThat(storedIds(saved)).containsExactly("rainbootPlanter-1", "cloudDesk-1");
        // 산 가구의 진열대는 빈다(응답의 진열과 다시 받은 진열이 같다)
        List<String> after = new ArrayList<>(FULL_DISPLAY);
        after.set(0, null);
        after.set(5, null);
        assertThat(slots(b.path("shop"))).isEqualTo(after);
        assertThat(slots(JSON.readTree(send("GET", u.token(), "/api/furniture-shop", null).body()))).isEqualTo(after);
    }

    @Test
    void ownedFurnitureIsNotOnDisplayAndCannotBeBoughtAgain() throws Exception {
        TestUser u = newUser("owned");
        setBalance(u, 1000);
        assertThat(order(u, item("walnutBed", 320)).statusCode()).isEqualTo(200);

        rejected(u, 680, 409, "NOT_ON_DISPLAY", "지금 진열하지 않은 가구예요.", item("walnutBed", 320));
    }

    @Test
    void furnitureNotInStockIsNotOnDisplay() throws Exception {
        TestUser u = newUser("notstock");
        setBalance(u, 1000);
        // 홈쇼핑 가구(bed)와 모르는 종류는 가구점 진열이 아니다
        rejected(u, 1000, 409, "NOT_ON_DISPLAY", "지금 진열하지 않은 가구예요.", item("bed", 300));
        rejected(u, 1000, 409, "NOT_ON_DISPLAY", "지금 진열하지 않은 가구예요.", item("nope", 10));
    }

    @Test
    void notEnoughLoopPointsBuysNothing() throws Exception {
        TestUser u = newUser("poor");
        setBalance(u, 279);
        rejected(u, 279, 409, "NOT_ENOUGH_LOOP_POINTS", "룹이 모자라요.", item("rainbootPlanter", 60), item("cloudDesk", 220));
    }

    @Test
    void balanceEqualToTotalIsEnough() throws Exception {
        TestUser u = newUser("exact");
        setBalance(u, 280);
        HttpResponse<String> r = order(u, item("rainbootPlanter", 60), item("cloudDesk", 220));
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        assertThat(balanceRow(u.id())).isEqualTo(0);
    }

    @Test
    void changedPriceBuysNothing() throws Exception {
        TestUser u = newUser("price");
        setBalance(u, 1000);
        rejected(u, 1000, 409, "PRICE_CHANGED", "가격이 바뀌었어요. 다시 확인해 주세요.", item("rainbootPlanter", 60), item("cloudDesk", 200));
    }

    @Test
    void invalidOrdersAreRejected() throws Exception {
        TestUser u = newUser("invalid");
        setBalance(u, 1000);
        String message = "주문 내용이 맞지 않아요.";
        rejectedBody(u, 1000, 400, "INVALID_ORDER", message, Map.of("items", List.of()));
        rejectedBody(u, 1000, 400, "INVALID_ORDER", message, Map.of());
        rejected(u, 1000, 400, "INVALID_ORDER", message, item("rainbootPlanter", 60), item("rainbootPlanter", 60));
        Map<String, Object> noPrice = new LinkedHashMap<>();
        noPrice.put("type", "rainbootPlanter");
        rejected(u, 1000, 400, "INVALID_ORDER", message, noPrice);
    }

    @Test
    void loginRequiredToOrder() throws Exception {
        HttpResponse<String> r = send("POST", null, "/api/furniture-shop/orders", items(item("rainbootPlanter", 60)));
        assertThat(r.statusCode()).isEqualTo(401);
    }

    @Test
    void expandedHouseSharesItsLastTwoSpacesBetweenBothShops() throws Exception {
        TestUser u = newUser("expanded");
        setBalance(u, 5000);
        var upgrade = send("POST", u.token(), "/api/house-upgrade/upgrades",
                Map.of("paymentMode", "INSTALLMENT", "targetLevel", 2, "downPayment", 0));
        assertThat(upgrade.statusCode()).as(upgrade.body()).isEqualTo(200);
        insertLayout(u.id(), 51); // 처음 배치 7개 + 보관 51개
        assertThat(order(u, item("rainbootPlanter", 60)).statusCode()).isEqualTo(200);

        JsonNode shop = JSON.readTree(send("GET", u.token(), "/api/home-shopping", null).body());
        JsonNode broadcast = shop.path("broadcast");
        int price = broadcast.path("type").asText().equals("bed") ? broadcast.path("salePrice").asInt() : 300;
        var lastSpace = send("POST", u.token(), "/api/home-shopping/orders", Map.of("type", "bed", "price", price));
        assertThat(lastSpace.statusCode()).as(lastSpace.body()).isEqualTo(200);
        assertThat(JSON.readTree(lastSpace.body()).at("/layout/stored").size()).isEqualTo(53);
        assertThat(order(u, item("cloudDesk", 220)).statusCode()).isEqualTo(409);
    }

    @Test
    void fullLayoutBuysNothing() throws Exception {
        TestUser u = newUser("full");
        setBalance(u, 1000);
        // 처음 배치 7개 + 보관함 32개 = 39개: 하나는 들어가지만 둘은 넘친다
        insertLayout(u.id(), 32);

        rejected(u, 1000, 409, "LAYOUT_FULL", "가구는 40개까지 둘 수 있어요.", item("rainbootPlanter", 60), item("cloudDesk", 220));
        JsonNode saved = JSON.readTree(send("GET", u.token(), "/api/lobby-layout", null).body());
        assertThat(saved.path("stored").size()).isEqualTo(32);

        HttpResponse<String> one = order(u, item("rainbootPlanter", 60));
        assertThat(one.statusCode()).as(one.body()).isEqualTo(200);
        assertThat(JSON.readTree(one.body()).path("layout").path("stored").size()).isEqualTo(33);
    }

    @Test
    void savingOlderLayoutKeepsBoughtFurnitureInStorage() throws Exception {
        TestUser u = newUser("stale");
        setBalance(u, 1000);
        // 다른 기기가 꾸미기를 열어 둔 배치(처음 배치 7개, 보관함 없음)
        insertLayout(u.id(), 0);
        JsonNode older = JSON.readTree(send("GET", u.token(), "/api/lobby-layout", null).body());
        assertThat(order(u, item("cloudDesk", 220), item("rainbootPlanter", 60)).statusCode()).isEqualTo(200);

        // 그 기기가 산 가구를 모르는 배치를 저장해도 산 가구는 보관함에 남는다(종류 이름 순으로 되돌린다)
        HttpResponse<String> saved = send("PUT", u.token(), "/api/lobby-layout", older);
        assertThat(saved.statusCode()).as(saved.body()).isEqualTo(200);
        assertThat(storedIds(JSON.readTree(saved.body()))).containsExactly("cloudDesk-1", "rainbootPlanter-1");
        assertThat(storedIds(JSON.readTree(send("GET", u.token(), "/api/lobby-layout", null).body()))).containsExactly("cloudDesk-1", "rainbootPlanter-1");
        // 방에 놓인 처음 배치는 그대로다
        assertThat(JSON.readTree(saved.body()).path("items")).isEqualTo(older.path("items"));
    }

    @Test
    void savingLayoutWithBoughtFurnitureKeepsItAsIs() throws Exception {
        TestUser u = newUser("keep");
        setBalance(u, 1000);
        insertLayout(u.id(), 0);
        JsonNode bought = JSON.readTree(order(u, item("cloudDesk", 220)).body()).path("layout");
        HttpResponse<String> saved = send("PUT", u.token(), "/api/lobby-layout", bought);
        assertThat(saved.statusCode()).as(saved.body()).isEqualTo(200);
        assertThat(storedIds(JSON.readTree(saved.body()))).containsExactly("cloudDesk-1");
    }

    @Test
    void sameOrderTwiceAtOnceBuysOnce() throws Exception {
        TestUser u = newUser("race");
        setBalance(u, 1000);
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        List<HttpResponse<String>> responses = new ArrayList<>();
        try {
            List<Future<HttpResponse<String>>> futures = new ArrayList<>();
            for (int i = 0; i < 2; i++) {
                futures.add(pool.submit(() -> {
                    start.await();
                    return order(u, item("stargazerBed", 320));
                }));
            }
            start.countDown();
            for (Future<HttpResponse<String>> f : futures) {
                responses.add(f.get(60, TimeUnit.SECONDS));
            }
        } finally {
            pool.shutdownNow();
        }
        assertThat(responses.stream().map(HttpResponse::statusCode).toList())
                .as("%s", responses.stream().map(HttpResponse::body).toList())
                .containsExactlyInAnyOrder(200, 409);
        for (HttpResponse<String> r : responses) {
            if (r.statusCode() == 409) {
                assertThat(JSON.readTree(r.body()).path("code").asText()).isEqualTo("NOT_ON_DISPLAY");
            }
        }
        assertThat(balanceRow(u.id())).isEqualTo(680);
        assertThat(purchases(u.id())).containsExactly("stargazerBed:320:stargazerBed-1");
    }

    @Test
    void homeShoppingDoesNotSellShopFurniture() throws Exception {
        TestUser u = newUser("home");
        HttpResponse<String> r = send("GET", u.token(), "/api/home-shopping", null);
        assertThat(r.statusCode()).isEqualTo(200);
        List<String> types = new ArrayList<>();
        JSON.readTree(r.body()).path("items").forEach(i -> types.add(i.path("type").asText()));
        assertThat(types).hasSize(HomeShoppingPriceTable.TYPES.size());
        assertThat(types).doesNotContain("rainbootPlanter", "catPostDesk", "stargazerBed", "walnutBed", "grandmasFloorBedding", "cloudDesk");
    }

    // ---- 도움 함수 ----

    /** 거부되고 아무것도 바뀌지 않았는지: 잔액, 산 기록, 룹 사용 기록, 저장된 배치. */
    @SafeVarargs
    private void rejected(TestUser u, int balance, int status, String code, String message, Map<String, Object>... list) throws Exception {
        rejectedBody(u, balance, status, code, message, items(list));
    }

    private void rejectedBody(TestUser u, int balance, int status, String code, String message, Map<String, Object> body) throws Exception {
        List<String> purchasesBefore = purchases(u.id());
        List<Integer> spentBefore = negativeAmounts(u.id());
        List<String> layoutBefore = layoutRows(u.id());
        HttpResponse<String> r = send("POST", u.token(), "/api/furniture-shop/orders", body);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(status);
        JsonNode e = JSON.readTree(r.body());
        assertThat(e.path("code").asText()).isEqualTo(code);
        assertThat(e.path("message").asText()).isEqualTo(message);
        assertThat(balanceRow(u.id())).isEqualTo(balance);
        assertThat(purchases(u.id())).isEqualTo(purchasesBefore);
        assertThat(negativeAmounts(u.id())).isEqualTo(spentBefore);
        assertThat(layoutRows(u.id())).isEqualTo(layoutBefore);
    }

    /** 진열대마다 "종류:가격"(빈 진열대는 null). */
    private static List<String> slots(JsonNode shop) {
        List<String> list = new ArrayList<>();
        shop.path("slots").forEach(s -> list.add(s.isNull() ? null : s.path("type").asText() + ":" + s.path("price").asInt()));
        return list;
    }

    private static List<String> storedIds(JsonNode layout) {
        List<String> ids = new ArrayList<>();
        layout.path("stored").forEach(item -> ids.add(item.path("id").asText()));
        return ids;
    }

    private static List<String> fieldNames(JsonNode node) {
        List<String> names = new ArrayList<>();
        node.fieldNames().forEachRemaining(names::add);
        return names;
    }

    private static Map<String, Object> item(String type, int price) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("type", type);
        m.put("price", price);
        return m;
    }

    @SafeVarargs
    private static Map<String, Object> items(Map<String, Object>... list) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("items", List.of(list));
        return m;
    }

    @SafeVarargs
    private HttpResponse<String> order(TestUser u, Map<String, Object>... list) throws Exception {
        return send("POST", u.token(), "/api/furniture-shop/orders", items(list));
    }

    /** 배치 검사를 거치지 않고 처음 배치(7개)와 보관함 책 count개를 넣는다(shape_version 2). */
    private void insertLayout(long userId, int storedBooks) throws Exception {
        ObjectNode layout = JSON.createObjectNode();
        ArrayNode items = layout.putArray("items");
        items.add(floor("desk", 1.5, 5.5, 0));
        items.add(floor("bookcase", 0.5, 2.5, 1));
        items.add(floor("wardrobe", 7.5, 3.5, 3));
        items.add(floor("rug", 4.6, 7.2, 0));
        items.add(wall("board", 1.8));
        items.add(wall("window", 4.8));
        ObjectNode lamp = items.addObject();
        lamp.put("id", "lamp");
        lamp.put("type", "lamp");
        lamp.putObject("on").put("parent", "desk").put("slot", 0).put("facing", 0);
        ArrayNode stored = layout.putArray("stored");
        for (int i = 1; i <= storedBooks; i++) {
            stored.addObject().put("id", "books-s" + i).put("type", "books");
        }
        jdbc.update(
                "INSERT INTO lobby_layouts (user_id, shape_version, layout_json, created_at, updated_at) VALUES (?, 2, ?, NOW(6), NOW(6))",
                userId, JSON.writeValueAsString(layout));
    }

    private static ObjectNode floor(String type, double x, double z, int facing) {
        ObjectNode item = JSON.createObjectNode();
        item.put("id", type);
        item.put("type", type);
        item.putObject("floor").put("x", x).put("z", z).put("facing", facing);
        return item;
    }

    private static ObjectNode wall(String type, double along) {
        ObjectNode item = JSON.createObjectNode();
        item.put("id", type);
        item.put("type", type);
        item.putObject("wall").put("wall", "back").put("along", along);
        return item;
    }

    private void setBalance(TestUser u, int balance) throws Exception {
        assertThat(send("GET", u.token(), "/api/loop-points", null).statusCode()).isEqualTo(200);
        jdbc.update("UPDATE loop_point_balances SET balance = ? WHERE user_id = ?", balance, u.id());
    }

    private int balanceRow(long id) {
        return jdbc.queryForObject("SELECT balance FROM loop_point_balances WHERE user_id = ?", Integer.class, id);
    }

    private List<Integer> negativeAmounts(long id) {
        return jdbc.queryForList("SELECT amount FROM loop_point_entries WHERE user_id = ? AND amount < 0 ORDER BY id", Integer.class, id);
    }

    private List<String> purchases(long id) {
        return jdbc.queryForList(
                "SELECT CONCAT(furniture_type, ':', price, ':', item_id) FROM home_shopping_orders WHERE user_id = ? ORDER BY id",
                String.class, id);
    }

    private List<String> layoutRows(long id) {
        return jdbc.queryForList("SELECT layout_json FROM lobby_layouts WHERE user_id = ?", String.class, id);
    }

    private record TestUser(long id, String token) {
    }

    private TestUser newUser(String tag) throws Exception {
        String suffix = UUID.randomUUID().toString().replace("-", "").substring(0, 20);
        String email = "furniture-shop-" + tag + "-" + suffix + "@example.com";
        String password = "pass-" + suffix;
        jdbc.update(
                "INSERT INTO users (email, password_hash, display_name, email_verified, verified_at) VALUES (?, ?, ?, 1, NOW())",
                email, passwordEncoder.encode(password), "furniture-shop-" + tag);
        long id = jdbc.queryForObject("SELECT id FROM users WHERE email = ?", Long.class, email);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("email", email);
        body.put("password", password);
        HttpResponse<String> login = send("POST", null, "/api/auth/token/login", body);
        assertThat(login.statusCode()).as(login.body()).isEqualTo(200);
        return new TestUser(id, JSON.readTree(login.body()).path("accessToken").asText());
    }

    private HttpResponse<String> send(String method, String token, String path, Object body) throws Exception {
        HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(rest.getRootUri() + path));
        if (body == null) {
            b.method(method, HttpRequest.BodyPublishers.noBody());
        } else {
            b.header("Content-Type", "application/json").method(method, HttpRequest.BodyPublishers.ofString(JSON.writeValueAsString(body)));
        }
        if (token != null) {
            b.header("Authorization", "Bearer " + token);
        }
        return client.send(b.build(), HttpResponse.BodyHandlers.ofString());
    }
}
