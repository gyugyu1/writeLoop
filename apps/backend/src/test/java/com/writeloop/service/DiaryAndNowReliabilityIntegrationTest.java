package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.CreateDiaryEntryRequestDto;
import com.writeloop.dto.DiaryFeedbackRequestDto;
import com.writeloop.dto.DiaryFeedbackResponseDto;
import com.writeloop.dto.NowInEnglishCoachFeedbackRequestDto;
import com.writeloop.dto.NowInEnglishCoachFeedbackResponseDto;
import com.writeloop.dto.NowInEnglishEntryRequestDto;
import com.writeloop.dto.NowInEnglishEntrySyncRequestDto;
import com.writeloop.exception.ApiException;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@TestPropertySource(properties = {"spring.datasource.hikari.maximum-pool-size=1",
        "spring.datasource.hikari.connection-timeout=1000"})
class DiaryAndNowReliabilityIntegrationTest extends IntegrationTestSupport {
    @MockitoBean LlmDiaryFeedbackClient diaryClient;
    @MockitoBean OpenAiNowInEnglishCoachFeedbackClient coachClient;
    @Autowired DiaryService diaries;
    @Autowired LearningReportMetrics metrics;
    @Autowired NowInEnglishCoachFeedbackService coach;
    @Autowired NowInEnglishEntryService entries;
    @Autowired ObjectMapper mapper;

    private static final String DRAFT = "I walk to park. I buy milk.";
    private static final String REWRITE = "I walk to the park. I buy milk.";

    private long user() {
        String email = UUID.randomUUID() + "@example.com";
        jdbc.update("insert into users (email,password_hash,display_name) values (?,'unused',?)", email, email);
        return jdbc.queryForObject("select id from users where email=?", Long.class, email);
    }

    private String diary(long user) {
        return diaries.createEntry(user, new CreateDiaryEntryRequestDto("Diary", DRAFT, "en", null,
                "happy", List.of(), true)).entryId();
    }

    private DiaryReview review(boolean initial) throws Exception {
        var feedback = mapper.readValue(initial ? """
                {"fixPoints":[
                  {"kind":"NATURALNESS","originalText":"I buy milk.","revisedText":"I pick up milk."},
                  {"kind":"GRAMMAR","originalText":"I walk to park.","revisedText":"I walk to the park."}]}
                """ : "{}", DiaryFeedbackResponseDto.class);
        return new DiaryReview(feedback, LearningEvidence.diary(initial ? DRAFT : REWRITE, feedback,
                List.of("WORD_CHOICE", "ARTICLE")));
    }

    @Test
    void preservesEditsDuringReviewAndReusesTheAttemptWithoutRevertingTheEntry() throws Exception {
        long user = user();
        String id = diary(user);
        when(diaryClient.isConfigured()).thenReturn(true);
        when(diaryClient.review(any())).thenAnswer(call -> {
            assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
            jdbc.update("update diary_entries set title='New', entry_text='New text', mood='calm' where id=?", id);
            return review(true);
        });
        var first = diaries.generateFeedback(user, id, null);
        var retry = diaries.generateFeedback(user, id, new DiaryFeedbackRequestDto("  " + DRAFT + "  ", "INITIAL"));
        assertThat(retry).isEqualTo(first);
        assertThat(retry.attemptNo()).isOne();
        verify(diaryClient).review(any());
        var current = diaries.getEntry(user, id);
        assertThat(current.draft()).isFalse();
        assertThat(current.title()).isEqualTo("New");
        assertThat(current.mood()).isEqualTo("calm");
        assertThat(current.content()).isEqualTo("New text");
        assertThat(current.attempts()).hasSize(1);
        assertThat(jdbc.queryForObject("select count(*) from learning_observations where user_id=?", Integer.class, user)).isOne();
    }

    @Test
    void rejectedAttemptRollsBackSubmission() throws Exception {
        long user = user();
        String id = diary(user);
        when(diaryClient.isConfigured()).thenReturn(true);
        when(diaryClient.review(any())).thenReturn(review(true));
        when(diaryClient.provider()).thenReturn("x".repeat(33)); // feedback_provider VARCHAR(32)
        assertThatThrownBy(() -> diaries.generateFeedback(user, id, null)).isInstanceOf(ApiException.class);
        var current = diaries.getEntry(user, id);
        assertThat(current.draft()).isTrue();
        assertThat(current.attempts()).isEmpty();
    }

    @Test
    void onlyTrackedDiaryRewritesContributeToTheBreakdown() throws Exception {
        long user = user();
        when(diaryClient.isConfigured()).thenReturn(true);
        when(diaryClient.review(any())).thenAnswer(call -> review(
                call.getArgument(0, DiaryFeedbackPromptContext.class).attemptNo() == 1));
        for (int i = 0; i < 3; i++) {
            String id = diary(user);
            diaries.generateFeedback(user, id, null);
            var request = i == 0 ? new DiaryFeedbackRequestDto(REWRITE, "REWRITE") : mapper.readValue("""
                    {"bodyText":"%s","attemptType":"REWRITE","revealContext":{
                      "fullSentenceRevealed":false,"revealedCorrectionIndexes":%s}}
                    """.formatted(REWRITE, i == 1 ? "[1]" : "[]"), DiaryFeedbackRequestDto.class);
            assertThat(diaries.generateFeedback(user, id, request).attemptNo()).isEqualTo(2);
            var stats = metrics.rewrites(user, Instant.now().minusSeconds(3600), Instant.now().plusSeconds(60));
            assertThat(stats.evaluatedCount()).isEqualTo(i + 1);
            assertThat(stats.resolvedCount()).isEqualTo(i + 1);
            assertThat(stats.assistedCount()).isEqualTo(i >= 1 ? 1L : 0L);
            assertThat(stats.selfResolvedCount()).isEqualTo(i == 2 ? 1 : 0);
        }
    }

    @Test
    void coachFeedbackSurvivesSyncUntilTextChangesEvenWithoutLearningEvidence() {
        long user = user();
        String id = UUID.randomUUID().toString();
        String text = "I walk.";
        var request = new NowInEnglishCoachFeedbackRequestDto(text, null, id);
        var feedback = new NowInEnglishCoachFeedbackResponseDto("model", "산책", "", text, "삭제", "", "", "", "", "");
        when(coachClient.isConfigured()).thenReturn(true);
        when(coachClient.review(text, "", "", null)).thenReturn(
                new OpenAiNowInEnglishCoachFeedbackClient.Result(feedback, true, List.of(), "NONE"));
        assertThat(coach.review(user, request).suggestionEn()).isEmpty();
        entries.createEntry(user, new NowInEnglishEntryRequestDto(id, text, null, null, null, null));
        coach.review(user(), request);
        assertThat(entries.listEntries(user, null, null).getFirst().coachFeedback()).isNull();
        var normalized = coach.review(user, request);
        assertThat(normalized.originalText()).isEqualTo(text);
        assertThat(normalized.suggestionTranslationKo()).isEmpty();
        assertThat(entries.listEntries(user, null, null).getFirst().coachFeedback()).isEqualTo(normalized);
        var same = new NowInEnglishEntryRequestDto(id, " I   walk. ", null, null, null, null);
        assertThat(entries.syncEntries(user, new NowInEnglishEntrySyncRequestDto(List.of(same)))
                .getFirst().coachFeedback()).isEqualTo(normalized);
        var changed = new NowInEnglishEntryRequestDto(id, "I walked.", null, null, null, null);
        assertThat(entries.syncEntries(user, new NowInEnglishEntrySyncRequestDto(List.of(changed)))
                .getFirst().coachFeedback()).isNull();
        coach.review(user, request);
        assertThat(mapper.valueToTree(entries.listEntries(user, null, null).getFirst()).has("coachFeedback")).isFalse();
    }
}
