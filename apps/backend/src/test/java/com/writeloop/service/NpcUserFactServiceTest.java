package com.writeloop.service;

import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

class NpcUserFactServiceTest extends IntegrationTestSupport {
    private static final LocalDate TODAY = LocalDate.of(2026, 12, 5);
    @Autowired private NpcUserFactService facts;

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
        facts.markMentioned(List.of(first.id()), TODAY.minusDays(2));
        facts.recordFact(user, "oliver", "pet", "dog_name", "Her name is Maple.", TODAY.minusDays(1));
        facts.recordFact(user, "oliver", "general", "dog-name", "An older detail.", TODAY.minusDays(5));
        assertThat(facts.pickCallbackFacts(user, "oliver", TODAY, 2)).isEmpty();
        assertThat(facts.pickCallbackFacts(user, "oliver", TODAY.plusDays(1), 2))
                .containsExactly(new NpcUserFactService.CallbackFact(first.id(), "Her name is Maple."));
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
        facts.markMentioned(candidates.stream().map(NpcUserFactService.CallbackFact::id).toList(), TODAY);
        assertThat(facts.pickCallbackFacts(user, "oliver", TODAY, 2)).isEmpty();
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
