package com.writeloop.persistence;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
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
    int rotateIfActive(String oldHash, String nextHash, Instant expiresAt, Instant now);

    @Transactional
    @Modifying
    @Query("update RememberLoginTokenEntity t set t.revokedAt = :now, t.updatedAt = :now where t.id = :id and t.revokedAt is null")
    void revokeById(Long id, Instant now);

    @Transactional
    @Modifying
    @Query("update RememberLoginTokenEntity t set t.revokedAt = :now, t.updatedAt = :now where t.userId = :userId and t.revokedAt is null")
    void revokeAllForUser(Long userId, Instant now);

    void deleteAllByUserId(Long userId);
}
