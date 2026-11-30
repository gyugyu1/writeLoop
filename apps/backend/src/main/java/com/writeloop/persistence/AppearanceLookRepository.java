package com.writeloop.persistence;

import org.springframework.data.jpa.repository.JpaRepository;

public interface AppearanceLookRepository extends JpaRepository<AppearanceLookEntity, Long> {

    void deleteAllByUserId(Long userId);
}
