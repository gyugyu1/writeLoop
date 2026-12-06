package com.writeloop.service;

import com.writeloop.dto.FurnitureInteractionDto.*;
import com.writeloop.exception.ApiException;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.temporal.ChronoUnit;
import java.util.List;

@Service
@RequiredArgsConstructor
public class FurnitureInteractionService {
    private final LoopPointService points;
    private final LobbyLayoutService layouts;
    private final FurnitureDailyBuffStore store;

    @Transactional(readOnly = true)
    public Today today(long userId) {
        var date = points.seoulToday();
        return new Today(date, List.copyOf(store.today(userId, date).values()));
    }

    @Transactional
    public Result interact(long userId, Request request) {
        if (request == null || request.itemId() == null || !LobbyLayoutService.ITEM_ID.matcher(request.itemId()).matches()
                || request.furnitureType() == null || request.furnitureType().isBlank()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_FURNITURE_INTERACTION", "가구 ID와 종류를 확인해 주세요.");
        }
        var category = FurnitureBuffCategory.forType(request.furnitureType());
        if (category == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "UNSUPPORTED_FURNITURE", "버프를 주는 가구가 아니에요.");
        }
        points.ensureAccount(userId);
        points.lockAccount(userId);
        layouts.requirePlacedForInteraction(userId, request.itemId(), request.furnitureType());

        var now = points.currentInstant().truncatedTo(ChronoUnit.MICROS);
        var date = LoopPointService.seoulDate(now);
        var buffs = store.today(userId, date);
        var current = buffs.get(category);
        int amount = category.bonus(request.furnitureType());
        Outcome outcome;
        Integer previous = null;
        if (current.status() == Status.CONSUMED) {
            outcome = Outcome.ALREADY_CONSUMED;
        } else if (current.bonusAmount() >= amount) {
            outcome = Outcome.ALREADY_ACTIVE;
        } else {
            outcome = current.status() == Status.NONE ? Outcome.ACTIVATED : Outcome.UPGRADED;
            if (outcome == Outcome.UPGRADED) previous = current.bonusAmount();
            var active = new Buff(category, Status.ACTIVE, request.furnitureType(), request.itemId(), amount,
                    category.label, category.targetLabel, now, null);
            store.activate(userId, date, active);
            buffs.put(category, active);
        }
        return new Result(outcome, previous, buffs.get(category), date, List.copyOf(buffs.values()));
    }
}
