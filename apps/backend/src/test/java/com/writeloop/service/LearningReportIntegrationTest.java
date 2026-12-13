package com.writeloop.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.LearningReportDto.Weakness;
import com.writeloop.dto.LearningReportDto.WeaknessExample;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;

import static org.assertj.core.api.Assertions.*;

class LearningReportIntegrationTest extends IntegrationTestSupport {
    @Autowired AccessTokenService tokens;
    @Autowired LearningReportMetrics metrics;
    @Autowired LearningReportExamples examples;
    @Autowired LearningObservationWriter writer;
    @Autowired LearningReportService reports;
    @Autowired DiaryService diaries;
    @Autowired AccountDataPurgeService purge;
    @Autowired ObjectMapper mapper;

    private final LocalDate week = LearningProjection.week(Instant.now()).minusWeeks(1);
    private String path(LocalDate date) { return "/api/learning/reports/weekly/" + date; }

    @Test
    void requiresLoginAndRejectsUnfinishedOrInsufficientWeeks() {
        assertThat(get("/api/learning/report", null).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(get(path(week), null).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(post(path(week)+"/generate", null).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(post(path(week)+"/open", null).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);

        long user = user();
        nowEntry(user, week.plusWeeks(1).atStartOfDay());
        nowEntry(user, week.atStartOfDay().minusSeconds(1));
        assertThat(post(path(week)+"/generate", user).getBody().required("code").asText())
                .isEqualTo("WEEKLY_REPORT_INSUFFICIENT_ACTIVITY");
        assertThat(post(path(week.plusWeeks(1))+"/generate", user).getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(post(path(week.plusDays(1))+"/generate", user).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        JsonNode live = get("/api/learning-report", user).getBody();
        LocalDate today = LocalDate.now(LearningProjection.SEOUL);
        assertThat(live.at("/summary/currentDate").asText()).isEqualTo(today.toString());
        for (var trend : live.required("dailyGroupTrends")) {
            assertThat(trend.required("points")).hasSize(7);
            assertThat(trend.at("/points/0/periodStartDate").asText()).isEqualTo(today.minusDays(6).toString());
            assertThat(trend.at("/points/6/periodStartDate").asText()).isEqualTo(today.toString());
        }
        assertThat(live.required("monthlyGroupTrends")).hasSize(4);
        assertThat(live.at("/monthlyGroupTrends/0/points")).hasSize(6);
        assertThat(live.at("/monthlyGroupTrends/0/points/0/periodStartDate").asText())
                .isEqualTo(today.withDayOfMonth(1).minusMonths(5).toString());
        assertThat(live.at("/summary/currentWeekActivities/totalCount").intValue()).isOne();
        assertThat(live.at("/summary/draftsNeededForAnalysis").intValue()).isEqualTo(5);
        assertThat(live.at("/weeklyStatus/activityCount").intValue()).isZero();
        assertThat(live.required("groupTrends")).hasSize(4);
        for (var group : live.required("groupTrends")) {
            assertThat(group.required("weeks")).hasSize(4);
            assertThat(group.at("/weeks/0/errorRate").isNull()).isTrue();
        }
        assertThat(live.required("rewriteStats").required("assistedCount").longValue()).isZero();
    }

    @Test
    void publishesOnceAtTwoActivitiesAndPreservesMetricsAndFirstOpenTime() throws Exception {
        long user = user();
        nowEntry(user, week.atStartOfDay());
        String id = UUID.randomUUID().toString();
        jdbc.update("""
                insert into diary_entries (id,user_id,entry_text,is_draft,created_at)
                values (?,?,'I walk.',false,?)
                """, id, user, week.plusWeeks(1).atStartOfDay().minusSeconds(1));
        jdbc.update("""
                insert into diary_entries (id,user_id,entry_text,is_draft,created_at)
                values (?,?,'Draft',true,?)
                """, UUID.randomUUID().toString(), user, week.atStartOfDay());
        jdbc.update("""
                insert into diary_entries (id,user_id,entry_text,language,is_draft,created_at)
                values (?,?,'오늘 걸었다.','ko',false,?), (?,?,'   ','en',false,?)
                """, UUID.randomUUID().toString(), user, week.atStartOfDay(),
                UUID.randomUUID().toString(), user, week.atStartOfDay());
        var before = get("/api/learning/report", user).getBody().required("weeklyStatus");
        assertThat(before.required("eligible").asBoolean()).isTrue();
        assertThat(before.required("generated").asBoolean()).isFalse();
        var ready = new CyclicBarrier(2);
        Callable<JsonNode> publish = () -> {
            ready.await(10, TimeUnit.SECONDS);
            var response = post(path(week)+"/generate", user);
            assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
            return response.getBody();
        };
        JsonNode original;
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.submit(publish);
            var second = pool.submit(publish);
            original = first.get(30, TimeUnit.SECONDS);
            assertThat(second.get(30, TimeUnit.SECONDS)).isEqualTo(original);
        }
        assertThat(original.at("/metrics/activities/totalCount").intValue()).isEqualTo(2);
        assertThat(original.at("/metrics/activities/activities")).hasSize(3);
        assertThat(original.at("/metrics/activities/activities")).filteredOn(a -> a.required("type").textValue().equals("DIARY"))
                .singleElement().satisfies(a -> assertThat(a.required("count").intValue()).isOne());
        assertThat(original.required("metrics").required("rewriteStats").required("assistedCount").longValue()).isZero();
        assertThat(get("/api/learning/report", user).getBody().at("/weeklyStatus/unreadCount").intValue()).isOne();
        diaries.deleteEntry(user, id);
        assertThat(post(path(week)+"/generate", user).getBody()).isEqualTo(original);
        var opened = post(path(week)+"/open", user).getBody();
        assertThat(opened.required("opened").asBoolean()).isTrue();
        assertThat(opened.required("metrics")).isEqualTo(original.required("metrics"));
        String sql = "select opened_at from weekly_learning_reports where user_id=?";
        var openedAt = jdbc.queryForObject(sql, LocalDateTime.class, user);
        assertThat(openedAt).isNotNull();
        assertThat(post(path(week)+"/open", user).getBody()).isEqualTo(opened);
        assertThat(jdbc.queryForObject("select count(*) from loop_point_entries where user_id=?", Long.class, user)).isZero();
        assertThat(jdbc.queryForObject(sql, LocalDateTime.class, user)).isEqualTo(openedAt);
        assertThat(get(path(week), user).getBody()).isEqualTo(opened);
        var live = get("/api/learning/report", user).getBody();
        assertThat(live.required("weeklyReports")).hasSize(1);
        assertThat(live.at("/weeklyStatus/unreadCount").intValue()).isZero();
        long other = user();
        assertThat(get(path(week), other).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(post(path(week)+"/open", other).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        jdbc.update("""
                update weekly_learning_reports set metrics_json=json_remove(
                    json_set(metrics_json,'$.rewriteStats.assistedCount',null),'$.rewriteStats.selfResolvedCount')
                where user_id=?
                """, user);
        var legacy = get(path(week), user).getBody().required("metrics").required("rewriteStats");
        assertThat(legacy.required("assistedCount").isNull()).isTrue();
        assertThat(legacy.has("selfResolvedCount")).isFalse();
        purge.purgeUserData(user);
        assertThat(get(path(week), user).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void publishesTopThreeOfFiveWeaknessesFromFourQuestionAndFourDiaryDrafts() throws Exception {
        long user = user();
        var sunday = week.plusDays(6).atTime(12, 0);
        var nextMonday = week.plusWeeks(1).atStartOfDay();
        var errors = Map.of(LearningTag.ARTICLE, "an apple", LearningTag.NOUN_NUMBER, "two apples",
                LearningTag.PREPOSITION, "at home", LearningTag.VERB_FORM, "to walk", LearningTag.VERB_TENSE, "walked");
        for (int i = 0; i < 4; i++) {
            String session = UUID.randomUUID().toString();
            jdbc.update("insert into answer_sessions (id,prompt_id,user_id) select ?,id,? from prompts limit 1", session, user);
            var draft = new LearningEvidence(1, errors.keySet(), i < 2 ? errors : Map.of());
            questionAttempt(session, 1, sunday, draft);
            if (i == 0) questionAttempt(session, 2, sunday.plusHours(1),
                    new LearningEvidence(1, errors.keySet(), Map.of(), Set.of(), List.of(), Set.of(LearningTag.ARTICLE), false, null));
            if (i == 1) questionAttempt(session, 2, nextMonday, draft);

            String entry = UUID.randomUUID().toString();
            var written = i == 0 ? week.atStartOfDay().minusSeconds(2) : sunday;
            jdbc.update("insert into diary_entries (id,user_id,entry_text,is_draft,created_at) values (?,?,'I walk.',false,?)",
                    entry, user, written);
            var diary = new LearningEvidence(1, Set.of(LearningTag.ARTICLE), i == 0 ? Map.of(LearningTag.ARTICLE, "a walk") : Map.of());
            diaryAttempt(entry, 1, written, diary);
            if (i == 0) diaryAttempt(entry, 2, written.plusSeconds(1), new LearningEvidence(1, diary.eligible(), Map.of()));
        }
        var live = get("/api/learning/report", user).getBody();
        assertThat(live.at("/summary/recent28dDraftCount").intValue()).isEqualTo(8);
        assertThat(live.at("/summary/analysisUnlocked").booleanValue()).isTrue();
        var liveWeaknesses = live.required("weaknesses");
        assertThat(liveWeaknesses).extracting(w -> w.required("tag").textValue())
                .containsExactly("ARTICLE", "NOUN_NUMBER", "PREPOSITION", "VERB_FORM", "VERB_TENSE");
        assertThat(live.at("/rewriteStats/evaluatedCount").intValue()).isEqualTo(11);
        assertThat(live.at("/rewriteStats/resolvedCount").intValue()).isEqualTo(6);

        assertThat(live.at("/rewriteStats/assistedCount").longValue()).isOne();
        assertThat(live.required("rewriteStats").required("selfResolvedCount").intValue()).isEqualTo(4);
        assertThat(jdbc.queryForObject("""
                select sum(rewrite_assisted) from learner_error_weekly_snapshots
                where user_id=? and week_start_date=? and dimension_level='GROUP'
                """, Long.class, user, week)).isOne();
        // Both writing sources contribute to the group once per draft, including error-free drafts.
        var daily = metrics.periodTrends(user, sunday.toLocalDate().plusDays(6)).daily();
        assertThat(daily).filteredOn(g -> g.group().equals("GRAMMAR_ACCURACY")).singleElement().satisfies(g -> {
            var point = g.points().getFirst();
            assertThat(point.exposureCount()).isEqualTo(7);
            assertThat(point.errorCount()).isEqualTo(2);
            assertThat(g.points().get(1).errorRate()).isNull(); // Monday has only a rewrite
        });
        var observedSecond = sunday.atZone(LearningProjection.SEOUL).toInstant();
        assertThat(metrics.weaknesses(user, observedSecond.minusSeconds(1), null, 5)).isEmpty();
        assertThat(metrics.weaknesses(user, observedSecond, null, 5)).hasSize(5);

        var generated = post(path(week) + "/generate", user);
        assertThat(generated.getStatusCode()).isEqualTo(HttpStatus.OK);
        var snapshot = get(path(week), user).getBody().required("metrics");
        assertThat(snapshot).isEqualTo(generated.getBody().required("metrics"));
        assertThat(snapshot.required("weaknesses")).extracting(w -> w.required("tag").textValue())
                .containsExactly("ARTICLE", "NOUN_NUMBER", "PREPOSITION");
        assertThat(snapshot.at("/weaknesses/0/errorCount").intValue()).isEqualTo(2);
        assertThat(snapshot.at("/weaknesses/0/errorRate").doubleValue()).isCloseTo(0.5, within(1e-8));
        assertThat(snapshot.required("groupTrends")).filteredOn(g -> g.required("group").textValue().equals("GRAMMAR_ACCURACY"))
                .singleElement().satisfies(g -> {
                    var point = g.required("weeks").required(0);
                    assertThat(point.required("exposureCount").intValue()).isEqualTo(7);
                    assertThat(point.required("errorCount").intValue()).isEqualTo(2);
                    assertThat(point.required("errorRate").doubleValue()).isCloseTo(2.0 / 7, within(1e-8));
                    assertThat(point.required("deltaPct").doubleValue()).isCloseTo((2.0 / 7 - 1) * 100, within(1e-8));
                });
        assertThat(snapshot.at("/rewriteStats/evaluatedCount").intValue()).isEqualTo(5);
        assertThat(snapshot.at("/rewriteStats/resolvedCount").intValue()).isEqualTo(5);
        assertThat(snapshot.at("/rewriteStats/assistedCount").longValue()).isOne();
        assertThat(snapshot.required("rewriteStats").required("selfResolvedCount").intValue()).isEqualTo(4);
        assertThat(snapshot.at("/rewriteStats/resolutionRate").doubleValue()).isOne();
    }

    @Test
    void publishesNewestDistinctExamplesPerTagAndChecksBothObservationAndSubmissionOwners() throws Exception {
        long user = user();
        LocalDateTime end = week.plusWeeks(1).atStartOfDay();
        var errors = Map.of(LearningTag.ARTICLE, "an apple", LearningTag.REASON_SUPPORT, "");
        for (int i = 0; i < 5; i++) {
            String session = UUID.randomUUID().toString();
            jdbc.update("insert into answer_sessions (id,prompt_id,user_id) select ?,id,? from prompts limit 1", session, user);
            questionAttempt(session, 1, end.minusHours(5 + i), new LearningEvidence(1, errors.keySet(), errors));
            jdbc.update("""
                    update answer_attempts set feedback_payload_json=? where session_id=?
                    """, """
                    {"visibleFeedback":{"coachMove":{"why":"이유를 써 보세요.","languageCorrections":[
                        {"before":"apple","after":"an apple","reason":"모음 소리"}]}}}
                    """, session);
        }
        String entry = UUID.randomUUID().toString();
        jdbc.update("insert into diary_entries (id,user_id,entry_text,is_draft,created_at) values (?,?,'I took walk.',false,?)",
                entry, user, end.minusHours(4));
        diaryAttempt(entry, 1, end.minusHours(4), articleError("a walk"));
        jdbc.update("update diary_attempts set feedback_payload_json=? where entry_id=?", """
                {"fixPoints":[{"originalText":"walk","revisedText":"a walk","reasonKo":"관사를 붙여요."}]}
                """, entry);
        nowError(user, end.minusDays(2), null, "older", "an older example");
        nowError(user, end.minusHours(3), null, "I saw cat.", "I saw a cat.");
        nowError(user, end.minusHours(2), "I SAW   CAT.", "polished", "I saw a cat.");
        nowError(user, end, null, "excluded", "an excluded example");

        var snapshot = reports.generate(user, week).metrics();
        var sunday = week.plusDays(6);
        assertThat(snapshot.weaknesses()).filteredOn(w -> w.tag().equals("ARTICLE")).singleElement()
                .satisfies(w -> assertThat(w.recentExamples()).containsExactly(
                        new WeaknessExample("NOW", "I SAW CAT.", "I saw a cat.", "", sunday),
                        new WeaknessExample("DIARY", "walk", "a walk", "관사를 붙여요.", sunday),
                        new WeaknessExample("QUESTION", "apple", "an apple", "모음 소리", sunday)));
        assertThat(snapshot.weaknesses()).filteredOn(w -> w.tag().equals("REASON_SUPPORT")).singleElement()
                .satisfies(w -> assertThat(w.recentExamples()).containsExactly(
                        new WeaknessExample("QUESTION", "I bought apple.", "", "이유를 써 보세요.", sunday)));

        var until = end.atZone(LearningProjection.SEOUL).toInstant();
        var since = until.minus(Duration.ofDays(28));
        var tags = List.of("ARTICLE");
        assertThat(examples.read(user, since, LearningProjection.liveEndExclusive(until), tags).get(LearningTag.ARTICLE))
                .first().isEqualTo(new WeaknessExample("NOW", "excluded", "an excluded example", "", week.plusWeeks(1)));

        // Simulate stale references: the observations and all three source rows now have different owners.
        long other = user();
        jdbc.update("update learning_observations set user_id=? where user_id=?", other, user);
        assertThat(examples.read(user, since, until, tags)).isEmpty();
        assertThat(examples.read(other, since, until, tags).getOrDefault(LearningTag.ARTICLE, List.of())).isEmpty();
    }

    @Test
    void skipsOlderFallbackButKeepsDistinctCorrectionsWithTheSameAfter() throws Exception {
        long user = user();
        prepositionError(user, week.plusDays(3), "on", "to");
        prepositionError(user, week.plusDays(2), null, "to");
        prepositionError(user, week.plusDays(1), "at", "to");

        assertThat(prepositionExamples(user)).containsExactly(
                new WeaknessExample("QUESTION", "on", "to", "전치사", week.plusDays(3)),
                new WeaknessExample("QUESTION", "at", "to", "전치사", week.plusDays(1)));
    }

    @Test
    void replacesNewerFallbackEvenWhenTheTagIsFull() throws Exception {
        long user = user();
        prepositionError(user, week.plusDays(4), null, " TO ");
        prepositionError(user, week.plusDays(3), "at", "in");
        prepositionError(user, week.plusDays(2), "in", "at");
        prepositionError(user, week.plusDays(1), "by", "for");
        prepositionError(user, week, "on", "to");

        assertThat(prepositionExamples(user)).containsExactly(
                new WeaknessExample("QUESTION", "at", "in", "전치사", week.plusDays(3)),
                new WeaknessExample("QUESTION", "in", "at", "전치사", week.plusDays(2)),
                new WeaknessExample("QUESTION", "on", "to", "전치사", week));
    }

    private List<WeaknessExample> prepositionExamples(long user) {
        assertThat(writer.replayPending(user)).isTrue();
        return examples.read(user, week.atStartOfDay(LearningProjection.SEOUL).toInstant(),
                week.plusWeeks(1).atStartOfDay(LearningProjection.SEOUL).toInstant(), List.of("PREPOSITION"))
                .get(LearningTag.PREPOSITION);
    }

    private void prepositionError(long user, LocalDate day, String before, String after) throws Exception {
        String session = UUID.randomUUID().toString();
        jdbc.update("insert into answer_sessions (id,prompt_id,user_id) select ?,id,? from prompts limit 1", session, user);
        var errors = Map.of(LearningTag.PREPOSITION, after);
        questionAttempt(session, 1, day.atTime(12, 0), new LearningEvidence(1, errors.keySet(), errors));
        if (before != null) {
            jdbc.update("update answer_attempts set feedback_payload_json=? where session_id=?", """
                    {"grammarFeedback":[{"originalText":"%s","revisedText":"%s","reasonKo":"전치사"}]}
                    """.formatted(before, after), session);
        }
    }

    private LearningEvidence articleError(String suggestion) {
        return new LearningEvidence(1, Set.of(LearningTag.ARTICLE), Map.of(LearningTag.ARTICLE, suggestion));
    }

    private void nowError(long user, LocalDateTime at, String original, String text, String suggestion) throws Exception {
        jdbc.update("""
                insert into now_in_english_entries
                    (entry_id,user_id,entry_text,polished_from_text,entry_date,created_at,learning_evidence_json)
                values (?,?,?,?,?,?,?)
                """, UUID.randomUUID().toString(), user, text, original, at.toLocalDate(), at,
                mapper.writeValueAsString(articleError(suggestion)));
    }

    @Test
    void readsLegacyWeeklyMetricsAndOmitsEmptyExamplesFromApi() {
        long user = user();
        jdbc.update("""
                insert into weekly_learning_reports (user_id,week_start_date,metrics_json,created_at,updated_at)
                values (?,?,?,now(6),now(6))
                """, user, week, """
                {"weaknesses":[{"tag":"ARTICLE","group":"GRAMMAR_ACCURACY","displayLabel":"관사",
                    "errorCount":2,"errorRate":0.5,"latestSuggestion":"an apple","legacyField":true}]}
                """);
        var weakness = reports.detail(user, week).metrics().weaknesses().getFirst();
        assertThat(weakness).isEqualTo(new Weakness("ARTICLE", "GRAMMAR_ACCURACY", "관사", 2, 0.5, "an apple"));
        assertThat(weakness.recentExamples()).isEmpty();
        var json = get(path(week), user).getBody().required("metrics").required("weaknesses").required(0);
        assertThat(json.has("recentExamples")).isFalse();
        assertThat(json.required("latestSuggestion").asText()).isEqualTo("an apple");
    }

    private void questionAttempt(String session, int number, LocalDateTime at, LearningEvidence evidence) throws Exception {
        jdbc.update("""
                insert into answer_attempts (session_id,attempt_no,attempt_type,answer_text,feedback_summary,created_at,learning_evidence_json)
                values (?,?,?,?,'',?,?)
                """, session, number, number == 1 ? "INITIAL" : "REWRITE", number == 1 ? "I bought apple." : "I bought an apple.",
                at, mapper.writeValueAsString(evidence));
    }

    private void diaryAttempt(String entry, int number, LocalDateTime at, LearningEvidence evidence) throws Exception {
        jdbc.update("""
                insert into diary_attempts (entry_id,attempt_no,diary_text,score,feedback_summary,strengths_json,corrections_json,
                  model_answer,rewrite_challenge,learning_evidence_json,created_at) values (?,?,?,75,'','[]','[]','','',?,?)
                """, entry, number, number == 1 ? "I walk." : "I walk daily.", mapper.writeValueAsString(evidence), at);
    }

    @Test
    void appliesImprovementThresholdsPerSourceAndVersionAtBothBoundaries() {
        long user = user();
        sample(user, week.minusWeeks(1), 3, 1, 1.5, 3);
        sample(user, week, 3, 1, 1.2, 3);
        var result = metrics.improvements(user, week);
        assertThat(result).singleElement().satisfies(item -> {
            assertThat(item.tag()).isEqualTo("ARTICLE");
            assertThat(item.deltaPct()).isCloseTo(-10.0, within(1e-8));
        });
        jdbc.update("update learner_error_weekly_snapshots set decayed_error_score=1.201 where user_id=? and week_start_date=?", user, week);
        assertThat(metrics.improvements(user, week)).isEmpty();
        jdbc.update("update learner_error_weekly_snapshots set decayed_error_score=1,actual_exposures=2 where user_id=? and week_start_date=?", user, week);
        assertThat(metrics.improvements(user, week)).isEmpty();
        jdbc.update("update learner_error_weekly_snapshots set actual_exposures=3,decayed_exposure_score=2.99 where user_id=? and week_start_date=?", user, week);
        assertThat(metrics.improvements(user, week)).isEmpty();
    }

    @Test
    void archiveReturnsTwelveNewestReportsAndCountsAllUnreadReports() {
        long user = user();
        nowEntry(user, week.atStartOfDay());
        nowEntry(user, week.plusDays(1).atStartOfDay());
        assertThat(post(path(week)+"/generate", user).getStatusCode()).isEqualTo(HttpStatus.OK);
        // Previously issued weeks remain readable even if the underlying writing records are gone.
        for (int i = 1; i <= 12; i++) {
            jdbc.update("""
                    insert into weekly_learning_reports (user_id,week_start_date,metrics_json,created_at,updated_at)
                    select user_id,?,metrics_json,created_at,updated_at from weekly_learning_reports
                    where user_id=? and week_start_date=?
                    """, week.minusWeeks(i), user, week);
        }
        var report = get("/api/learning/report", user).getBody();
        var archive = report.required("weeklyReports");
        assertThat(archive).hasSize(12);
        assertThat(archive.get(0).required("weekStartDate").asText()).isEqualTo(week.toString());
        assertThat(archive.get(11).required("weekStartDate").asText()).isEqualTo(week.minusWeeks(11).toString());
        assertThat(report.at("/weeklyStatus/unreadCount").intValue()).isEqualTo(13);
        assertThat(post(path(week.minusWeeks(12))+"/generate", user).getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    private void sample(long user, LocalDate start, int exposures, int errors, double weightedErrors, double weight) {
        jdbc.update("""
                insert into learner_error_weekly_snapshots (user_id,source,dimension_level,dimension_code,taxonomy_version,
                    week_start_date,actual_exposures,actual_errors,decayed_error_score,decayed_exposure_score,rewrite_evaluated,rewrite_resolved)
                values (?,'QUESTION','TAG','ARTICLE',1,?,?,?,?,?,0,0)
                """, user, start, exposures, errors, weightedErrors, weight);
    }

    private void nowEntry(long user, LocalDateTime created) {
        jdbc.update("""
                insert into now_in_english_entries (entry_id,user_id,entry_text,entry_date,created_at)
                values (?,?,'I walked.',?,?)
                """, UUID.randomUUID().toString(), user, created.toLocalDate(), created);
    }

    private long user() {
        String email = UUID.randomUUID()+"@example.com";
        jdbc.update("insert into users (email,password_hash,display_name) values (?,'unused',?)",email,email);
        return jdbc.queryForObject("select id from users where email=?",Long.class,email);
    }

    private ResponseEntity<JsonNode> get(String path, Long user) { return request(path, HttpMethod.GET, user); }
    private ResponseEntity<JsonNode> post(String path, Long user) { return request(path, HttpMethod.POST, user); }
    private ResponseEntity<JsonNode> request(String path, HttpMethod method, Long user) {
        HttpHeaders headers = new HttpHeaders();
        if (user != null) headers.setBearerAuth(tokens.issueAccessToken(user));
        return rest.exchange(path, method, new HttpEntity<>(headers), JsonNode.class);
    }
}
