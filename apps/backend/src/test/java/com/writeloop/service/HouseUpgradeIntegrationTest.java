package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.writeloop.dto.HouseUpgradeDto;
import com.writeloop.dto.HouseUpgradeDto.PaymentMode;
import com.writeloop.dto.HouseUpgradeDto.Repayment;
import com.writeloop.dto.HouseUpgradeDto.Upgrade;
import com.writeloop.exception.ApiException;
import com.writeloop.support.IntegrationTestSupport;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class HouseUpgradeIntegrationTest extends IntegrationTestSupport {
    private static final Instant BEFORE_MIDNIGHT = Instant.parse("2026-12-06T14:59:59Z");
    private static final AtomicReference<Instant> NOW = new AtomicReference<>(BEFORE_MIDNIGHT);
    @Autowired private HouseUpgradeService houses;
    @Autowired private LobbyLayoutService layouts;
    @Autowired private ObjectMapper json;

    @TestConfiguration
    static class TimeConfig {
        @Bean
        Clock houseClock() {
            Clock clock = mock(Clock.class);
            when(clock.instant()).thenAnswer(i -> NOW.get());
            when(clock.withZone(any(ZoneId.class))).thenAnswer(i -> Clock.fixed(NOW.get(), i.getArgument(0)));
            return clock;
        }
    }

    @BeforeEach
    void beforeMidnight() {
        NOW.set(BEFORE_MIDNIGHT);
    }

    @Test
    void catalogIsPublicAndHouseStateRequiresLogin() {
        var catalog = rest.getForEntity("/api/house-upgrade/catalog", HouseUpgradeCatalog.class);
        assertThat(catalog.getStatusCode().value()).isEqualTo(200);
        assertThat(catalog.getBody().levels()).extracting(HouseUpgradeCatalog.Level::capacity)
                .containsExactly(40, 60, 80, 110);
        assertThat(rest.getForEntity("/api/house-upgrade", String.class).getStatusCode().value()).isEqualTo(401);
    }

    @Test
    void installmentAndStylesRemainUsableDuringConstructionAndCompletionIsReportedOnce() throws Exception {
        long id = account(5000);
        var second = houses.upgrade(id, new Upgrade(2, PaymentMode.INSTALLMENT, 0));
        assertThat(second.justCompletedLevel()).isEqualTo(2);
        assertThat(second.debtRemaining()).isEqualTo(1040);
        assertThat(second.balance()).isEqualTo(5000);
        assertThatThrownBy(() -> houses.upgrade(id, new Upgrade(3, PaymentMode.UPFRONT, null)))
                .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> houses.repay(id, new Repayment(0, false))).isInstanceOf(ApiException.class);
        assertThat(houses.repay(id, new Repayment(1050, false)).balance()).isEqualTo(3960);
        assertThatThrownBy(() -> houses.upgrade(id, new Upgrade(3, PaymentMode.INSTALLMENT, -1)))
                .isInstanceOf(ApiException.class);

        var third = houses.upgrade(id, new Upgrade(3, PaymentMode.INSTALLMENT, 340));
        assertThat(third.pendingCompleteDate()).isEqualTo(LocalDate.of(2026, 12, 7));
        assertThat(third.currentLevel()).isEqualTo(2);
        assertThat(third.debtTotal()).isEqualTo(2000);
        assertThat(houses.buyStyle(id, "floor-pine").ownedStyles()).contains("floor-pine", "floor-basic");
        assertThatThrownBy(() -> houses.buyStyle(id, "floor-pine")).isInstanceOf(ApiException.class);
        assertThat(houses.equipStyle(id, "floor-pine").equippedStyles().get(HouseUpgradeCatalog.Slot.floor)).isEqualTo("floor-pine");
        assertThat(houses.repay(id, new Repayment(100, false)).debtRemaining()).isEqualTo(1900);

        ObjectNode layout = json.valueToTree(LobbyLayoutService.DEFAULT_LAYOUT);
        ((ObjectNode) layout.at("/items/0/floor")).put("x", 10).put("z", 14);
        assertThatThrownBy(() -> layouts.saveLayout(id, layout)).isInstanceOf(ApiException.class);
        NOW.set(BEFORE_MIDNIGHT.plusSeconds(1));
        assertThat(layouts.saveLayout(id, layout).items().getFirst().floor().x()).isEqualTo(10);
        assertThat(simultaneous(() -> houses.state(id).justCompletedLevel())).containsExactlyInAnyOrder(3, null);
        var paid = houses.repay(id, new Repayment(null, true));
        assertThat(paid.balance()).isEqualTo(1460);
        assertThat(paid.debtTargetLevel()).isNull();
        var fourth = houses.upgrade(id, new Upgrade(4, PaymentMode.INSTALLMENT, 0));
        assertThat(fourth.pendingCompleteDate()).isEqualTo(LocalDate.of(2026, 12, 8));
        NOW.set(BEFORE_MIDNIGHT.plusSeconds(86401));
        assertThat(houses.state(id).house().capacity()).isEqualTo(110);
        assertThat(houses.state(id).debtRemaining()).isEqualTo(4550);
    }

    @Test
    void concurrentUpfrontRequestsChargeOnceAndFailedPurchasesLeaveBalanceIntact() throws Exception {
        long id = account(1040);
        assertThat(simultaneous(() -> {
            try {
                houses.upgrade(id, new Upgrade(2, PaymentMode.UPFRONT, null));
                return "OK";
            } catch (ApiException e) {
                return e.getCode();
            }
        })).containsExactlyInAnyOrder("OK", "INVALID_TARGET_LEVEL");
        assertThatThrownBy(() -> houses.buyStyle(id, "roof-sage")).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> houses.equipStyle(id, "roof-sage")).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> houses.upgrade(id, new Upgrade(3, PaymentMode.UPFRONT, null))).isInstanceOf(ApiException.class);
        HouseUpgradeDto state = houses.state(id);
        assertThat(state.balance()).isZero();
        assertThat(state.pendingLevel()).isNull();
        assertThat(state.ownedStyles()).hasSize(5);
        assertThat(jdbc.queryForList("select amount from loop_point_entries where user_id=? and amount<0", Integer.class, id))
                .containsExactly(-1040);
    }

    private long account(int balance) {
        String name = "house-" + UUID.randomUUID().toString().substring(0, 12);
        String email = name + "@example.com";
        jdbc.update("insert into users (email,password_hash,display_name,email_verified) values (?, 'test', ?, 1)", email, name);
        long id = jdbc.queryForObject("select id from users where email=?", Long.class, email);
        houses.state(id);
        jdbc.update("update loop_point_balances set balance=? where user_id=?", balance, id);
        return id;
    }

    private static <T> List<T> simultaneous(Callable<T> action) throws Exception {
        try (var pool = Executors.newFixedThreadPool(2)) {
            var ready = new CountDownLatch(2);
            Callable<T> request = () -> {
                ready.countDown();
                if (!ready.await(10, TimeUnit.SECONDS)) throw new IllegalStateException("동시 요청 대기 시간 초과");
                return action.call();
            };
            var first = pool.submit(request);
            var second = pool.submit(request);
            return java.util.Arrays.asList(first.get(15, TimeUnit.SECONDS), second.get(15, TimeUnit.SECONDS));
        }
    }
}
