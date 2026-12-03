package com.writeloop.persistence;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface UserVillageRepository extends JpaRepository<UserVillageEntity, Long> {

    @Modifying
    @Query(value = """
            INSERT IGNORE INTO user_villages (user_id, village_seed, layout_version)
            VALUES (:userId, :seed, :layoutVersion)
            """, nativeQuery = true)
    void insertIfAbsent(long userId, long seed, int layoutVersion);
}
