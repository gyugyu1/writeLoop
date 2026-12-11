package com.writeloop.service;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import java.time.*;
import java.time.temporal.TemporalAdjusters;

@Component
@RequiredArgsConstructor
class LearningProjection {
    static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    static final long HALF_LIFE_SECONDS = Duration.ofDays(28).toSeconds();
    private final JdbcTemplate jdbc;

    static LocalDate week(Instant at) {
        return at.atZone(SEOUL).toLocalDate().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
    }

    // The writer stores whole seconds. Include the observation stamped with the live read's second.
    static Instant liveEndExclusive(Instant now) {
        return Instant.ofEpochSecond(now.getEpochSecond() + 1);
    }

    // All events from a user are serialized by the writer. Use original observation times,
    // even when replay runs weeks later. Inputs are MySQL TIMESTAMPs in the Seoul session.
    void apply(long observationId, long user, LearningSource source, int version, Instant at) {
        var week = week(at);
        jdbc.update("""
                insert into learner_error_profiles
                    (user_id,source,dimension_level,dimension_code,taxonomy_version,score_at,decayed_error_score,decayed_exposure_score)
                select o.user_id,o.source,t.dimension_level,t.dimension_code,o.taxonomy_version,o.observed_at,if(o.attempt_no=1,t.error_count,0),if(o.attempt_no=1,t.exposure_count,0)
                from learning_observations o join learning_observation_tags t on t.observation_id=o.id where o.id=?
                on duplicate key update
                  decayed_error_score = decayed_error_score * pow(2,-greatest(0,timestampdiff(second,score_at,o.observed_at))/cast(? as double))
                    + if(o.attempt_no=1,t.error_count,0) * pow(2,-greatest(0,timestampdiff(second,o.observed_at,score_at))/cast(? as double)),
                  decayed_exposure_score = decayed_exposure_score * pow(2,-greatest(0,timestampdiff(second,score_at,o.observed_at))/cast(? as double))
                    + if(o.attempt_no=1,t.exposure_count,0) * pow(2,-greatest(0,timestampdiff(second,o.observed_at,score_at))/cast(? as double)),
                  score_at=greatest(score_at,o.observed_at)
                """, observationId, HALF_LIFE_SECONDS, HALF_LIFE_SECONDS, HALF_LIFE_SECONDS, HALF_LIFE_SECONDS);

        // A dimension's first observation this week inherits its latest earlier closing balance.
        // Closed inactive weeks carry zero counts and cannot qualify for improvement.
        jdbc.update("""
                insert into learner_error_weekly_snapshots
                    (user_id,source,dimension_level,dimension_code,taxonomy_version,week_start_date,
                     actual_errors,actual_exposures,decayed_error_score,decayed_exposure_score,rewrite_evaluated,rewrite_resolved)
                select ?,?,t.dimension_level,t.dimension_code,?,?,0,0,
                     coalesce(p.decayed_error_score * pow(2,-datediff(?,p.week_start_date)/28e0),0),
                     coalesce(p.decayed_exposure_score * pow(2,-datediff(?,p.week_start_date)/28e0),0),0,0
                from learning_observation_tags t
                left join learner_error_weekly_snapshots p on p.user_id=? and p.source=? and p.taxonomy_version=?
                    and p.dimension_level=t.dimension_level and p.dimension_code=t.dimension_code
                    and p.week_start_date=(select max(s.week_start_date) from learner_error_weekly_snapshots s
                        where s.user_id=p.user_id and s.source=p.source and s.taxonomy_version=p.taxonomy_version
                        and s.dimension_level=p.dimension_level and s.dimension_code=p.dimension_code and s.week_start_date<?)
                where t.observation_id=?
                on duplicate key update actual_errors=learner_error_weekly_snapshots.actual_errors
                """, user, source.name(), version, week, week, week, user, source.name(), version, week, observationId);
        jdbc.update("""
                update learner_error_weekly_snapshots s
                join learning_observations o on o.user_id=s.user_id and o.source=s.source and o.taxonomy_version=s.taxonomy_version
                join learning_observation_tags t on t.observation_id=o.id and t.dimension_level=s.dimension_level
                    and t.dimension_code=s.dimension_code
                set s.actual_errors=s.actual_errors+if(s.week_start_date=? and o.attempt_no=1,t.error_count,0),
                    s.actual_exposures=s.actual_exposures+if(s.week_start_date=? and o.attempt_no=1,t.exposure_count,0),
                    s.rewrite_evaluated=s.rewrite_evaluated+if(s.week_start_date=?,t.rewrite_evaluated,0),
                    s.rewrite_resolved=s.rewrite_resolved+if(s.week_start_date=?,t.rewrite_resolved,0),
                    s.rewrite_assisted=s.rewrite_assisted+if(s.week_start_date=?,t.rewrite_assisted,0),
                    s.decayed_error_score=s.decayed_error_score+if(o.attempt_no=1,t.error_count,0)*pow(2,-timestampdiff(second,o.observed_at,s.week_start_date+interval 7 day)/cast(? as double)),
                    s.decayed_exposure_score=s.decayed_exposure_score+if(o.attempt_no=1,t.exposure_count,0)*pow(2,-timestampdiff(second,o.observed_at,s.week_start_date+interval 7 day)/cast(? as double))
                where o.id=? and s.week_start_date>=?
                """, week, week, week, week, week, HALF_LIFE_SECONDS, HALF_LIFE_SECONDS, observationId, week);
    }

    // Fill missing closed weeks with a decayed balance and zero activity, including
    // gaps after downtime. Never create history before the dimension was assessed.
    void closeWeeks(long user, LearningSource source, LocalDate through) {
        LocalDate firstGap = jdbc.queryForObject("""
                select date_add(min(p.week_start_date), interval 7 day)
                from learner_error_weekly_snapshots p left join learner_error_weekly_snapshots n
                  on n.user_id=p.user_id and n.source=p.source and n.taxonomy_version=p.taxonomy_version
                  and n.dimension_level=p.dimension_level and n.dimension_code=p.dimension_code
                  and n.week_start_date=p.week_start_date+interval 7 day
                where p.user_id=? and p.source=? and p.week_start_date<? and n.user_id is null
                """, LocalDate.class, user, source.name(), through);
        for (var week = firstGap; week != null && !week.isAfter(through); week = week.plusWeeks(1)) {
            jdbc.update("""
                    insert into learner_error_weekly_snapshots
                       (user_id,source,dimension_level,dimension_code,taxonomy_version,week_start_date,
                        actual_errors,actual_exposures,decayed_error_score,decayed_exposure_score,rewrite_evaluated,rewrite_resolved)
                    select p.user_id,p.source,p.dimension_level,p.dimension_code,p.taxonomy_version,?,
                       0,0,p.decayed_error_score*pow(2,-0.25),p.decayed_exposure_score*pow(2,-0.25),0,0
                    from learner_error_weekly_snapshots p where p.user_id=? and p.source=? and p.week_start_date=?
                    on duplicate key update actual_errors=learner_error_weekly_snapshots.actual_errors
                    """, week, user, source.name(), week.minusWeeks(1));
        }
    }

    void rebuildDiary(long user) {
        jdbc.update("delete from learner_error_profiles where user_id=? and source='DIARY'", user);
        jdbc.update("delete from learner_error_weekly_snapshots where user_id=? and source='DIARY'", user);
        record Event(long id, int version, Instant at) {}
        var events = jdbc.query("""
                select id,taxonomy_version,unix_timestamp(observed_at) from learning_observations
                where user_id=? and source='DIARY' order by observed_at,id
                """, (rs, n) -> new Event(rs.getLong(1), rs.getInt(2), Instant.ofEpochSecond(rs.getLong(3))), user);
        for (var event : events) apply(event.id(), user, LearningSource.DIARY, event.version(), event.at());
        closeWeeks(user, LearningSource.DIARY, week(Instant.now()).minusWeeks(1));
    }
}
