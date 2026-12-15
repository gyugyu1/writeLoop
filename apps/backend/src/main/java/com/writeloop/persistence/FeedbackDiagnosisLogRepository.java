package com.writeloop.persistence;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface FeedbackDiagnosisLogRepository extends JpaRepository<FeedbackDiagnosisLogEntity, Long> {

    @Modifying
    @Query("delete from FeedbackDiagnosisLogEntity e where e.userId = :userId")
    int purgeByUserId(@Param("userId") Long userId);

    interface RetryTotals {
        long getContractRetries();
        long getProviderRetries();
    }

    @Query("""
            select count(case when e.retryAttempted = true then 1 end) as contractRetries,
                   count(case when e.providerRetryAttempted = true then 1 end) as providerRetries
            from FeedbackDiagnosisLogEntity e where e.createdAt >= :start and e.createdAt < :end
              and (e.userId is null or e.userId not in (:excludedUserIds))
            """)
    RetryTotals summarizeRetries(@Param("start") Instant start, @Param("end") Instant end,
                                 @Param("excludedUserIds") List<Long> excludedUserIds);

    Optional<FeedbackDiagnosisLogEntity> findFirstByAnswerAttemptIdOrderByIdDesc(Long answerAttemptId);
}
