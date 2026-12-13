package com.writeloop.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.List;

@Service
@RequiredArgsConstructor
@Slf4j
class LearningObservationWriter {
    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final LearningProjection projection;
    private final PlatformTransactionManager transactions;

    void committed(long user, LearningSource source, long attempt) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override public void afterCommit() { projectQuietly(user, source, attempt); }
            });
        } else {
            projectQuietly(user, source, attempt);
        }
    }

    // Durable retry after a process restart or a failed post-commit transaction.
    // Limit recovery work per read and only inspect this owner's assessed attempts.
    boolean replayPending(long user) {
        boolean complete = true;
        for (var source : LearningSource.values()) {
            var pending = jdbc.queryForList("""
                    select a.id from %s
                     left join learning_observations o on o.source=? and o.user_id=%s and o.source_attempt_id=a.id
                     where %s=? and a.learning_evidence_json is not null and o.id is null
                     order by a.id limit 51
                    """.formatted(source.tables, source.owner, source.owner), Long.class, source.name(), user);
            if (pending.size() > 50) complete = false;
            for (var attempt : pending.stream().limit(50).toList()) {
                if (!projectQuietly(user, source, attempt)) complete = false;
            }
        }
        return complete;
    }

    boolean projectQuietly(long user, LearningSource source, long attempt) {
        try {
            var tx = new TransactionTemplate(transactions);
            tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
            tx.executeWithoutResult(status -> project(user, source, attempt));
            return true;
        } catch (RuntimeException failure) {
            log.warn("Growth observation pending for {} attempt {}", source, attempt, failure);
            return false;
        }
    }

    private record Submission(String writingId, int number, String text, Instant at, LearningEvidence evidence) {}

    private List<Submission> submissions(long user, LearningSource source, String condition, Object... args) {
        var params = new java.util.ArrayList<Object>();
        params.add(user);
        params.addAll(List.of(args));
        return jdbc.query("""
                select %s,%s,%s,unix_timestamp(a.created_at),a.learning_evidence_json from %s
                where %s=? and a.learning_evidence_json is not null and %s
                """.formatted(source.writingId, source.attemptNo, source.textColumn, source.tables, source.owner, condition),
                (rs,n) -> {
                    try {
                        return new Submission(rs.getString(1), rs.getInt(2), rs.getString(3),
                                Instant.ofEpochSecond(rs.getLong(4)), mapper.readValue(rs.getString(5), LearningEvidence.class));
                    } catch (JsonProcessingException error) {
                        throw new IllegalStateException("Invalid stored learning evidence", error);
                    }
                }, params.toArray());
    }

    boolean lockOwner(long user) {
        return !jdbc.queryForList("select id from users where id=? for update", Long.class, user).isEmpty();
    }

    private void project(long user, LearningSource source, long attempt) {
        if (!lockOwner(user)) return;
        String observationKey = "select id from learning_observations where user_id=? and source=? and source_attempt_id=?";
        if (!jdbc.queryForList(observationKey, Long.class, user, source.name(), attempt).isEmpty()) return;
        var rows = submissions(user, source, "a.id=?", attempt);
        if (rows.isEmpty()) return;
        var row = rows.getFirst();
        var evidence = row.evidence();
        LearningEvidence previous = null;
        if (row.number() > 1) {
            var prior = submissions(user, source, source.writingId + "=? and " + source.attemptNo + "=?", row.writingId(), row.number()-1);
            if (!prior.isEmpty() && prior.getFirst().evidence().version() == evidence.version()
                    && LearningObservation.comparable(prior.getFirst().text(), row.text())) previous = prior.getFirst().evidence();
        }

        jdbc.update("""
                insert into learning_observations
                    (user_id,source,source_attempt_id,writing_id,attempt_no,taxonomy_version,observed_at,reveal_tracked)
                values (?,?,?,?,?,?,from_unixtime(?),?)
                """, user, source.name(), attempt, row.writingId(), row.number(), evidence.version(), row.at().getEpochSecond(),
                source == LearningSource.QUESTION || Boolean.TRUE.equals(evidence.revealTracked()));
        long id = jdbc.queryForObject(observationKey, Long.class, user, source.name(), attempt);
        var dimensions = LearningObservation.dimensions(evidence, row.number()==1, previous);
        if (dimensions.isEmpty()) return;
        jdbc.batchUpdate("""
                insert into learning_observation_tags
                    (observation_id,dimension_level,dimension_code,error_count,exposure_count,rewrite_evaluated,rewrite_resolved,rewrite_assisted,suggestion)
                values (?,?,?,?,?,?,?,?,?)
                """, dimensions, dimensions.size(), (ps, d) -> {
            ps.setLong(1,id);
            ps.setString(2,d.level());
            ps.setString(3,d.code());
            ps.setInt(4,d.error());
            ps.setInt(5,d.exposure());
            ps.setInt(6,d.evaluated());
            ps.setInt(7,d.resolved());
            ps.setInt(8,d.assisted());
            ps.setString(9,d.suggestion());
        });
        projection.apply(id, user, source, evidence.version(), row.at());
        var lastClosed = LearningProjection.week(Instant.now()).minusWeeks(1);
        if (LearningProjection.week(row.at()).isBefore(lastClosed)) projection.closeWeeks(user, source, lastClosed);
    }

    // Called with the account lock, in the same transaction that removes the diary entry.
    void removeDiary(long user, String entry) {
        if (jdbc.update("delete from learning_observations where user_id=? and source='DIARY' and writing_id=?", user, entry) > 0)
            projection.rebuildDiary(user);
    }
}
