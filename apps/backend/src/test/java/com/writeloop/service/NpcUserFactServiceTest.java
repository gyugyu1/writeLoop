package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

class NpcUserFactServiceTest extends IntegrationTestSupport {
    private static final LocalDate TODAY = LocalDate.of(2026, 12, 5);
    @Autowired private NpcUserFactService facts;
    @Autowired private ObjectMapper json;

    private NpcUserFactService factsWithFixedClock() {
        var clock = Clock.fixed(TODAY.atStartOfDay(ZoneId.of("Asia/Seoul")).toInstant(), ZoneOffset.UTC);
        var beans = new StaticListableBeanFactory(Map.of("clock", clock));
        return new NpcUserFactService(JdbcClient.create(jdbc), json, beans.getBeanProvider(Clock.class));
    }

    private long user() {
        String name = "fact-" + UUID.randomUUID().toString().substring(0, 16);
        String email = name + "@example.com";
        jdbc.update("insert into users (email,password_hash,display_name) values (?, 'unused', ?)", email, name);
        return jdbc.queryForObject("select id from users where email=?", Long.class, email);
    }

    @Test
    void repeatedKeyKeepsLatestDetailAndCooldownAcrossUpserts() {
        long user = user();
        facts.recordFact(user, "oliver", " PET ", " Dog Name ", "  Maple   the dog. ", TODAY.minusDays(6));
        var first = facts.pickCallbackFacts(user, "oliver", TODAY.minusDays(4), 1).getFirst();
        assertThat(first.factText()).isEqualTo("Maple the dog.");
        facts.markMentioned(List.of(first), TODAY.minusDays(2));
        facts.recordFact(user, "oliver", "pet", "dog_name", "Her name is Maple.", TODAY.minusDays(1));
        facts.recordFact(user, "oliver", "general", "dog-name", "An older detail.", TODAY.minusDays(5));
        assertThat(facts.pickCallbackFacts(user, "oliver", TODAY, 2)).isEmpty();
        assertThat(facts.pickCallbackFacts(user, "oliver", TODAY.plusDays(1), 2))
                .extracting(NpcUserFactService.CallbackFact::factText).containsExactly("Her name is Maple.");
    }

    @Test
    void prefersMatureFactsThenYesterdayWithinOneAccountAndNeighbor() {
        long user = user();
        facts.recordFact(user, "oliver", "habit", "a", "From yesterday.", TODAY.minusDays(1));
        facts.recordFact(user, "oliver", "pet", "b", "From two days ago.", TODAY.minusDays(2));
        facts.recordFact(user, "oliver", "plan", "c", "From today.", TODAY);
        facts.recordFact(user, "oliver", "plan", "d", "From tomorrow.", TODAY.plusDays(1));
        facts.recordFact(user, "luna", "hobby", "b", "Luna heard this.", TODAY.minusDays(3));
        facts.recordFact(user(), "oliver", "mood", "b", "Someone else's news.", TODAY.minusDays(3));
        var candidates = facts.pickCallbackFacts(user, "oliver", TODAY, 2);
        assertThat(candidates).extracting(NpcUserFactService.CallbackFact::factText)
                .containsExactly("From two days ago.", "From yesterday.");
        assertThat(facts.pickCallbackFacts(user, "oliver", TODAY, 1)).containsExactly(candidates.getFirst());
        facts.markMentioned(candidates, TODAY);
        assertThat(facts.pickCallbackFacts(user, "oliver", TODAY, 2)).isEmpty();
    }

    @Test
    void contextCanPromoteOlderHighImportanceFactsAndExpiryHonorsBothBoundaries() {
        long user = user();
        var context = new NpcMemoryContext(List.of("music"), "", List.of(), List.of("music"), "", "");
        facts.recordFact(user, "arthur", new NpcUserFactService.Fact("hobby", "piano", "Piano.", 5, List.of("music")), null, TODAY.minusDays(10));
        facts.recordFact(user, "arthur", "mood", "expired", "Expired.", TODAY.minusDays(3));
        facts.recordFact(user, "arthur", "plan", "expired_plan", "Expired plan.", TODAY.minusDays(8));
        facts.recordFact(user, "arthur", "mood", "valid", "Current mood.", TODAY.minusDays(2));
        facts.recordFact(user, "arthur", "plan", "valid_plan", "Current plan.", TODAY.minusDays(7));
        var first = facts.pickCallbackFacts(user, "arthur", TODAY, 9, context);
        assertThat(first).extracting(NpcUserFactService.CallbackFact::factText).containsExactly("Piano.", "Current plan.");
        facts.markMentioned(first, TODAY);
        assertThat(facts.pickCallbackFacts(user, "arthur", TODAY, 9, context))
                .extracting(NpcUserFactService.CallbackFact::factText).containsExactly("Current mood.");
    }

    @Test
    void replacementRevokesPublicKeyAndAnInFlightOpeningCannotConsumeTheNewVersion() {
        long user = user();
        var fact = new NpcUserFactService.Fact("preference", "evening_music", "They enjoy jazz on quiet evenings.", null, List.of("music"));
        var gossipKey = NpcGossip.keyFor(NpcMissionCatalog.LUNA, fact);
        assertThat(gossipKey).isEqualTo("talk:preference");
        facts.recordFact(user, "luna", fact, gossipKey, TODAY.minusDays(3));
        var selected = facts.pickCallbackFacts(user, "luna", TODAY, 2);
        facts.recordFact(user, "luna", "hobby", "evening_music", "Sensitive.", TODAY.minusDays(2));
        facts.markMentioned(selected, TODAY);
        facts.recordFact(user, "luna", fact, gossipKey, TODAY.minusDays(3));
        assertThat(jdbc.queryForMap("select fact_text, importance, gossip_key, last_mentioned_date from npc_user_facts where user_id=?", user))
                .containsEntry("fact_text", "Sensitive.").containsEntry("gossip_key", null).containsEntry("last_mentioned_date", null);
        assertThat(facts.pickCallbackFacts(user, "luna", TODAY, 2)).extracting(NpcUserFactService.CallbackFact::factText)
                .containsExactly("Sensitive.");
    }

    @Test
    @Transactional
    void protectsAtMostEightAndRemovesExpiredStateFirst() {
        var facts = factsWithFixedClock();
        long user = user();
        for (int i = 1; i <= 8; i++) {
            facts.recordFact(user, "luna", new NpcUserFactService.Fact("pet", "pet_" + i, "Pet.", 4, List.of()), null, TODAY.minusDays(100 + i));
        }
        facts.recordFact(user, "luna", "plan", "expired", "Expired.", TODAY.minusDays(8));
        for (int i = 1; i <= 11; i++) facts.recordFact(user, "luna", "hobby", "recent_" + i, "Recent.", TODAY);
        facts.recordFact(user, "luna", new NpcUserFactService.Fact("hobby", "important", "Lasting.", 5, List.of()), null, TODAY);
        assertThat(jdbc.queryForList("select fact_key from npc_user_facts where user_id=?", String.class, user))
                .hasSize(20).contains("important", "pet_8").doesNotContain("expired");
        facts.recordFact(user, "luna", "habit", "another", "Another.", TODAY);
        assertThat(jdbc.queryForList("select fact_key from npc_user_facts where user_id=?", String.class, user))
                .hasSize(20).contains("important", "pet_7", "another").doesNotContain("pet_8");
    }

    @Test
    @Transactional
    void evictionRemovesExpiredMoodAndPlanButKeepsBothAtTheirExpiryBoundaries() {
        var facts = factsWithFixedClock();
        long user = user();
        facts.recordFact(user, "luna", "mood", "expired_mood", "Expired mood.", TODAY.minusDays(3));
        facts.recordFact(user, "luna", "mood", "valid_mood", "Current mood.", TODAY.minusDays(2));
        facts.recordFact(user, "luna", "plan", "expired_plan", "Expired plan.", TODAY.minusDays(8));
        facts.recordFact(user, "luna", "plan", "valid_plan", "Current plan.", TODAY.minusDays(7));
        for (int i = 1; i <= 16; i++) {
            facts.recordFact(user, "luna", "general", "older_" + i, "Older detail.", TODAY.minusDays(100));
        }
        facts.recordFact(user, "luna", "general", "new_a", "New detail A.", TODAY);
        facts.recordFact(user, "luna", "general", "new_b", "New detail B.", TODAY);
        assertThat(jdbc.queryForList("select fact_key from npc_user_facts where user_id=?", String.class, user))
                .hasSize(20).contains("valid_mood", "valid_plan").doesNotContain("expired_mood", "expired_plan");
    }

    @Test
    void concurrentInsertsRetainTwentyMostRecentFactsForEachNeighbor() throws Exception {
        long user = user();
        facts.recordFact(user, "luna", "habit", "walk", "Evening walk.", TODAY.minusDays(30));
        var start = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(4)) {
            var writes = new ArrayList<Future<?>>();
            for (int age = 1; age <= 24; age++) {
                int days = age;
                writes.add(pool.submit(() -> {
                    start.await();
                    facts.recordFact(user, "oliver", "hobby", "sketch_" + days, "Sketch " + days, TODAY.minusDays(days));
                    return null;
                }));
            }
            start.countDown();
            for (var write : writes) write.get(15, TimeUnit.SECONDS);
        }
        assertThat(jdbc.queryForList("select fact_text from npc_user_facts where user_id=? and npc_id='oliver' order by source_date",
                String.class, user)).hasSize(20).first().isEqualTo("Sketch 20");
        assertThat(facts.pickCallbackFacts(user, "luna", TODAY, 1)).extracting(NpcUserFactService.CallbackFact::factText)
                .containsExactly("Evening walk.");
    }
}
