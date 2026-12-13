package com.writeloop.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.DailyDifficultyDto;
import com.writeloop.dto.HomeShoppingOrderRequestDto;
import com.writeloop.dto.NowInEnglishEntryRequestDto;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.TestPropertySource;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

@TestPropertySource(properties = {
        "spring.datasource.hikari.maximum-pool-size=1",
        "spring.datasource.hikari.connection-timeout=1000"
})
class SingleConnectionPoolTest extends IntegrationTestSupport {

    @Autowired private PromptRecommendationTimingRecorder timing;
    @Autowired private TodayQuestionRecommendationService recommendations;
    @Autowired private TransactionTemplate transactions;
    @Autowired private FeedbackService feedback;
    @Autowired private NowInEnglishEntryService entries;
    @Autowired private HomeShoppingService shopping;
    @Autowired private LobbyLayoutService layouts;
    @Autowired private LoopPointService points;
    @Autowired private ObjectMapper mapper;

    @Test
    void phasesWaitForTransactionAndSurviveRollback() {
        String guest = "guest-" + UUID.randomUUID();
        timing.beginTrace("DAILY", DailyDifficultyDto.A, null, guest, 0);
        try {
            transactions.executeWithoutResult(tx -> {
                timing.recordPhase("first", 1);
                timing.recordPhase("last", 2);
                assertThat(phases(guest)).isEmpty();
                tx.setRollbackOnly();
            });
        } finally {
            timing.clearTrace();
        }
        assertThat(phases(guest)).containsExactly("first", "last");
    }

    @Test
    void bothRecommendationsPersistTiming() {
        String guest = "guest-" + UUID.randomUUID();
        recommendations.recommend(DailyDifficultyDto.A, null, guest);
        recommendations.recommendFeatured(DailyDifficultyDto.A, null, guest);
        assertThat(phases(guest)).contains("save_exposures", "save_featured_exposure").endsWith("total");
    }

    private List<String> phases(String guest) {
        return jdbc.queryForList("SELECT phase FROM prompt_recommendation_timing_logs WHERE guest_id=? ORDER BY id",
                String.class, guest);
    }

    @Test
    void guestEndpointsRejectMissingIdentityAndOwnerlessSession() {
        var missing = rest.postForEntity("/api/feedback",
                Map.of("promptId", "prompt-a-1", "answer", "I like books."), JsonNode.class);
        assertThat(missing.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(missing.getBody().path("code").asText()).isEqualTo("GUEST_ID_REQUIRED");

        String id = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO answer_sessions (id,prompt_id,status) VALUES (?,'prompt-a-1','COMPLETED')", id);
        var orphan = rest.postForEntity("/api/feedback/{id}/complete",
                Map.of("guestId", "guest-" + UUID.randomUUID()), JsonNode.class, id);
        assertThat(orphan.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(orphan.getBody().path("code").asText()).isEqualTo("SESSION_OWNERSHIP_MISMATCH");
    }

    @Test
    void questionRewardIsReturnedAfterCompletion() {
        long user = newUser();
        String id = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO answer_sessions (id,prompt_id,user_id,status) VALUES (?,'prompt-a-1',?,'READY_TO_FINISH')",
                id, user);
        jdbc.update("""
                INSERT INTO answer_attempts (session_id,attempt_no,attempt_type,answer_text,feedback_summary,visible_feedback_snapshot_json)
                VALUES (?,1,'INITIAL','I like books.','ready','{"schemaVersion":1,"state":"READY_TO_FINISH"}')
                """, id);
        assertThat(feedback.finish(id, null, user).loopPoints().earned()).isEqualTo(30);
        assertThat(feedback.finish(id, null, user).loopPoints()).isNull();
    }

    @Test
    void entryRewardIsReturnedOnce() {
        long user = newUser();
        var request = new NowInEnglishEntryRequestDto(UUID.randomUUID().toString(), "I like books.", null, null, null, null);
        assertThat(entries.createEntryWithPoints(user, request).loopPoints().earned()).isEqualTo(10);
        assertThat(entries.createEntryWithPoints(user, request).loopPoints()).isNull();
    }

    @Test
    void orderAndLayoutUseOneConnection() {
        long user = newUser();
        var product = HomeShoppingService.PRODUCTS.stream()
                .filter(item -> !WardrobeService.isWearable(item.type())).findFirst().orElseThrow();
        int price = HomeShoppingService.priceOn(product, points.seoulToday());
        var order = shopping.order(user, new HomeShoppingOrderRequestDto(product.type(), price));
        assertThat(order.balance()).isEqualTo(LoopPointService.START_GIFT - price);
        assertThat(layouts.saveLayout(user, mapper.valueToTree(order.layout()))).isEqualTo(order.layout());
    }

    private long newUser() {
        String email = UUID.randomUUID() + "@example.com";
        jdbc.update("INSERT INTO users (email,password_hash,display_name,email_verified,verified_at) VALUES (?, 'unused',?,1,NOW())",
                email, "p" + email.substring(0, 8));
        return jdbc.queryForObject("SELECT id FROM users WHERE email=?", Long.class, email);
    }
}
