package com.writeloop.service;

import com.writeloop.dto.HouseUpgradeDto;
import com.writeloop.exception.ApiException;
import com.writeloop.persistence.HouseUpgradeEntity;
import com.writeloop.persistence.HouseUpgradeRepository;
import com.writeloop.persistence.LoopPointBalanceEntity;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Transactional
public class HouseUpgradeService {
    private static final HouseUpgradeCatalog CATALOG = HouseUpgradeCatalog.DEFAULT;
    private final LoopPointService points;
    private final HouseUpgradeRepository houses;
    private final JdbcTemplate jdbc;

    // 배치·가구 구매도 완공 시각부터 확장 범위를 쓴다. 축하 응답은 집 API가 잠금 안에서 한 번 돌려준다.
    @Transactional(readOnly = true)
    public HouseUpgradeCatalog.Level completedLevel(long userId) {
        int level = houses.findById(userId).map(h -> h.completedLevelOn(points.seoulToday())).orElse(1);
        return CATALOG.level(level);
    }

    private record Visit(LoopPointBalanceEntity balance, HouseUpgradeEntity house, LocalDate today, Integer completed) {}

    private Visit visit(long userId) {
        points.ensureAccount(userId);
        LoopPointBalanceEntity balance = points.lockAccount(userId);
        LocalDate today = points.seoulToday();
        HouseUpgradeEntity house = houses.findById(userId).orElseGet(() -> houses.save(new HouseUpgradeEntity(userId)));
        return new Visit(balance, house, today, house.completeIfDue(today));
    }

    public HouseUpgradeDto state(long userId) {
        Visit visit = visit(userId);
        return response(visit, visit.completed());
    }

    public HouseUpgradeDto upgrade(long userId, HouseUpgradeDto.Upgrade order) {
        Visit visit = visit(userId);
        HouseUpgradeEntity house = visit.house();
        if (order.paymentMode() == null) throw invalid("결제 방식을 골라 주세요.");
        if (house.getPendingLevel() != null || house.getDebtRemaining() > 0) {
            throw conflict("UPGRADE_LOCKED", "공사와 잔금 납부를 마치면 다음 단계로 증축할 수 있어요.");
        }
        if (order.targetLevel() != house.getCurrentLevel() + 1 || order.targetLevel() > CATALOG.levels().size()) {
            throw conflict("INVALID_TARGET_LEVEL", "현재 집의 다음 단계만 신청할 수 있어요.");
        }
        HouseUpgradeCatalog.Level target = CATALOG.level(order.targetLevel());
        int charge = target.price();
        if (order.paymentMode() == HouseUpgradeDto.PaymentMode.INSTALLMENT) {
            charge = order.downPayment() == null ? 0 : order.downPayment();
            if (charge < 0 || charge > target.price()) throw invalid("계약금은 0룹부터 증축비까지 낼 수 있어요.");
        } else if (order.downPayment() != null) {
            throw invalid("계약금은 나눠 갚기를 선택할 때 입력해 주세요.");
        }
        spend(visit.balance(), charge, "HOUSE_UPGRADE", "level-" + target.level());
        LocalDate due = target.constructionDays() == 0 ? null : visit.today().plusDays(target.constructionDays());
        house.startUpgrade(target.level(), due, target.price() - charge);
        Integer completed = due == null ? Integer.valueOf(target.level()) : visit.completed();
        return response(visit, completed);
    }

    public HouseUpgradeDto repay(long userId, HouseUpgradeDto.Repayment payment) {
        Visit visit = visit(userId);
        HouseUpgradeEntity house = visit.house();
        if (payment.payInFull() == (payment.amount() != null) || payment.amount() != null && payment.amount() < 1) {
            throw invalid("1룹 이상의 납부액 또는 전액 납부를 선택해 주세요.");
        }
        int remaining = house.getDebtRemaining();
        if (remaining == 0) throw conflict("NO_HOUSE_DEBT", "남은 잔금이 없어요.");
        int charge = payment.payInFull() ? remaining : Math.min(payment.amount(), remaining);
        spend(visit.balance(), charge, "HOUSE_REPAYMENT", house.getDebtTargetLevel() + "-" + remaining);
        house.repay(charge);
        return response(visit, visit.completed());
    }

    public HouseUpgradeDto buyStyle(long userId, String id) {
        Visit visit = visit(userId);
        HouseUpgradeCatalog.Style style = style(id);
        if (ownedStyles(userId).contains(id)) throw conflict("ALREADY_OWNED", "이미 가진 스타일이에요.");
        spend(visit.balance(), style.price(), "HOUSE_STYLE", id);
        jdbc.update("insert into user_house_styles (user_id, style_id) values (?, ?)", userId, id);
        return response(visit, visit.completed());
    }

    public HouseUpgradeDto equipStyle(long userId, String id) {
        Visit visit = visit(userId);
        HouseUpgradeCatalog.Style style = style(id);
        if (!ownedStyles(userId).contains(id)) throw conflict("STYLE_NOT_OWNED", "먼저 스타일을 구매해 주세요.");
        visit.house().equip(style.slot(), id);
        return response(visit, visit.completed());
    }

    private HouseUpgradeCatalog.Style style(String id) {
        return CATALOG.styles().stream().filter(s -> s.id().equals(id)).findFirst()
                .orElseThrow(() -> invalid("알 수 없는 집 스타일이에요."));
    }

    private List<String> ownedStyles(long userId) {
        Set<String> bought = new HashSet<>(jdbc.queryForList(
                "select style_id from user_house_styles where user_id = ?", String.class, userId));
        return CATALOG.styles().stream().filter(s -> s.price() == 0 || bought.contains(s.id()))
                .map(HouseUpgradeCatalog.Style::id).toList();
    }

    private void spend(LoopPointBalanceEntity balance, int amount, String reason, String key) {
        if (balance.getBalance() < amount) throw conflict("NOT_ENOUGH_LOOP_POINTS", "룹이 모자라요.");
        if (amount > 0) points.spend(balance, amount, reason, key);
    }

    private HouseUpgradeDto response(Visit visit, Integer completed) {
        HouseUpgradeEntity h = visit.house();
        return new HouseUpgradeDto(h.getCurrentLevel(), h.getPendingLevel(), h.getPendingCompleteDate(), completed,
                h.getDebtRemaining(), h.getDebtTotal(), h.getDebtTargetLevel(), visit.balance().getBalance(),
                CATALOG.level(h.getCurrentLevel()), h.equippedStyles(), ownedStyles(h.getUserId()));
    }

    private static ApiException invalid(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, "INVALID_HOUSE_ORDER", message);
    }

    private static ApiException conflict(String code, String message) {
        return new ApiException(HttpStatus.CONFLICT, code, message);
    }
}
