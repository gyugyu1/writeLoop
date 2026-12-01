package com.writeloop.persistence;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

/** 계정이 부위별로 고른 외모. 계정마다 한 줄이고, 줄이 있으면 처음 고르기를 마친 것이다. */
@Entity
@Table(name = "appearance_looks")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class AppearanceLookEntity {

    @Id
    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "hair_item", nullable = false, length = 40)
    private String hairItem;

    @Column(name = "eyes_item", nullable = false, length = 40)
    private String eyesItem;

    @Column(name = "nose_item", nullable = false, length = 40)
    private String noseItem;

    @Column(name = "mouth_item", nullable = false, length = 40)
    private String mouthItem;

    @Column(name = "skin_item", nullable = false, length = 40)
    private String skinItem;

    @Column(name = "hair_color_item", nullable = false, length = 40)
    private String hairColorItem;

    @Column(name = "chosen_at", nullable = false)
    private Instant chosenAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    /** 처음 고르기. look은 부위(hair·eyes·nose·mouth·skin·hairColor) → 외모 part(앱의 부품·색 id)로, 모든 부위가 있어야 한다. */
    public AppearanceLookEntity(Long userId, Map<String, String> look, Instant now) {
        this.userId = userId;
        this.chosenAt = now;
        choose(look, now);
    }

    /** 부위별 외모를 한꺼번에 바꾼다(값은 서비스가 검사한 것). */
    public void choose(Map<String, String> look, Instant now) {
        this.hairItem = look.get("hair");
        this.eyesItem = look.get("eyes");
        this.noseItem = look.get("nose");
        this.mouthItem = look.get("mouth");
        this.skinItem = look.get("skin");
        this.hairColorItem = look.get("hairColor");
        this.updatedAt = now;
    }

    /** 부위 → 외모 part(부위 순서는 ItemCatalog.APPEARANCE_SLOTS와 같다). */
    public Map<String, String> look() {
        Map<String, String> look = new LinkedHashMap<>();
        look.put("hair", hairItem);
        look.put("eyes", eyesItem);
        look.put("nose", noseItem);
        look.put("mouth", mouthItem);
        look.put("skin", skinItem);
        look.put("hairColor", hairColorItem);
        return look;
    }
}
