package com.writeloop.persistence;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.Instant;

/** 계정이 룹으로 산 특별 외모 하나(모양마다 하나). item_id는 아이템 목록 id(look-부위-part)다. 기본 외모는 모두가 가져 행을 두지 않는다. */
@Entity
@Table(name = "appearance_items")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class AppearanceItemEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "item_id", nullable = false, length = 40)
    private String itemId;

    @Column(name = "acquired_at", nullable = false)
    private Instant acquiredAt;

    public AppearanceItemEntity(Long userId, String itemId, Instant acquiredAt) {
        this.userId = userId;
        this.itemId = itemId;
        this.acquiredAt = acquiredAt;
    }
}
