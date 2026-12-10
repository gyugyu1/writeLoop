package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.support.TransactionTemplate;
import java.time.*;
import java.util.*;

import static org.assertj.core.api.Assertions.*;

class LearningGrowthIntegrationTest extends IntegrationTestSupport {
    @Autowired LearningObservationWriter writer;
    @Autowired LearningGrowthReader reader;
    @Autowired DiaryService diaries;
    @Autowired WeeklyWritingActivity activity;
    @Autowired AccountDataPurgeService purge;
    @Autowired AccessTokenService tokens;
    @Autowired TransactionTemplate tx;
    @Autowired ObjectMapper mapper;

    @Test
    void lateDraftAddsItsOriginalWeightToBothWeeksAndReplayCountsOnlyOnce() throws Exception {
        long user = newUser();
        var monday = LearningProjection.week(Instant.now()).minusWeeks(10);
        var later = monday.plusDays(28);
        var second = draft(user, later, false);
        var first = draft(user, monday, true);
        writer.projectQuietly(user, LearningSource.DIARY, second.id());
        writer.projectQuietly(user, LearningSource.DIARY, first.id());
        writer.projectQuietly(user, LearningSource.DIARY, first.id());
        assertThat(scalar("select count(*) from learning_observations where user_id=?",user)).isEqualTo(2);
        assertThat(profile(user,"decayed_error_score")).isCloseTo(0.5,within(1e-8));
        assertThat(profile(user,"decayed_exposure_score")).isCloseTo(1.5,within(1e-8));
        assertThat(snapshot(user,later,"error_rate")).isCloseTo(1.0/3,within(1e-8));
        assertThat(snapshot(user,monday,"actual_errors")).isOne();
        assertThat(snapshot(user,monday.plusWeeks(1),"actual_exposures")).isZero();
        assertThat(snapshot(user,monday.plusWeeks(1),"error_rate")).isEqualTo(1.0);
        assertThat(snapshot(user,monday.plusWeeks(1),"decayed_exposure_score"))
                .isCloseTo(Math.pow(2,-0.5),within(1e-8));
        assertThat(snapshot(user,later,"actual_errors")).isZero();
        assertThat(snapshot(user,later,"actual_exposures")).isOne();
        assertThat(reader.letterHint(user,later)).isNull();
        assertThat(reader.growth(user)).isEmpty();
        jdbc.update("insert into weekly_growth_letters (user_id,week_start_date,content_json) values (?,?,'{}')", user,monday);
        diaries.deleteEntry(user, first.entry());
        assertThat(profile(user,"decayed_error_score")).isZero();
        assertThat(profile(user,"decayed_exposure_score")).isOne();
        assertThat(scalar("select count(*) from weekly_growth_letters where user_id=?", user)).isOne();
        writer.projectQuietly(user, LearningSource.DIARY,first.id());
        purge.purgeUserData(user);
        for (var table : List.of("learning_observations","learner_error_profiles","learner_error_weekly_snapshots"))
            assertThat(scalar("select count(*) from "+table+" where user_id=?",user)).isZero();
    }

    @Test
    void replaysStoredEvidenceForOwnedDraftsOnlyAndUsesSeparateRewriteCounters() throws Exception {
        long user = newUser();
        var today = LocalDate.now(LearningProjection.SEOUL).minusDays(1);
        var week = LearningProjection.week(today.atStartOfDay(LearningProjection.SEOUL).toInstant());
        var first = draft(user,today,true);
        long rewrite = attempt(first.entry(),2,today,"I walk to the park.",false);
        writer.projectQuietly(user,LearningSource.DIARY,rewrite);
        assertThat(jdbc.queryForObject("""
                select error_rate is null from learner_error_weekly_snapshots
                where user_id=? and dimension_code='ARTICLE'
                """,Boolean.class,user)).isTrue();
        writer.projectQuietly(newUser(),LearningSource.DIARY,first.id());
        draft(user,today,true);
        draft(user,today,false);
        draft(user,today,false);
        assertThat(reader.growth(user)).isEmpty();
        assertThat(snapshot(user,week,"rewrite_evaluated")).isOne();
        assertThat(snapshot(user,week,"rewrite_resolved")).isOne();
        assertThat(snapshot(user,week,"actual_exposures")).isEqualTo(4);
        // The fifth independent writing is only partially assessed. The four earlier
        // eligible drafts still supply X >= 3, but the fifth must not add exposure.
        var partial = draft(user,today,false);
        jdbc.update("update diary_attempts set learning_evidence_json=? where id=?",
                mapper.writeValueAsString(new LearningEvidence(1,Set.of(),Map.of())),partial.id());
        var path = "/api/history/common-mistakes?view=growth";
        var headers = new org.springframework.http.HttpHeaders();
        headers.setBearerAuth(tokens.issueAccessToken(user));
        var response = rest.exchange(path, org.springframework.http.HttpMethod.GET,
                new org.springframework.http.HttpEntity<>(headers), com.fasterxml.jackson.databind.JsonNode.class);
        assertThat(response.getStatusCode().value()).isEqualTo(200);
        var item = response.getBody().get(0);
        assertThat(item.properties()).hasSize(4);
        assertThat(item.required("issue").asText()).isEqualTo("ARTICLE");
        assertThat(item.required("displayLabel").asText()).isEqualTo(LearningTag.ARTICLE.label);
        assertThat(item.required("count").asInt()).isEqualTo(2);
        assertThat(item.required("latestSuggestion").asText()).isEqualTo("I walk to the park.");
        assertThat(snapshot(user,week,"actual_exposures")).isEqualTo(4);
        for (int i = 0; i < 5; i++) question(user, today, i < 3);
        assertThat(reader.growth(user)).singleElement().satisfies(d -> {
            assertThat(d.issue()).isEqualTo("ARTICLE");
            assertThat(d.count()).isEqualTo(3);
            assertThat(d.latestSuggestion()).isEqualTo("an apple");
        });
    }

    @Test
    void comparesOnlyConsecutiveQualifiedWeeksAndKeepsWeakHabitSeparate() throws Exception {
        long user = newUser();
        var prior = LearningProjection.week(Instant.now()).minusWeeks(8);
        var current = prior.plusWeeks(1);
        for (int i=0;i<5;i++) draft(user,prior,i<3);
        writer.replayPending(user);
        assertThat(reader.letterHint(user,prior)).startsWith("다음 주");
        for (int i=0;i<2;i++) draft(user,current,false);
        writer.replayPending(user);
        assertThat(reader.letterHint(user,current)).doesNotContain("익숙해");
        draft(user,current,false);
        writer.replayPending(user);
        assertThat(reader.letterHint(user,current)).contains("익숙해졌어요");
        assertThat(reader.letterHint(user,current.plusWeeks(5))).isNull();
    }

    @Test
    void failedProjectionLeavesCommittedAttemptAndFallsBackUntilEvidenceCanBeReplayed() throws Exception {
        long user = newUser();
        var week = LearningProjection.week(Instant.now()).minusWeeks(1);
        for (int i = 0; i < 5; i++) draft(user,week,i < 3);
        assertThat(writer.replayPending(user)).isTrue();
        var item = draft(user,week,false);
        var original = jdbc.queryForObject("select learning_evidence_json from diary_attempts where id=?",String.class,item.id());
        tx.executeWithoutResult(status -> {
            jdbc.update("update diary_attempts set learning_evidence_json='{}' where id=?",item.id());
            writer.committed(user,LearningSource.DIARY,item.id());
        });
        assertThat(scalar("select count(*) from diary_attempts where id=?",item.id())).isOne();
        assertThat(activity.recoverLearningEvidence(user)).isFalse();
        assertThat(activity.collect(user,week,false).growthHint()).isNull();
        assertThat(scalar("select count(*) from learning_observations where user_id=?",user)).isEqualTo(5);
        jdbc.update("update diary_attempts set learning_evidence_json=? where id=?",original,item.id());
        assertThat(activity.recoverLearningEvidence(user)).isTrue();
        assertThat(activity.collect(user,week,true).growthHint()).startsWith("다음 주");
    }

    @Test
    void rollbackNeverProjectsThePendingAttempt() throws Exception {
        long user = newUser();
        var item = draft(user,LocalDate.now(),true);
        tx.executeWithoutResult(status -> {
            writer.committed(user,LearningSource.DIARY,item.id());
            status.setRollbackOnly();
        });
        assertThat(scalar("select count(*) from learning_observations where user_id=?",user)).isZero();
        tx.executeWithoutResult(status -> writer.committed(user,LearningSource.DIARY,item.id()));
        assertThat(scalar("select count(*) from learning_observations where user_id=?",user)).isOne();
    }

    private record Draft(String entry,long id) {}
    private Draft draft(long user,LocalDate date,boolean error) throws Exception {
        var id = UUID.randomUUID().toString();
        jdbc.update("insert into diary_entries (id,user_id,entry_text,is_draft) values (?,?,'I walk.',false)",id,user);
        return new Draft(id,attempt(id,1,date,"I walk to park.",error));
    }

    private long attempt(String entry,int no,LocalDate date,String text,boolean error) throws Exception {
        var evidence = new LearningEvidence(1,Set.of(LearningTag.ARTICLE),
                error ? Map.of(LearningTag.ARTICLE,"I walk to the park.") : Map.of());
        jdbc.update("""
                insert into diary_attempts (entry_id,attempt_no,diary_text,score,feedback_summary,strengths_json,corrections_json,
                  model_answer,rewrite_challenge,learning_evidence_json,created_at) values (?,?,?,75,'','[]','[]','','',?,?)
                """,entry,no,text,mapper.writeValueAsString(evidence),date.atStartOfDay());
        return jdbc.queryForObject("select id from diary_attempts where entry_id=? and attempt_no=?", Long.class,entry,no);
    }

    private void question(long user, LocalDate when, boolean error) throws Exception {
        String session = UUID.randomUUID().toString();
        jdbc.update("insert into answer_sessions (id,prompt_id,user_id) select ?,id,? from prompts limit 1",session,user);
        var evidence = new LearningEvidence(1,Set.of(LearningTag.ARTICLE),
                error ? Map.of(LearningTag.ARTICLE,"an apple") : Map.of());
        jdbc.update("""
                insert into answer_attempts (session_id,attempt_no,attempt_type,answer_text,feedback_summary,created_at,learning_evidence_json)
                values (?,1,'INITIAL','I bought apple.','',?,?)
                """,session,when.atStartOfDay(),mapper.writeValueAsString(evidence));
    }

    private long newUser() {
        var email = UUID.randomUUID()+"@example.com";
        jdbc.update("insert into users (email,password_hash,display_name) values (?,'unused',?)",email,email);
        return jdbc.queryForObject("select id from users where email=?",Long.class,email);
    }

    private double profile(long user,String column) {
        return scalar("select "+column+" from learner_error_profiles where user_id=? and dimension_code='ARTICLE'",user);
    }

    private double snapshot(long user,LocalDate week,String column) {
        return scalar("select "+column+" from learner_error_weekly_snapshots where user_id=? and week_start_date=? and dimension_code='ARTICLE'",user,week);
    }

    private double scalar(String sql,Object... args) {
        return jdbc.queryForObject(sql,Double.class,args);
    }
}
