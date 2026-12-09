package com.writeloop.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.writeloop.dto.LoopPointsRewardDto;
import com.writeloop.dto.NpcMissionDto;
import com.writeloop.dto.VillageNotebookDto;
import com.writeloop.dto.VillageNotebookDto.*;
import com.writeloop.dto.VillagePostcardDto;
import com.writeloop.service.AccessTokenService;
import com.writeloop.service.AccountDataPurgeService;
import com.writeloop.support.IntegrationTestSupport;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.*;
import org.springframework.security.crypto.password.PasswordEncoder;

import static org.assertj.core.api.Assertions.assertThat;

class VillageNotebookControllerTest extends IntegrationTestSupport {
    private static final List<String> SENDERS = List.of("oliver", "hazel", "arthur", "chloe", "leo", "celine", "milo", "luna", "kyle");
    private static final String NOTEBOOK = "/api/village/notebook";
    private static final String CLAIM = "/api/village/stamps/claim";
    private static final String TODAY = "/api/village/postcards/today";
    private static final LocalDate START = LocalDate.of(2020, 1, 1);
    @Autowired private AccessTokenService tokens;
    @Autowired private PasswordEncoder passwords;
    @Autowired private AccountDataPurgeService purge;

    @Test
    void readsOnlyOpenedMailAndAppliesLimitAfterAggregatingTheWholeAccount() {
        assertThat(rest.getForEntity(NOTEBOOK, String.class).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(rest.postForEntity(CLAIM, null, String.class).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        var owner = user();
        var other = user();
        for (int i = 0; i < 105; i++) card(owner, START.plusDays(i), "arthur", true);
        card(owner, START.plusDays(105), "hazel", false);
        card(other, START.plusDays(106), "leo", true);
        var book = notebook(owner, "");
        assertThat(book.postcards()).hasSize(30);
        assertThat(book.postcards()).extracting(Postcard::postcardDate).isSortedAccordingTo(java.util.Comparator.reverseOrder());
        var newest = book.postcards().getFirst();
        assertThat(newest.postcardDate()).isEqualTo(START.plusDays(104));
        assertThat(newest.senderId()).isEqualTo("arthur");
        assertThat(newest.messageEn()).isEqualTo("Hello");
        assertThat(newest.messageKo()).isEqualTo("안녕");
        assertThat(newest.suggestedExpression().expression()).isEqualTo("take a break");
        assertThat(newest.suggestedExpression().meaningKo()).isEqualTo("잠시 쉬다");
        assertThat(newest.suggestedExpression().exampleEn()).isEqualTo("Let's take a break.");
        assertThat(book.stamps().collectedCount()).isOne();
        assertThat(book.stamps().items().get(2)).isEqualTo(new Stamp("arthur", "아서", "가구점 주인", true, 105, START));
        assertThat(book.neighbors().get(1).stampCollected()).isFalse();
        assertThat(notebook(owner, "?postcardLimit=200").postcards()).hasSize(100);
        var zero = notebook(owner, "?postcardLimit=0");
        assertThat(zero.postcards()).isEmpty();
        assertThat(zero.stamps()).isEqualTo(book.stamps());
        assertThat(notebook(other, "").postcards()).extracting(Postcard::senderId).containsExactly("leo");
        assertThat(rows(owner, "village_postcards")).isEqualTo(106);
        assertThat(rows(owner, "npc_mission_sessions")).isZero();
        assertThat(rows(owner, "loop_point_balances")).isZero();
        assertThat(rows(owner, "loop_point_entries")).isZero();
        assertThat(rest.exchange(CLAIM, HttpMethod.POST, owner.request(), String.class).getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
    }

    @Test
    void notebookReturnsOnlyFirstClearedVisitsInSceneOrderAndPreservesLegacyProgress() {
        var owner = user();
        var other = user();
        episodeVisit(owner, 0, 3, true, null);
        episodeVisit(owner, 4, 1, true, "다시 온 날");
        episodeVisit(owner, 2, 1, true, "번진 주소 — I saw that star.");
        episodeVisit(owner, 1, 2, false, "미완료");
        episodeVisit(owner, 3, 4, true, "알 수 없는 장면");
        episodeVisit(other, 1, 2, true, "다른 이웃 수첩의 기억");

        var book = request(owner, NOTEBOOK, HttpMethod.GET, JsonNode.class);
        var story = book.at("/neighbors/0/episodes/0");
        assertThat(story.path("key").textValue()).isEqualTo("lost-letter");
        assertThat(story.path("titleKo").textValue()).isEqualTo("달빛 우체통의 편지");
        assertThat(story.path("clearedDays").isIntegralNumber()).isTrue();
        assertThat(story.path("clearedDays").intValue()).isEqualTo(3);
        assertThat(story.path("completed").isBoolean()).isTrue();
        assertThat(story.path("completed").booleanValue()).isTrue();
        var entries = story.path("entries");
        assertThat(entries.isArray()).isTrue();
        assertThat(entries.size()).isEqualTo(2);
        assertThat(entries.at("/0/date").textValue()).isEqualTo("2020-01-03");
        assertThat(entries.at("/0/sceneTitleKo").textValue()).isEqualTo("번진 주소");
        assertThat(entries.at("/0/note").textValue()).isEqualTo("I saw that star.");
        assertThat(entries.at("/1/date").textValue()).isEqualTo("2020-01-01");
        assertThat(entries.at("/1/sceneTitleKo").textValue()).isEqualTo("달맞이 초대장");
        assertThat(entries.at("/1/note").textValue()).isEqualTo("편지를 열어 보니 달맞이 초대장이 들어 있었대.");
        var unstarted = book.at("/neighbors/0/episodes/1/entries");
        assertThat(unstarted.isArray()).isTrue();
        assertThat(unstarted.size()).isZero();
    }

    @Test
    void concurrentSixthOpensReturnBothRewardsWithOneFinalBalanceAndWithdrawalPurgesThem() throws Exception {
        var owner = user();
        var other = user();
        unlockPostcards(owner);
        var today = request(owner, TODAY, HttpMethod.GET, VillagePostcardDto.class);
        var firstFive = SENDERS.reversed().stream().filter(id -> !id.equals(today.senderId())).limit(5).toList();
        for (int i = 0; i < firstFive.size(); i++) {
            card(owner, START.plusDays(i), firstFive.get(i), true);
        }
        card(other, START, today.senderId(), true);
        assertThat(notebook(owner, "").stamps().collectedCount()).isEqualTo(5);
        var start = new CyclicBarrier(2);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var calls = pool.invokeAll(List.<java.util.concurrent.Callable<VillagePostcardDto.OpenResponse>>of(
                    () -> { start.await(5, TimeUnit.SECONDS); return open(owner); },
                    () -> { start.await(5, TimeUnit.SECONDS); return open(owner); }), 30, TimeUnit.SECONDS);
            var results = List.of(calls.getFirst().get(), calls.getLast().get());
            assertThat(results).filteredOn(r -> r.loopReward() != null).singleElement().satisfies(r -> {
                assertThat(r.loopReward()).isEqualTo(new LoopPointsRewardDto("villagePostcard", 5, 255, false));
                assertThat(r.stampCollectionReward()).isEqualTo(new LoopPointsRewardDto("villageStampCollection", 50, 255, false));
            });
            assertThat(results).filteredOn(r -> r.loopReward() == null).singleElement().satisfies(r ->
                    assertThat(r.stampCollectionReward()).isNull());
        }
        assertThat(rest.exchange(CLAIM, HttpMethod.POST, owner.request(), String.class).getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        var stamps = notebook(owner, "").stamps();
        assertThat(stamps.completed()).isFalse();
        assertThat(stamps.rewardClaimed()).isFalse();
        assertThat(stamps.rewardPoints()).isEqualTo(80);
        assertThat(stamps.milestones()).containsExactly(new StampMilestone(6, 50, true, true),
                new StampMilestone(9, 80, false, false), new StampMilestone(10, 50, false, false));
        assertThat(jdbc.queryForList("select amount from loop_point_entries where user_id=? order by amount",
                Integer.class, owner.id())).containsExactly(5, 50, 200);
        for (var account : List.of(owner, other)) {
            jdbc.update("insert into laroop_daily_dialogue_packs (user_id, pack_date) values (?, ?)", account.id(), START);
        }
        var deletion = new HttpEntity<>(Map.of("confirmationText", "탈퇴", "currentPassword", owner.password()), owner.request().getHeaders());
        assertThat(rest.exchange("/api/auth/account", HttpMethod.DELETE, deletion, String.class).getStatusCode()).isEqualTo(HttpStatus.OK);
        for (var table : List.of("village_postcards", "loop_point_entries", "loop_point_balances")) assertThat(rows(owner, table)).isZero();
        assertThat(notebook(other, "").stamps().collectedCount()).isOne();
        assertThat(rows(owner, "laroop_daily_dialogue_packs")).isZero();
        assertThat(rows(other, "laroop_daily_dialogue_packs")).isOne();
    }

    @Test
    void tenOpenedSendersShareThreeLifetimeAwardsAcrossConcurrentManualClaimsAndOpen() throws Exception {
        var owner = user();
        for (int i = 0; i < SENDERS.size(); i++) card(owner, START.plusDays(i), SENDERS.get(i), true);
        card(owner, START.plusDays(9), "bruno", true);
        unlockPostcards(owner);
        var before = notebook(owner, "").stamps();
        assertThat(before.completed()).isTrue();
        assertThat(before.rewardClaimed()).isFalse();
        assertThat(rows(owner, "loop_point_entries")).isZero();

        var start = new CyclicBarrier(3);
        try (var pool = Executors.newFixedThreadPool(3)) {
            var calls = pool.invokeAll(List.<java.util.concurrent.Callable<LoopPointsRewardDto>>of(
                    () -> { start.await(5, TimeUnit.SECONDS); return claim(owner).reward(); },
                    () -> { start.await(5, TimeUnit.SECONDS); return claim(owner).reward(); },
                    () -> { start.await(5, TimeUnit.SECONDS); return open(owner).stampCollectionReward(); }), 30, TimeUnit.SECONDS);
            var awards = new java.util.ArrayList<Integer>();
            for (var call : calls) {
                var reward = call.get();
                if (reward != null) awards.add(reward.earned());
            }
            assertThat(awards).containsExactlyInAnyOrder(50, 80, 50);
        }
        assertThat(claim(owner).reward()).isNull();
        var after = notebook(owner, "").stamps();
        assertThat(after.rewardClaimed()).isTrue();
        assertThat(after.completed()).isTrue();
        assertThat(after.rewardPoints()).isEqualTo(50);
        assertThat(after.milestones()).containsExactly(new StampMilestone(6, 50, true, true),
                new StampMilestone(9, 80, true, true), new StampMilestone(10, 50, true, true));
        assertThat(jdbc.queryForList("select source_key from loop_point_entries where user_id=? and reason='VILLAGE_STAMP_COLLECTION' order by id",
                String.class, owner.id())).containsExactly("six-neighbors", "nine-neighbors", "ten-neighbors");
        assertThat(jdbc.queryForObject("select balance from loop_point_balances where user_id=?", Integer.class, owner.id())).isEqualTo(385);
    }

    @Test
    void legacyAccountCanClaimBeforeOpeningTodaysCard() {
        var owner = user();
        for (int i = 0; i < 6; i++) card(owner, START.plusDays(i), SENDERS.get(i), true);
        assertThat(claim(owner).reward()).isEqualTo(new LoopPointsRewardDto("villageStampCollection", 50, 250, false));
        assertThat(rows(owner, "village_postcards")).isEqualTo(6);
        for (int i = 6; i < 9; i++) card(owner, START.plusDays(i), SENDERS.get(i), true);
        var pending = notebook(owner, "").stamps();
        assertThat(pending.completed()).isTrue();
        assertThat(pending.rewardPoints()).isEqualTo(80);
        assertThat(pending.rewardClaimed()).isFalse();
        assertThat(claim(owner).reward()).isEqualTo(new LoopPointsRewardDto("villageStampCollection", 80, 330, false));
        assertThat(rest.exchange(CLAIM, HttpMethod.POST, owner.request(), String.class).getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        unlockPostcards(owner);
        var today = request(owner, TODAY, HttpMethod.GET, VillagePostcardDto.class);
        jdbc.update("update village_postcards set sender_id='bruno' where user_id=? and postcard_date=?", owner.id(), today.postcardDate());
        assertThat(notebook(owner, "").stamps().completed()).isFalse(); // 9단계는 받았고 10단계는 아직 도달 전
        assertThat(open(owner).stampCollectionReward()).isEqualTo(new LoopPointsRewardDto("villageStampCollection", 50, 385, false));
        assertThat(open(owner).stampCollectionReward()).isNull();
        assertThat(notebook(owner, "").stamps().completed()).isTrue();
        assertThat(claim(owner).reward()).isNull();
    }

    @Test
    void purgeRemovesNewResidentSessionsTurnsAndPostcardsOnlyForTheirOwner() {
        var owner = user();
        var other = user();
        var ownerSessions = new java.util.ArrayList<Long>();
        for (var account : List.of(owner, other)) {
            for (int i = 6; i < SENDERS.size(); i++) {
                var id = SENDERS.get(i);
                card(account, START.plusDays(i), id, true);
                jdbc.update("insert into npc_relationship_moods(user_id,npc_id,mood,updated_at) values(?,?,-2,now())", account.id(), id);
                var session = request(account, "/api/npc-missions/" + id + "/today", HttpMethod.GET, NpcMissionDto.class);
                if (account.id() == owner.id()) ownerSessions.add(session.sessionId());
            }
        }
        purge.purgeUserData(owner.id());
        for (var table : List.of("npc_mission_sessions", "village_postcards", "npc_relationship_moods")) {
            assertThat(rows(owner, table)).isZero();
            assertThat(rows(other, table)).isEqualTo(3);
        }
        for (var sessionId : ownerSessions) {
            assertThat(jdbc.queryForObject("select count(*) from npc_mission_turns where session_id=?", Integer.class, sessionId)).isZero();
        }
    }

    @Test
    void newPostcardsRespectMoodWhilePreviouslySentMailCanStillBeOpened() {
        var owner = user();
        unlockPostcards(owner);
        jdbc.update("insert into npc_relationship_moods(user_id,npc_id,mood,updated_at) values(?,'bruno',-2,now())", owner.id());
        assertThat(request(owner, TODAY, HttpMethod.GET, VillagePostcardDto.class).emptyMailbox()).isTrue();
        assertThat(rows(owner, "village_postcards")).isZero();
        assertThat(open(owner).loopReward()).isNull();
        var session = request(owner, "/api/npc-missions/oliver/today", HttpMethod.GET, NpcMissionDto.class);
        jdbc.update("update npc_mission_sessions set friendship_points=15 where id=?", session.sessionId());
        jdbc.update("insert into npc_relationship_moods(user_id,npc_id,mood,updated_at) values(?,'oliver',-1,now())", owner.id());
        var card = request(owner, TODAY, HttpMethod.GET, VillagePostcardDto.class);
        assertThat(card.senderId()).isEqualTo("oliver");
        assertThat(card.messageEn()).doesNotContain("my friend");
        var neighbor = notebook(owner, "").neighbors().getFirst();
        assertThat(neighbor.relationshipTone()).isEqualTo("reserved");
        assertThat(neighbor.friendship().impressionKo()).contains("호칭");
        jdbc.update("update npc_relationship_moods set mood=-2 where user_id=?", owner.id());
        assertThat(request(owner, TODAY, HttpMethod.GET, VillagePostcardDto.class)).isEqualTo(card);
        assertThat(open(owner).loopReward().earned()).isEqualTo(5);
        assertThat(open(owner).loopReward()).isNull();
    }

    private record User(long id, String password, HttpEntity<Void> request) {}

    private User user() {
        String name = "notebook-" + UUID.randomUUID();
        String email = name + "@example.com";
        String password = UUID.randomUUID().toString();
        jdbc.update("insert into users (email,password_hash,display_name,email_verified) values (?,?,?,1)",
                email, passwords.encode(password), name);
        long id = jdbc.queryForObject("select id from users where email=?", Long.class, email);
        var headers = new HttpHeaders();
        headers.setBearerAuth(tokens.issueAccessToken(id));
        return new User(id, password, new HttpEntity<>(headers));
    }

    private void unlockPostcards(User owner) {
        var session = request(owner, "/api/npc-missions/bruno/today", HttpMethod.GET, NpcMissionDto.class);
        jdbc.update("update npc_mission_sessions set friendship_points=15 where id=?", session.sessionId());
    }

    private void card(User user, LocalDate date, String sender, boolean opened) {
        jdbc.update("""
                insert into village_postcards (user_id,postcard_date,sender_id,message_en,message_ko,expression,
                  meaning_ko,example_en,opened) values (?,?,?,'Hello','안녕','take a break','잠시 쉬다',?,?)
                """, user.id(), date, sender, "Let's take a break.", opened);
    }

    private void episodeVisit(User user, int dateOffset, int day, boolean cleared, String memory) {
        jdbc.update("""
                insert into npc_mission_sessions (user_id, npc_id, mission_date, mission_key, mission_title_ko,
                  mission_guide_ko, opening_en, opening_ko, suggested_phrases_json, status, cleared_at, created_at,
                  updated_at, episode_key, episode_day, memory_summary)
                values (?, 'oliver', ?, 'letter', '번진 주소', '', '', '', '[]', ?, if(?, now(), null),
                  now(), now(), 'lost-letter', ?, ?)
                """, user.id(), START.plusDays(dateOffset), cleared ? "CLEARED" : "ACTIVE", cleared, day, memory);
    }

    private int rows(User user, String table) {
        return jdbc.queryForObject("select count(*) from " + table + " where user_id=?", Integer.class, user.id());
    }

    private VillageNotebookDto notebook(User user, String query) {
        return request(user, NOTEBOOK + query, HttpMethod.GET, VillageNotebookDto.class);
    }

    private VillagePostcardDto.OpenResponse open(User user) {
        return request(user, TODAY + "/open", HttpMethod.POST, VillagePostcardDto.OpenResponse.class);
    }

    private ClaimResponse claim(User user) {
        return request(user, CLAIM, HttpMethod.POST, ClaimResponse.class);
    }

    private <T> T request(User user, String path, HttpMethod method, Class<T> type) {
        var result = rest.exchange(path, method, user.request(), type);
        assertThat(result.getStatusCode()).isEqualTo(HttpStatus.OK);
        return result.getBody();
    }
}
