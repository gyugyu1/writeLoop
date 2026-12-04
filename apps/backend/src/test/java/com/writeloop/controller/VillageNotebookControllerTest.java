package com.writeloop.controller;

import com.writeloop.dto.LoopPointsRewardDto;
import com.writeloop.dto.VillageNotebookDto;
import com.writeloop.dto.VillageNotebookDto.*;
import com.writeloop.dto.VillagePostcardDto;
import com.writeloop.service.AccessTokenService;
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
    private static final List<String> SENDERS = List.of("oliver", "hazel", "arthur", "chloe", "leo", "celine");
    private static final String NOTEBOOK = "/api/village/notebook";
    private static final String CLAIM = "/api/village/stamps/claim";
    private static final String TODAY = "/api/village/postcards/today";
    private static final LocalDate START = LocalDate.of(2020, 1, 1);
    @Autowired private AccessTokenService tokens;
    @Autowired private PasswordEncoder passwords;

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
    void concurrentSixthOpensReturnBothRewardsWithOneFinalBalanceAndWithdrawalPurgesThem() throws Exception {
        var owner = user();
        var other = user();
        var today = request(owner, TODAY, HttpMethod.GET, VillagePostcardDto.class);
        for (int i = 0; i < SENDERS.size(); i++) {
            if (!SENDERS.get(i).equals(today.senderId())) card(owner, START.plusDays(i), SENDERS.get(i), true);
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
        assertThat(claim(owner).reward()).isNull();
        var stamps = notebook(owner, "").stamps();
        assertThat(stamps.completed()).isTrue();
        assertThat(stamps.rewardClaimed()).isTrue();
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
    void legacyCompletionSharesOneLifetimeAwardAcrossConcurrentManualClaimsAndOpen() throws Exception {
        var owner = user();
        for (int i = 0; i < SENDERS.size(); i++) card(owner, START.plusDays(i), SENDERS.get(i), true);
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
            int awards = 0;
            for (var call : calls) {
                var reward = call.get();
                if (reward != null) {
                    assertThat(reward.earned()).isEqualTo(50);
                    awards++;
                }
            }
            assertThat(awards).isOne();
        }
        assertThat(claim(owner).reward()).isNull();
        assertThat(notebook(owner, "").stamps().rewardClaimed()).isTrue();
        assertThat(jdbc.queryForObject("select balance from loop_point_balances where user_id=?", Integer.class, owner.id())).isEqualTo(255);
    }

    @Test
    void legacyAccountCanClaimBeforeOpeningTodaysCard() {
        var owner = user();
        for (int i = 0; i < SENDERS.size(); i++) card(owner, START.plusDays(i), SENDERS.get(i), true);
        assertThat(claim(owner).reward()).isEqualTo(new LoopPointsRewardDto("villageStampCollection", 50, 250, false));
        assertThat(claim(owner).reward()).isNull();
        assertThat(rows(owner, "village_postcards")).isEqualTo(6);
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

    private void card(User user, LocalDate date, String sender, boolean opened) {
        jdbc.update("""
                insert into village_postcards (user_id,postcard_date,sender_id,message_en,message_ko,expression,
                  meaning_ko,example_en,opened) values (?,?,?,'Hello','안녕','take a break','잠시 쉬다',?,?)
                """, user.id(), date, sender, "Let's take a break.", opened);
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
