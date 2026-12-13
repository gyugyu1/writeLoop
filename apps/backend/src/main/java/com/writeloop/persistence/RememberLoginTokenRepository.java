package com.writeloop.persistence;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Optional;

public interface RememberLoginTokenRepository extends JpaRepository<RememberLoginTokenEntity, Long> {

    Optional<RememberLoginTokenEntity> findFirstByTokenHashAndRevokedAtIsNull(String tokenHash);

    @Transactional
    @Modifying
    @Query("""
            update RememberLoginTokenEntity t
            set t.tokenHash = :nextHash, t.expiresAt = :expiresAt, t.lastUsedAt = :now, t.updatedAt = :now
            where t.tokenHash = :oldHash and t.revokedAt is null and t.expiresAt > :now
            """)
    int rotateIfActive(
            @Param("oldHash") String oldHash,
            @Param("nextHash") String nextHash,
            @Param("expiresAt") Instant expiresAt,
            @Param("now") Instant now
    );

    @Transactional
    @Modifying
    @Query("update RememberLoginTokenEntity t set t.revokedAt = :now, t.updatedAt = :now where t.id = :id and t.revokedAt is null")
    void revokeById(@Param("id") Long id, @Param("now") Instant now);

    @Transactional
    @Modifying
    @Query("update RememberLoginTokenEntity t set t.revokedAt = :now, t.updatedAt = :now where t.userId = :userId and t.revokedAt is null")
    void revokeAllForUser(@Param("userId") Long userId, @Param("now") Instant now);

    void deleteAllByUserId(Long userId);
}
