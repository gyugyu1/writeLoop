package com.writeloop.persistence;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface AppearanceItemRepository extends JpaRepository<AppearanceItemEntity, Long> {

    /** 계정이 산 특별 외모를 산 순서로. */
    List<AppearanceItemEntity> findAllByUserIdOrderByAcquiredAtAscIdAsc(Long userId);

    void deleteAllByUserId(Long userId);
}
