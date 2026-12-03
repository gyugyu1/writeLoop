package com.writeloop.persistence;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Entity
@Table(name = "user_villages")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class UserVillageEntity {

    @Id
    @Column(name = "user_id")
    private Long userId;

    @Column(name = "village_seed", nullable = false, columnDefinition = "INT UNSIGNED")
    private long villageSeed;

    @Column(name = "layout_version", nullable = false)
    private int layoutVersion;

    @Column(name = "created_at", nullable = false, insertable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false, insertable = false, updatable = false)
    private Instant updatedAt;
}
