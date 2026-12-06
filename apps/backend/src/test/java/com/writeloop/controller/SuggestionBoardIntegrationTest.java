package com.writeloop.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.service.AccessTokenService;
import com.writeloop.service.AccountDataPurgeService;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.TestPropertySource;

import java.net.URI;
import java.net.http.*;
import java.util.*;
import java.util.concurrent.*;

import static org.assertj.core.api.Assertions.assertThat;

@TestPropertySource(properties = "app.admin.emails=suggestion-moderator@example.test")
class SuggestionBoardIntegrationTest extends IntegrationTestSupport {
    private static final String API = "/api/village/suggestions";
    private static final String ADMIN = "/api/admin/village/suggestions";
    private static final Map<String, Object> POST = Map.of("title", "새 건의", "content", "마을 건의 내용", "anonymous", true);
    private static final Map<String, Object> REPORT = Map.of("reason", "SPAM", "detail", "같은 글 반복");
    private static final HttpClient HTTP = HttpClient.newHttpClient();

    @Autowired AccessTokenService tokens;
    @Autowired ObjectMapper json;
    @Autowired AccountDataPurgeService purge;
    private final List<Long> users = new ArrayList<>();

    @AfterEach
    void cleanup() {
        for (long user : users) jdbc.update("delete from users where id=?", user);
    }

    @Test
    void anonymousProjectionAndFiveDistinctReportsThroughModeration() throws Exception {
        long author = user(), viewer = user(), admin = user("suggestion-moderator@example.test");
        call(null, "GET", API, null, 401);
        call(viewer, "GET", ADMIN, null, 403);
        var created = call(author, "POST", API, POST, 201);
        long id = created.required("id").asLong();
        checkAnonymous(created, true);
        String path = API + "/" + id;
        var listed = call(viewer, "GET", API, null, 200).required("items").get(0);
        checkAnonymous(listed, false);
        call(viewer, "DELETE", path, null, 403);
        for (String action : List.of("upvote", "report", "block-author")) {
            error(call(author, "POST", path + "/" + action, action.equals("report") ? REPORT : null, 400),
                    "SUGGESTION_SELF_ACTION");
        }

        call(viewer, "POST", path + "/report", REPORT, 204);
        error(call(viewer, "POST", path + "/report", REPORT, 409), "SUGGESTION_ALREADY_REPORTED");
        assertThat(call(viewer, "GET", API, null, 200).at("/items/0/reportedByMe").asBoolean()).isTrue();
        for (int i = 0; i < 3; i++) call(user(), "POST", path + "/report", REPORT, 204);
        assertThat(call(viewer, "GET", API + "/summary", null, 200).required("totalCount").asInt()).isOne();
        call(user(), "POST", path + "/report", REPORT, 204);
        var empty = call(viewer, "GET", API + "/summary", null, 200);
        assertThat(empty.required("totalCount").asInt()).isZero();
        assertThat(empty.required("latestPostAt").isNull()).isTrue();
        call(viewer, "POST", path + "/upvote", null, 404);

        var mod = call(admin, "GET", ADMIN + "?hidden=true&reported=true", null, 200).at("/items/0");
        checkAnonymous(mod.required("post"), false);
        assertThat(mod.required("hiddenReason").asText()).isEqualTo("AUTO_REPORT_THRESHOLD");
        assertThat(mod.required("reportCount").asInt()).isEqualTo(5);
        var reports = call(admin, "GET", ADMIN + "/" + id + "/reports?size=3", null, 200);
        assertThat(reports.required("hasNext").asBoolean()).isTrue();
        assertThat(reports.at("/items/0/reason").asText()).isEqualTo("SPAM");
        assertThat(reports.at("/items/0/detail").asText()).isEqualTo("같은 글 반복");
        call(admin, "PATCH", ADMIN + "/" + id, Map.of("status","DONE","adminReply","반영했어요.","hidden",false), 204);
        var done = call(viewer, "GET", API + "?tab=done", null, 200).at("/items/0");
        assertThat(done.required("status").asText()).isEqualTo("DONE");
        assertThat(done.required("adminReply").asText()).isEqualTo("반영했어요.");
        assertThat(done.required("adminRepliedAt").isTextual()).isTrue();
        call(admin, "DELETE", ADMIN + "/" + id, null, 204);
        call(admin, "GET", ADMIN + "/" + id + "/reports", null, 404);
    }

    @Test
    void votesToggleSeriallyAndPersonalFiltersCoverAllTabsAndSummary() throws Exception {
        long author = user(), viewer = user(), other = user();
        long first = create(author), second = create(author);
        String vote = API + "/" + first + "/upvote";
        assertThat(call(viewer, "POST", vote, null, 200).required("upvoteCount").asInt()).isOne();
        assertThat(call(viewer, "POST", vote, null, 200).required("upvotedByMe").asBoolean()).isFalse();
        try (var pool = Executors.newFixedThreadPool(4)) {
            List<Callable<JsonNode>> toggles = Collections.nCopies(4, () -> call(viewer, "POST", vote, null, 200));
            for (var result : pool.invokeAll(toggles)) result.get();
        }
        assertThat(call(viewer, "GET", API + "?tab=best", null, 200).required("items").size()).isZero();
        call(other, "POST", vote, null, 200);
        call(viewer, "POST", API + "/" + first + "/hide", null, 204);
        assertThat(call(viewer, "GET", API + "/summary", null, 200).required("bestCount").asInt()).isZero();
        assertThat(call(other, "GET", API + "?tab=best", null, 200).at("/items/0/isBest").asBoolean()).isTrue();
        call(viewer, "POST", API + "/" + second + "/block-author", null, 204);
        long third = create(author);
        jdbc.update("update suggestion_posts set status='DONE' where id=?", third);
        for (String tab : List.of("best","latest","done")) {
            assertThat(call(viewer, "GET", API + "?tab=" + tab, null, 200).required("items").size()).isZero();
        }
        assertThat(call(viewer, "GET", API + "/summary", null, 200).required("totalCount").asInt()).isZero();
        assertThat(call(other, "GET", API + "/summary", null, 200).required("totalCount").asInt()).isEqualTo(3);
    }

    @Test
    void quotaSurvivesDeleteAndConcurrentCreatesAndResetsOnNewKstDay() throws Exception {
        long author = user();
        call(author, "POST", API, Map.of("title", "제목", "content", "       ", "anonymous", false), 400);
        long first = create(author);
        call(author, "DELETE", API + "/" + first, null, 204);
        for (int i=0; i<3; i++) create(author);
        try (var pool = Executors.newFixedThreadPool(2)) {
            List<Callable<Integer>> creates = Collections.nCopies(2, () -> request(author,"POST",API,POST).statusCode());
            var results = pool.invokeAll(creates);
            assertThat(List.of(results.get(0).get(), results.get(1).get())).containsExactlyInAnyOrder(201,429);
        }
        error(call(author, "POST", API, POST, 429), "SUGGESTION_DAILY_LIMIT");
        jdbc.update("update users set suggestion_quota_day=current_date - interval 1 day where id=?", author);
        create(author);
    }

    @Test
    void purgeDropsBothDirectionsAndVotesOnSurvivingPosts() throws Exception {
        long departing = user(), staying = user(), another = user();
        long removed = create(departing), kept = create(staying), hidden = create(another);
        call(departing, "POST", API + "/" + kept + "/upvote", null, 200);
        call(departing, "POST", API + "/" + kept + "/report", REPORT, 204);
        call(departing, "POST", API + "/" + hidden + "/hide", null, 204);
        call(departing, "POST", API + "/" + kept + "/block-author", null, 204);
        call(staying, "POST", API + "/" + removed + "/upvote", null, 200);
        call(staying, "POST", API + "/" + removed + "/block-author", null, 204);
        purge.purgeUserData(departing);
        for (String table : List.of("suggestion_posts","suggestion_upvotes","suggestion_reports","suggestion_post_hides","suggestion_user_blocks")) {
            assertThat(jdbc.queryForObject("select count(*) from " + table + " where user_id=?", Integer.class, departing)).isZero();
        }
        assertThat(jdbc.queryForObject("select count(*) from suggestion_user_blocks where blocked_user_id=?", Integer.class, departing)).isZero();
        assertThat(jdbc.queryForObject("select count(*) from suggestion_upvotes where post_id in (?,?)", Integer.class, removed, kept)).isZero();
        assertThat(call(staying, "GET", API + "?tab=best", null, 200).required("items").size()).isZero();
    }

    @Test
    void bestRankingCapsPagingAndFlagsAfterViewerFilters() throws Exception {
        long author = user(), viewer = user();
        String insert = """
                insert into suggestion_posts(user_id,title,content,anonymous,created_at,updated_at)
                values (?, '순위', '테스트 내용',false,utc_date(),utc_date())
                """;
        for (int i=0; i<24; i++) jdbc.update(insert, author);
        var ids = jdbc.queryForList("select id from suggestion_posts where user_id=? order by id", Long.class, author);
        for (long id : ids) jdbc.update("insert into suggestion_upvotes(post_id,user_id) values (?,?)", id, viewer);
        jdbc.update("update suggestion_posts set status='DECLINED' where id=?", ids.get(21));
        jdbc.update("update suggestion_posts set created_at=utc_timestamp()-interval 31 day where id=?", ids.get(22));
        jdbc.update("update suggestion_posts set status='DONE' where id=?", ids.get(23));
        jdbc.update("insert into suggestion_upvotes(post_id,user_id) values (?,?)", ids.getFirst(), user());
        var page = call(viewer, "GET", API + "?tab=best&size=12", null, 200);
        assertThat(page.at("/items/0/id").asLong()).isEqualTo(ids.getFirst());
        assertThat(page.at("/items/1/id").asLong()).isEqualTo(ids.get(20));
        assertThat(page.at("/items/0/authorDisplayName").asText()).isNotEqualTo("마을 주민");
        assertThat(page.required("hasNext").asBoolean()).isTrue();
        var tail = call(viewer, "GET", API + "?tab=best&size=12&page=1", null, 200);
        assertThat(tail.required("items").size()).isEqualTo(8);
        assertThat(tail.required("hasNext").asBoolean()).isFalse();
        assertThat(call(viewer,"GET", API + "/summary",null,200).required("bestCount").asInt()).isEqualTo(20);
        var all = call(viewer,"GET", API + "?size=100", null, 200).required("items");
        for (var item : all) {
            if (item.required("id").asLong() == ids.get(1)) assertThat(item.required("isBest").asBoolean()).isFalse();
        }
        call(viewer, "POST", API + "/" + ids.getFirst() + "/hide", null, 204);
        assertThat(call(viewer,"GET", API + "?tab=best&page=19&size=1",null,200).at("/items/0/id").asLong()).isEqualTo(ids.get(1));
    }

    private void checkAnonymous(JsonNode item, boolean mine) {
        assertThat(item.required("authorDisplayName").asText()).isEqualTo("마을 주민");
        assertThat(item.required("isMine").asBoolean()).isEqualTo(mine);
        var fields = new HashSet<String>();
        item.fieldNames().forEachRemaining(fields::add);
        assertThat(fields).containsExactlyInAnyOrder("id","title","content","anonymous","authorDisplayName",
                "isMine","isBest","upvotedByMe","reportedByMe","upvoteCount","status","adminReply",
                "adminRepliedAt","createdAt","updatedAt");
        assertThat(item.toString()).doesNotContain("private-name-", "@example.test");
    }

    private void error(JsonNode body, String code) {
        assertThat(body.required("code").asText()).isEqualTo(code);
    }

    private long user() { return user(UUID.randomUUID() + "@example.test"); }

    private long user(String email) {
        jdbc.update("insert into users(email,password_hash,display_name) values (?,'unused',?)", email,
                "private-name-" + UUID.randomUUID());
        long id = jdbc.queryForObject("select id from users where email=?", Long.class, email);
        users.add(id);
        return id;
    }

    private long create(long user) throws Exception {
        return call(user, "POST", API, POST, 201).required("id").asLong();
    }

    private JsonNode call(Long user, String method, String path, Object body, int status) throws Exception {
        var response = request(user, method, path, body);
        assertThat(response.statusCode()).as("%s %s %s", method, path, response.body()).isEqualTo(status);
        return json.readTree(response.body());
    }

    private HttpResponse<String> request(Long user, String method, String path, Object body) throws Exception {
        var builder = HttpRequest.newBuilder(URI.create(rest.getRootUri() + path));
        if (user != null) builder.header("Authorization", "Bearer " + tokens.issueAccessToken(user));
        builder.header("Content-Type", "application/json");
        builder.method(method, body == null ? HttpRequest.BodyPublishers.noBody()
                : HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)));
        return HTTP.send(builder.build(), HttpResponse.BodyHandlers.ofString());
    }
}
