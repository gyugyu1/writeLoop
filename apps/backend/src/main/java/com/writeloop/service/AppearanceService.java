package com.writeloop.service;

import com.writeloop.dto.AppearanceDto;
import com.writeloop.dto.AppearancePurchaseRequestDto;
import com.writeloop.dto.AppearancePurchaseResponseDto;
import com.writeloop.exception.ApiException;
import com.writeloop.persistence.AppearanceItemEntity;
import com.writeloop.persistence.AppearanceItemRepository;
import com.writeloop.persistence.AppearanceLookEntity;
import com.writeloop.persistence.AppearanceLookRepository;
import com.writeloop.persistence.LoopPointBalanceEntity;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 플레이어 캐릭터 외모: 계정마다 부위별로 고른 모양과 룹으로 산 특별 모양을 저장하고 돌려준다.
 * 외모 항목(부위, 기본·특별, 가격, 처음 값)은 아이템 목록 파일(ItemCatalog)의 kind appearance에서 읽는다.
 * API와 고른 외모 표는 부위마다 part(앱의 부품·색 id)를 쓰고, 산 특별 모양 표는 목록 id(look-부위-part, 전체에서 하나)를 쓴다.
 * 고른 모양 줄이 없으면 처음 고르기가 필요하다(이미 있는 계정도 같다). 처음 고르기에서는 기본 모양만 고를 수 있다.
 * 기본·가진 모양 사이에서 바꾸는 것은 무료다. 특별 모양은 룹 차감과 소유 지급을 한 트랜잭션으로 산다(옷집 계산대와 같은 방식).
 */
@Service
@RequiredArgsConstructor
public class AppearanceService {

    static final String INVALID_CODE = "APPEARANCE_INVALID";
    static final String INVALID_MESSAGE = "고를 수 없는 모양이에요";
    /** 룹 기록의 출처 앞부분(뒤에 외모 목록 id). 같은 모양은 계정마다 한 번만 산다. */
    static final String PURCHASE_SOURCE_PREFIX = "appearance-";

    private final AppearanceItemRepository itemRepository;
    private final AppearanceLookRepository lookRepository;
    private final LoopPointService loopPointService;

    @Transactional(readOnly = true)
    public AppearanceDto getAppearance(Long userId) {
        return toDto(itemRepository.findAllByUserIdOrderByAcquiredAtAscIdAsc(userId), lookRepository.findById(userId).orElse(null));
    }

    /**
     * 부위별 외모를 한꺼번에 바꾼다. 빠진 부위(null)는 지금 값(처음이면 처음 값)을 둔다.
     * 모르는 외모, 다른 부위의 외모, 가지지 않은 특별 모양, 처음 고르기의 특별 모양이 하나라도 있으면 400 APPEARANCE_INVALID이고 아무것도 바꾸지 않는다.
     * 처음 저장하면 처음 고르기를 마친 것이 된다.
     * 계정별 저장은 룹 잔액 행 잠금(구매와 같은 잠금)으로 줄 세운다. 두 기기가 서로 다른 부위를 동시에 바꿔도
     * 뒤의 저장이 앞의 저장을 읽은 뒤 자기 부위만 바꾸므로 둘 다 남고, 처음 저장이 겹쳐도 외모 행을 두 번 만들지 않는다.
     */
    @Transactional
    public AppearanceDto saveLook(Long userId, AppearanceDto.Look requested) {
        return saveLook(userId, requested, false);
    }

    /**
     * firstPickOnly가 참이면 처음 고르기 화면의 저장이다. 잠근 뒤 보니 이미 처음 고르기를 마쳤으면(다른 기기가 먼저 저장함)
     * 아무것도 바꾸지 않고 지금 외모를 돌려준다.
     */
    @Transactional
    public AppearanceDto saveLook(Long userId, AppearanceDto.Look requested, boolean firstPickOnly) {
        // 잔액 행이 없으면(룹을 처음 다룸) 먼저 만든다(시작 선물). 그 뒤 이 트랜잭션의 첫 문장이 잠금이라 아래 읽기는 최신 값이다
        loopPointService.ensureAccount(userId);
        loopPointService.lockAccount(userId);
        List<AppearanceItemEntity> items = itemRepository.findAllByUserIdOrderByAcquiredAtAscIdAsc(userId);
        AppearanceLookEntity saved = lookRepository.findById(userId).orElse(null);
        boolean firstPick = saved == null;
        if (firstPickOnly && !firstPick) {
            return toDto(items, saved);
        }
        Set<String> owned = items.stream().map(AppearanceItemEntity::getItemId).collect(Collectors.toSet());
        Map<String, String> next = currentLook(saved);
        for (Map.Entry<String, String> entry : asMap(requested).entrySet()) {
            String part = entry.getValue();
            if (part == null) {
                continue;
            }
            ItemCatalog.Item item = ItemCatalog.DEFAULT.findAppearance(entry.getKey(), part);
            boolean allowed = item != null
                    && (item.isBasicAppearance() || (!firstPick && owned.contains(item.id())));
            if (!allowed) {
                throw new ApiException(HttpStatus.BAD_REQUEST, INVALID_CODE, INVALID_MESSAGE);
            }
            next.put(entry.getKey(), part);
        }
        Instant now = Instant.now();
        if (saved == null) {
            saved = new AppearanceLookEntity(userId, next, now);
        } else {
            saved.choose(next, now);
        }
        lookRepository.save(saved);
        return toDto(items, saved);
    }

    /**
     * 특별 외모 하나를 산다. 한 트랜잭션에서 잔액 행을 잠그고 외모·판매·소유·가격·잔액을 본 뒤 룹을 차감하고 가진 것에 더한다.
     * 하나라도 맞지 않으면 아무것도 바뀌지 않는다. 산 모양을 고르는 것은 따로(PUT look) 한다.
     */
    @Transactional
    public AppearancePurchaseResponseDto purchase(Long userId, AppearancePurchaseRequestDto request) {
        // 시작 선물(처음이면)은 구매와 따로 먼저 넣는다(홈쇼핑·옷집과 같다)
        loopPointService.ensureAccount(userId);
        if (request == null || request.slot() == null || request.id() == null || request.price() == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_ORDER", "주문 내용이 맞지 않아요.");
        }
        // 이 트랜잭션의 첫 문장은 잔액 행 잠금이다(그 뒤의 읽기가 최신 값이다)
        LoopPointBalanceEntity balance = loopPointService.lockAccount(userId);
        ItemCatalog.Item item = ItemCatalog.DEFAULT.findAppearance(request.slot(), request.id());
        if (item == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, "APPEARANCE_NOT_FOUND", "없는 모양이에요.");
        }
        if (item.isBasicAppearance() || item.price() == null) {
            throw new ApiException(HttpStatus.CONFLICT, "NOT_FOR_SALE", "판매하지 않는 모양이에요.");
        }
        List<AppearanceItemEntity> items = itemRepository.findAllByUserIdOrderByAcquiredAtAscIdAsc(userId);
        String itemId = item.id();
        if (items.stream().anyMatch(owned -> itemId.equals(owned.getItemId()))) {
            throw new ApiException(HttpStatus.CONFLICT, "ALREADY_OWNED", "이미 가진 모양이에요.");
        }
        int price = item.price();
        if (request.price() != price) {
            throw new ApiException(HttpStatus.CONFLICT, "PRICE_CHANGED", "가격이 바뀌었어요. 다시 확인해 주세요.");
        }
        if (balance.getBalance() < price) {
            throw new ApiException(HttpStatus.CONFLICT, "NOT_ENOUGH_LOOP_POINTS", "룹이 모자라요.");
        }
        Instant now = Instant.now();
        itemRepository.saveAndFlush(new AppearanceItemEntity(userId, itemId, now));
        loopPointService.spend(balance, price, HomeShoppingService.PURCHASE_REASON, PURCHASE_SOURCE_PREFIX + itemId);
        return new AppearancePurchaseResponseDto(item.slot(), item.part(), price, balance.getBalance(), getAppearance(userId));
    }

    /** 지금 고른 외모(부위 순서). 줄이 없거나 저장한 값이 목록에서 사라졌으면 그 부위는 처음 값이다. */
    private static Map<String, String> currentLook(AppearanceLookEntity saved) {
        Map<String, String> look = new LinkedHashMap<>(ItemCatalog.DEFAULT.appearanceDefaults());
        // 입 선택을 지원하던 앱과 DB 행은 항상 기본 입을 사용한다.
        look.put("mouth", "classic");
        if (saved != null) {
            saved.look().forEach((slot, part) -> {
                if (ItemCatalog.DEFAULT.findAppearance(slot, part) != null) {
                    look.put(slot, part);
                }
            });
        }
        return look;
    }

    private static Map<String, String> asMap(AppearanceDto.Look look) {
        Map<String, String> bySlot = new LinkedHashMap<>();
        if (look == null) {
            return bySlot;
        }
        bySlot.put("hair", look.hair());
        bySlot.put("eyes", look.eyes());
        bySlot.put("nose", look.nose());
        bySlot.put("skin", look.skin());
        bySlot.put("hairColor", look.hairColor());
        return bySlot;
    }

    private static AppearanceDto toDto(List<AppearanceItemEntity> items, AppearanceLookEntity saved) {
        Map<String, String> look = currentLook(saved);
        // 목록에서 사라진 모양(옛 항목)은 보이지 않는다
        List<AppearanceDto.Owned> owned = new ArrayList<>();
        for (AppearanceItemEntity entity : items) {
            ItemCatalog.Item item = ItemCatalog.DEFAULT.find(entity.getItemId());
            if (item != null && item.isAppearance() && !item.isBasicAppearance()) {
                owned.add(new AppearanceDto.Owned(item.slot(), item.part(), entity.getAcquiredAt()));
            }
        }
        return new AppearanceDto(
                new AppearanceDto.Look(look.get("hair"), look.get("eyes"), look.get("nose"), look.get("mouth"), look.get("skin"), look.get("hairColor")),
                List.copyOf(owned),
                saved == null
        );
    }
}
