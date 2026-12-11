package com.writeloop.service;

import com.writeloop.dto.CommonMistakeDto;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.time.*;
import java.util.*;

@Service
@RequiredArgsConstructor
class LearningGrowthReader {
    private final JdbcTemplate jdbc;
    private final LearningObservationWriter writer;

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
