package com.writeloop.dto;

import java.time.Instant;
import java.util.List;

/**
 * 플레이어 캐릭터 외모: 부위별로 고른 모양(처음 고르기 전이면 처음 값), 산 특별 모양(산 순서), 처음 고르기가 필요한지.
 * 모양은 부위와 앱의 부품·색 id(아이템 목록의 part. 부위 안에서만 하나)로 가리킨다.
 * 기본 모양은 모두가 가지므로 owned에 넣지 않는다. 외모 항목의 이름·tier·가격·그리기 정보는 GET /api/catalog의 kind appearance에 있다.
 * 앱 types.ts의 Appearance와 같은 모양이다.
 */
public record AppearanceDto(Look look, List<Owned> owned, boolean needsFirstPick) {

    /** 부위 여섯의 외모 part. 요청 본문으로도 쓴다(빠진 부위는 지금 값을 두고 mouth는 항상 classic). */
    public record Look(String hair, String eyes, String nose, String mouth, String skin, String hairColor) {
    }

    public record Owned(String slot, String id, Instant acquiredAt) {
    }
}
