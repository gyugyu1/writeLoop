package com.writeloop.service;

import com.writeloop.dto.CommonMistakeDto;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.time.*;
import java.util.*;

@Slf4j
@Service
@RequiredArgsConstructor
class LearningGrowthReader {
    private final JdbcTemplate jdbc;
    private final NamedParameterJdbcTemplate feedbackJdbc;
    private final LearningObservationWriter writer;

    private static final List<String> LANGUAGE_CODES = Arrays.stream(LearningTag.values())
            .filter(tag -> tag.group != LearningTag.Group.CONTENT_DEVELOPMENT).map(Enum::name).toList();

    // Both sources are explicit so the existing timeline and snapshot keys cover the date ranges.
    private static final String FEEDBACK_PROFILE_SQL = """
            with drafts as (
                select id,source from learning_observations
                where user_id=:user and source in ('QUESTION','DIARY') and taxonomy_version=:version
                  and observed_at>=:since and observed_at<:end and attempt_no=1
            ), sample as (
                select count(*) n from drafts having count(*)>=5
            ), errors as (
                select d.source,t.dimension_code from sample cross join drafts d
                join learning_observation_tags t on t.observation_id=d.id and t.dimension_level='TAG'
                where t.error_count=1 and t.dimension_code in (:language)
                group by d.source,t.dimension_code having count(*)>=2
            ), signals as (
                select e.dimension_code,1 chronic,
                       max(p.decayed_error_score/nullif(p.decayed_exposure_score,0)) score
                from errors e join learner_error_profiles p on p.user_id=:user and p.source=e.source
                  and p.dimension_level='TAG' and p.dimension_code=e.dimension_code and p.taxonomy_version=:version
                where p.decayed_exposure_score*pow(2,-(:now - unix_timestamp(p.score_at))/2419200e0)>=3
                group by e.dimension_code
                union all
                select c.dimension_code,0 chronic,max(round(p.error_rate-c.error_rate,12)) score
                from sample cross join learner_error_weekly_snapshots c join learner_error_weekly_snapshots p
                  on p.user_id=c.user_id and p.source=c.source and p.dimension_level=c.dimension_level
                  and p.dimension_code=c.dimension_code and p.taxonomy_version=c.taxonomy_version
                  and p.week_start_date=:priorWeek
                where c.user_id=:user and c.source in ('QUESTION','DIARY') and c.dimension_level='TAG'
                  and c.dimension_code in (:language) and c.taxonomy_version=:version and c.week_start_date=:closedWeek
                  and c.actual_exposures>=3 and p.actual_exposures>=3 and p.actual_errors>=1
                  and c.decayed_exposure_score>=3 and p.decayed_exposure_score>=3
                group by c.dimension_code having score>=0.10
            )
            select dimension_code,chronic,n from signals cross join sample order by chronic desc,score desc,dimension_code
            """;

    Optional<LearnerFeedbackProfile> readFeedbackProfile(long userId, Instant now) {
        var closedWeek = LearningProjection.week(now).minusWeeks(1);
        var params = Map.of("user", userId, "version", LearningEvidence.VERSION, "language", LANGUAGE_CODES,
                "since", now.minusSeconds(LearningProjection.HALF_LIFE_SECONDS).atZone(LearningProjection.SEOUL).toLocalDateTime(),
                "end", LearningProjection.liveEndExclusive(now).atZone(LearningProjection.SEOUL).toLocalDateTime(),
                "now", now.getEpochSecond(), "closedWeek", closedWeek, "priorWeek", closedWeek.minusWeeks(1));
        try {
            return feedbackJdbc.query(FEEDBACK_PROFILE_SQL, params, rs -> {
                List<LearningTag> chronic = new ArrayList<>();
                List<LearningTag> improved = new ArrayList<>();
                long drafts = 0;
                while (rs.next()) {
                    drafts = rs.getLong("n");
                    var tag = LearningTag.valueOf(rs.getString("dimension_code"));
                    if (rs.getBoolean("chronic")) {
                        if (chronic.size() < 3) chronic.add(tag);
                    } else if (improved.size() < 2) {
                        improved.add(tag);
                    }
                }
                if (drafts == 0) return Optional.empty();
                return Optional.of(new LearnerFeedbackProfile(chronic, improved, drafts < 15 ? "DEVELOPING" : "STEADY"));
            });
        } catch (RuntimeException ex) {
            log.warn("Could not read learner feedback profile for user {}", userId, ex);
            return Optional.empty();
        }
    }

    record Weakness(LearningTag tag, long count, String suggestion, double rate) {
        CommonMistakeDto dto() {
            return new CommonMistakeDto(tag.name(), tag.label, count, suggestion);
        }
    }

    List<CommonMistakeDto> growth(long user) {
        if (!writer.replayPending(user)) return List.of();
        return weaknesses(user, Instant.now(), null).stream().map(Weakness::dto).toList();
    }

    // A closed week's balance is at the following Monday. For today's view, rebase
    // both scores from the profile's reference time; the ratio itself is invariant.
    List<Weakness> weaknesses(long user, Instant until, LocalDate closedWeek) {
        long end = until.getEpochSecond();
        String balances = closedWeek == null ? """
                select source,dimension_code,decayed_error_score/nullif(decayed_exposure_score,0) rate
                from learner_error_profiles where user_id=? and dimension_level='TAG' and taxonomy_version=?
                and decayed_exposure_score*pow(2,-(?-unix_timestamp(score_at))/2419200e0)>=3
                """ : """
                select source,dimension_code,error_rate rate from (
                    select s.*,row_number() over(partition by source,dimension_code order by week_start_date desc) rn
                    from learner_error_weekly_snapshots s where user_id=? and dimension_level='TAG' and taxonomy_version=?
                    and week_start_date<=?
                ) ranked where rn=1 and decayed_exposure_score*pow(2,-datediff(?,week_start_date)/28e0)>=3
                """;
        var args = new ArrayList<Object>(List.of(user, LearningEvidence.VERSION));
        if (closedWeek == null) args.add(end);
        else { args.add(closedWeek); args.add(closedWeek); }
        Instant endExclusive = closedWeek == null ? LearningProjection.liveEndExclusive(until) : until;
        var deadline = endExclusive.atZone(LearningProjection.SEOUL).toLocalDateTime();
        var since = until.minusSeconds(LearningProjection.HALF_LIFE_SECONDS).atZone(LearningProjection.SEOUL).toLocalDateTime();
        args.addAll(List.of(user, LearningEvidence.VERSION, since, deadline,
                user, LearningEvidence.VERSION, deadline));
        var rows = jdbc.query("with balances as (" + balances + """
                ), drafts as (
                    select o.id,o.source,count(*) over() draft_count
                    from learning_observations o where o.user_id=? and o.taxonomy_version=? and o.attempt_no=1
                      and o.observed_at>=? and o.observed_at<?
                ), qualified as (
                    select b.dimension_code,b.source,b.rate,sum(t.error_count) actual_errors
                    from drafts d join learning_observation_tags t on t.observation_id=d.id
                    join balances b on b.source=d.source and b.dimension_code=t.dimension_code
                    where d.draft_count>=5 and t.dimension_level='TAG'
                    group by b.dimension_code,b.source,b.rate having sum(t.error_count)>=2
                )
                select q.dimension_code,q.actual_errors,coalesce((
                    select t.suggestion from learning_observations o join learning_observation_tags t on o.id=t.observation_id
                    where o.user_id=? and o.taxonomy_version=? and o.observed_at<? and o.source=q.source
                      and t.dimension_level='TAG' and t.dimension_code=q.dimension_code and t.error_count=1 and t.suggestion<>''
                    order by o.observed_at desc,o.source_attempt_id desc limit 1
                ),''),q.rate
                from qualified q order by q.rate desc,q.dimension_code,q.source
                """, (rs,n) -> new Weakness(LearningTag.valueOf(rs.getString(1)), rs.getLong(2), rs.getString(3), rs.getDouble(4)), args.toArray());
        var distinct = new LinkedHashMap<LearningTag, Weakness>();
        for (var row : rows) distinct.putIfAbsent(row.tag(), row);
        return distinct.values().stream().limit(5).toList();
    }

}
