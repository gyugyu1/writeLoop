package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.NowInEnglishCoachFeedbackResponseDto;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.support.TransactionTemplate;
import java.time.*;
import java.util.*;

import static org.assertj.core.api.Assertions.*;

class LearningGrowthIntegrationTest extends IntegrationTestSupport {
    @Autowired LearningObservationWriter writer;
    @Autowired NowInEnglishEntryService entries;
    @Autowired NowInEnglishEvidenceStore nowEvidence;
    @Autowired LearningGrowthReader reader;
    @Autowired LearningReportService reports;
    @Autowired LearningReportMetrics metrics;
    @Autowired DiaryService diaries;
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
        assertThat(reader.growth(user)).isEmpty();
        diaries.deleteEntry(user, first.entry());
        assertThat(profile(user,"decayed_error_score")).isZero();
        assertThat(profile(user,"decayed_exposure_score")).isOne();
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
        var live = reports.live(user);
        assertThat(live.summary().analysisUnlocked()).isTrue();
        assertThat(live.summary().recent28dDraftCount()).isEqualTo(5);
        assertThat(live.weaknesses()).singleElement().satisfies(w -> {
            assertThat(w.tag()).isEqualTo("ARTICLE");
            assertThat(w.errorRate()).isCloseTo(0.5,within(1e-8));
        });
        assertThat(live.rewriteStats().evaluatedCount()).isOne();
        assertThat(live.rewriteStats().resolvedCount()).isOne();
        assertThat(live.rewriteStats().resolutionRate()).isEqualTo(1.0);
        for (int i = 0; i < 5; i++) question(user, today, i < 3);
        assertThat(metrics.activities(user, week).activities()).filteredOn(activity -> activity.type().equals("QUESTION"))
                .singleElement().satisfies(activity -> assertThat(activity.count()).isEqualTo(5));
        assertThat(reader.growth(user)).singleElement().satisfies(d -> {
            assertThat(d.issue()).isEqualTo("ARTICLE");
            assertThat(d.count()).isEqualTo(3);
            assertThat(d.latestSuggestion()).isEqualTo("an apple");
        });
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
        assertThat(writer.replayPending(user)).isFalse();
        assertThat(scalar("select count(*) from learning_observations where user_id=?",user)).isEqualTo(5);
        jdbc.update("update diary_attempts set learning_evidence_json=? where id=?",original,item.id());
        assertThat(writer.replayPending(user)).isTrue();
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

    @Test
    void feedbackUsesOnlyProjectedRecentDraftsAndNeverReplaysPendingEvidence() throws Exception {
        long user = newUser();
        var day = LocalDate.of(2026, 12, 7);
        var now = day.atStartOfDay(LearningProjection.SEOUL).toInstant();
        var old = draft(user, day.minusDays(29), true);
        writer.projectQuietly(user, LearningSource.DIARY, old.id());
        for (int i = 0; i < 4; i++) {
            var first = draft(user, day, i < 2);
            writer.projectQuietly(user, LearningSource.DIARY, first.id());
            writer.projectQuietly(user, LearningSource.DIARY, attempt(first.entry(), 2, day, "I walk.", false));
        }
        var pending = draft(user, day, false);
        assertThat(reader.readFeedbackProfile(user, now)).isEmpty();
        writer.projectQuietly(user, LearningSource.DIARY, pending.id());
        var developing = new LearnerFeedbackProfile(List.of(LearningTag.ARTICLE), List.of(), "DEVELOPING");
        assertThat(reader.readFeedbackProfile(user, now)).contains(developing);
        for (int i = 5; i < 15; i++) {
            if (i == 14) assertThat(reader.readFeedbackProfile(user, now)).contains(developing);
            writer.projectQuietly(user, LearningSource.DIARY, draft(user, day, false).id());
        }
        assertThat(reader.readFeedbackProfile(user, now)).contains(
                new LearnerFeedbackProfile(List.of(LearningTag.ARTICLE), List.of(), "STEADY"));
    }

    @Test
    void feedbackRanksOnlyLanguageImprovementsFromTheLastTwoCompletedWeeks() throws Exception {
        long user = newUser();
        var monday = LocalDate.of(2026, 12, 7);
        var now = monday.atStartOfDay(LearningProjection.SEOUL).toInstant();
        for (int i = 0; i < 5; i++) writer.projectQuietly(user, LearningSource.DIARY, draft(user, monday, false).id());
        assertThat(reader.readFeedbackProfile(user, now)).isEmpty();
        for (var tag : List.of("TASK_REQUIREMENT", "VERB_FORM", "WORD_ORDER", "CLAUSE_LINK", "COLLOCATION")) {
            double decrease = switch (tag) {
                case "TASK_REQUIREMENT" -> .50;
                case "VERB_FORM" -> .20;
                case "COLLOCATION" -> .099;
                default -> .10;
            };
            for (int weeksAgo = 1; weeksAgo <= 2; weeksAgo++) {
                jdbc.update("""
                        insert into learner_error_weekly_snapshots (user_id,source,dimension_level,dimension_code,
                          taxonomy_version,week_start_date,actual_errors,actual_exposures,decayed_error_score,
                          decayed_exposure_score,rewrite_evaluated,rewrite_resolved)
                        values (?,'QUESTION','TAG',?,1,?,2,10,?,10,0,0)
                        """, user, tag, monday.minusWeeks(weeksAgo), weeksAgo == 2 ? 5 : 5 - 10 * decrease);
            }
        }
        assertThat(reader.readFeedbackProfile(user, now)).contains(new LearnerFeedbackProfile(List.of(),
                List.of(LearningTag.VERB_FORM, LearningTag.CLAUSE_LINK), "DEVELOPING"));
        assertThat(reader.readFeedbackProfile(user, now.plus(Duration.ofDays(7)))).isEmpty();
    }

    @Test
    void chronicTagsNeedTwoErrorsAndThreeDecayedExposuresBeforeRanking() throws Exception {
        long user = newUser();
        var day = LocalDate.of(2026, 12, 7);
        var now = day.atStartOfDay(LearningProjection.SEOUL).toInstant();
        for (int i = 0; i < 5; i++) {
            var draft = draft(user, day, false);
            var eligible = EnumSet.of(LearningTag.ARTICLE, LearningTag.VERB_TENSE, LearningTag.NOUN_NUMBER,
                    LearningTag.CLAUSE_LINK, LearningTag.WORD_ORDER, LearningTag.TASK_REQUIREMENT);
            var errors = new EnumMap<LearningTag, String>(LearningTag.class);
            for (var tag : eligible) {
                int count = switch (tag) {
                    case ARTICLE, TASK_REQUIREMENT -> 5;
                    case VERB_TENSE -> 4;
                    case NOUN_NUMBER, CLAUSE_LINK -> 2;
                    default -> 1;
                };
                if (i < count) errors.put(tag, "교정");
            }
            // A perfect error rate across only two exposures still cannot qualify.
            if (i < 2) {
                eligible.add(LearningTag.WORD_CHOICE);
                errors.put(LearningTag.WORD_CHOICE, "교정");
            }
            jdbc.update("update diary_attempts set learning_evidence_json=? where id=?",
                    mapper.writeValueAsString(new LearningEvidence(1, eligible, errors)), draft.id());
            writer.projectQuietly(user, LearningSource.DIARY, draft.id());
        }
        assertThat(reader.readFeedbackProfile(user, now)).contains(new LearnerFeedbackProfile(
                List.of(LearningTag.ARTICLE, LearningTag.VERB_TENSE, LearningTag.CLAUSE_LINK), List.of(), "DEVELOPING"));
        assertThat(reader.readFeedbackProfile(user, now.plus(Duration.ofDays(26)))).isEmpty();
    }

    @Test
    void nowCountsOncePerSeoulDateForAllThreeGatesButEveryErrorContributes() throws Exception {
        long user = newUser();
        var day = LocalDate.now(LearningProjection.SEOUL).minusDays(2);
        var midnight = day.plusDays(1).atStartOfDay();
        var end = midnight.plusMinutes(1).atZone(LearningProjection.SEOUL).toInstant();
        var since = end.minus(Duration.ofDays(28));
        var original = "I walk to park.";
        var evidence = LearningEvidence.nowInEnglish(original, "I walk to the park.", true, List.of("ARTICLE"));
        question(user, day, false);
        question(user, day, false);
        draft(user, day, false);
        for (int i = 0; i < 5; i++) {
            String entryId = "a".repeat(79) + i;
            nowDraft(user, entryId, original, midnight.minusSeconds(1), null);
            nowEvidence.record(user, entryId, coachFeedback(original), evidence);
        }
        assertThat(writer.replayPending(user)).isTrue();
        assertThat(metrics.drafts(user, since, end)).isEqualTo(4);
        assertThat(reader.weaknesses(user, end, null)).isEmpty();
        assertThat(reader.readFeedbackProfile(user, end)).isEmpty();

        // A committed draft awaiting replay just across KST midnight unlocks all three reads.
        String next = "next-day";
        nowDraft(user, next, original, midnight, mapper.writeValueAsString(evidence));
        assertThat(writer.replayPending(user)).isTrue();
        assertThat(writer.replayPending(user)).isTrue();
        assertThat(metrics.drafts(user, since, end)).isEqualTo(5);
        assertThat(reader.weaknesses(user, end, null)).singleElement().satisfies(item -> {
            assertThat(item.tag()).isEqualTo(LearningTag.ARTICLE);
            assertThat(item.count()).isEqualTo(6);
        });
        assertThat(reader.readFeedbackProfile(user, end)).contains(
                new LearnerFeedbackProfile(List.of(LearningTag.ARTICLE), List.of(), "DEVELOPING"));
        assertThat(metrics.rewrites(user, since, end).evaluatedCount()).isZero();
    }

    @Test
    void nowRecordsOnlyTheOwnedOriginalOnceAndKeepsEvidenceAcrossPolish() {
        long user = newUser();
        var text = "I walk to park.";
        var date = LocalDate.now(LearningProjection.SEOUL);
        nowDraft(user, "first", text, date.atStartOfDay(), null);
        var correction = LearningEvidence.nowInEnglish(text, "I walk to the park.", true, List.of("ARTICLE"));
        var clean = LearningEvidence.nowInEnglish(text, "", true, List.of());
        nowEvidence.record(newUser(), "first", coachFeedback(text), correction);
        nowEvidence.record(user, "first", coachFeedback("A different draft entirely."), clean);
        assertThat(scalar("select count(*) from learning_observations where user_id=?", user)).isZero();
        nowEvidence.record(user, "first", coachFeedback(text), correction);
        nowEvidence.record(user, "first", coachFeedback(text), clean);
        for (String id : List.of("first", "polished")) {
            entries.createEntry(user, new com.writeloop.dto.NowInEnglishEntryRequestDto(id,
                    "I walk to the park.", "first", text, date.toString(), Instant.now()));
            nowEvidence.record(user, id, coachFeedback("I walk to the park."), clean);
        }
        assertThat(scalar("select count(*) from learning_observations where user_id=?", user)).isOne();
        assertThat(jdbc.queryForObject("""
                select json_unquote(json_extract(learning_evidence_json,'$.errors.ARTICLE'))
                from now_in_english_entries where user_id=? and entry_id='first'
                """, String.class, user)).isEqualTo("I walk to the park.");
        assertThat(scalar("select count(*) from now_in_english_entries where user_id=? and learning_evidence_json is null", user))
                .isOne();
    }

    private NowInEnglishCoachFeedbackResponseDto coachFeedback(String text) {
        return new NowInEnglishCoachFeedbackResponseDto(text, "산책", "", "", "", "", "", "", "", "");
    }

    private void nowDraft(long user, String id, String text, LocalDateTime created, String evidence) {
        jdbc.update("""
                insert into now_in_english_entries (entry_id,user_id,entry_text,entry_date,created_at,learning_evidence_json)
                values (?,?,?,?,?,?)
                """, id, user, text, created.toLocalDate(), created, evidence);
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
