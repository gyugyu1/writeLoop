package com.writeloop.service;

import com.writeloop.dto.LaroopDialogueDto;
import com.writeloop.dto.LaroopDialogueDto.Line;
import com.writeloop.dto.LaroopDialogueDto.Scene;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class LaroopDialogueIntegrationTest extends IntegrationTestSupport {
    private static final String API = "/api/village/laroop/dialogue/today";
    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    @Autowired private AccessTokenService tokens;
    @MockitoBean private OpenAiLaroopDialogueClient generator;
    @MockitoBean private Clock clock;

    @BeforeEach
    void beforeSeoulMidnight() {
        when(generator.circuitAvailable()).thenReturn(true);
        setTime("2026-12-05T14:59:59Z");
    }

    @Test
    void guestAndNewLearnerCanUseSeededCatalogWithoutReservingAPack() {
        var guest = today(null, null);
        assertThat(guest.dailyPack()).isEmpty();
        assertThat(guest.commonPool()).extracting(Line::role).contains("scout", "scanner", "slang");
        assertThat(guest.commonPool()).extracting(Line::triggerKey).contains(
                "postcard_unopened", "mission_oliver", "mission_hazel", "writing_not_started", "loops_plentiful",
                "near_chloe", "near_arthur", "near_leo", "near_celine", "near_oliver", "near_hazel",
                "mission_milo", "mission_luna", "mission_kyle", "near_milo", "near_luna", "near_kyle",
                "room_furnished", "room_sparse", "outfit_changed", "hair_changed", "makeup_changed",
                "outdoor_clear", "outdoor_cloudy", "outdoor_rain", "outdoor_snow", "outdoor_morning",
                "outdoor_day", "outdoor_evening", "outdoor_night", "idle_still", "shop_linger", "late_night",
                "rain", "snow", "walking_circles", "wall_blocked");
        long user = user();
        assertThat(today(user, new Scene("책상", null, null))).isEqualTo(guest);
        assertThat(rows(user)).isZero();
        verifyNoInteractions(generator);
    }

    @Test
    void concurrentFocusFallsBackWhileOneRequestGeneratesAndLaterReadsReuseThePack() throws Exception {
        long owner = user();
        learn(owner);
        var scene = new Scene("의자 두 개", "파란 후드", "비");
        var entered = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        var pack = IntStream.rangeClosed(1, 6).mapToObj(i -> new Line("daily-" + i, "scanner", "neighbor",
                "near_oliver", "고글에 딱 걸렸어!", null, null, null, 80, 1)).toList();
        when(generator.generate(any(), anyList(), eq(scene), anyList(), any())).thenAnswer(call -> {
            call.<Runnable>getArgument(4).run();
            assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
            assertThat(LlmRequestDeadline.attemptTimeout(Duration.ofMinutes(1))).isLessThanOrEqualTo(LaroopDialogueService.DEADLINE);
            NpcLearningContext.Material material = call.getArgument(0);
            assertThat(material.diaries()).containsExactly("We hung out today.");
            entered.countDown();
            assertThat(release.await(10, TimeUnit.SECONDS)).isTrue();
            return pack;
        });
        try (var executor = Executors.newSingleThreadExecutor()) {
            var first = executor.submit(() -> today(owner, scene));
            try {
                assertThat(entered.await(10, TimeUnit.SECONDS)).isTrue();
                var simultaneous = today(owner, null);
                assertThat(simultaneous.dailyPack()).isEmpty();
                assertThat(simultaneous.commonPool()).isNotEmpty();
            } finally {
                release.countDown();
            }
            assertThat(first.get(10, TimeUnit.SECONDS).dailyPack()).isEqualTo(pack);
        }
        assertThat(today(owner, null).dailyPack()).isEqualTo(pack);
        assertThat(today(user(), null).dailyPack()).isEmpty();
        assertThat(rows(owner)).isOne();
        verify(generator, times(1)).generate(any(), anyList(), any(), anyList(), any());
    }

    @Test
    void openCircuitLeavesTodaysPackUnclaimed() {
        long owner = user();
        learn(owner);
        when(generator.circuitAvailable()).thenReturn(false);
        assertThat(today(owner, null).dailyPack()).isEmpty();
        assertThat(rows(owner)).isZero();
        verify(generator, never()).generate(any(), anyList(), any(), anyList(), any());
    }

    @Test
    void timeoutConsumesOnlyTodaysAttemptAndSeoulMidnightAllowsAnother() {
        long owner = user();
        learn(owner);
        when(generator.generate(any(), anyList(), isNull(), anyList(), any()))
                .thenAnswer(call -> {
                    call.<Runnable>getArgument(4).run();
                    throw new LlmRequestDeadline.ExceededException(Duration.ZERO);
                });
        var fallback = today(owner, null);
        assertThat(fallback.date()).isEqualTo(LocalDate.of(2026, 12, 5));
        assertThat(fallback.dailyPack()).isEmpty();
        assertThat(fallback.commonPool()).isNotEmpty();
        assertThat(today(owner, null)).isEqualTo(fallback);
        setTime("2026-12-05T15:00:00Z");
        assertThat(today(owner, null).date()).isEqualTo(fallback.date().plusDays(1));
        verify(generator, times(2)).generate(any(), anyList(), isNull(), anyList(), any());
        assertThat(rows(owner)).isEqualTo(2);
    }

    private void setTime(String instant) {
        when(clock.withZone(SEOUL)).thenReturn(Clock.fixed(Instant.parse(instant), SEOUL));
    }

    private LaroopDialogueDto today(Long userId, Scene scene) {
        var headers = new HttpHeaders();
        if (userId != null) headers.setBearerAuth(tokens.issueAccessToken(userId));
        var response = rest.postForEntity(API, new HttpEntity<>(scene, headers), LaroopDialogueDto.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getHeaders().getCacheControl()).contains("no-store");
        return response.getBody();
    }

    private long user() {
        String name = "pet-" + UUID.randomUUID();
        String email = name + "@example.com";
        jdbc.update("insert into users (email,password_hash,display_name) values (?, 'unused', ?)", email, name);
        return jdbc.queryForObject("select id from users where email = ?", Long.class, email);
    }

    private void learn(long user) {
        jdbc.update("insert into diary_entries (id,user_id,entry_text,is_draft) values (?,?,'We hung out today.',0)",
                UUID.randomUUID().toString(), user);
    }

    private int rows(long user) {
        return jdbc.queryForObject("select count(*) from laroop_daily_dialogue_packs where user_id = ?", Integer.class, user);
    }
}
