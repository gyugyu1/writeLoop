package com.writeloop.service;

import com.writeloop.dto.NowInEnglishCoachFeedbackRequestDto;
import com.writeloop.dto.NowInEnglishCoachFeedbackResponseDto;
import com.writeloop.exception.ApiException;
import com.writeloop.persistence.NowInEnglishEntryEntity;
import com.writeloop.persistence.NowInEnglishEntryRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class NowInEnglishCoachFeedbackServiceTest {

    @Mock
    private OpenAiNowInEnglishCoachFeedbackClient openAiClient;

    @Mock
    private FeedbackTimingRecorder feedbackTimingRecorder;

    @Mock
    private NowInEnglishEvidenceStore evidenceStore;

    @Mock private NowInEnglishEntryRepository entryRepository;
    @Mock private LearningGrowthReader growthReader;
    private NowInEnglishCoachFeedbackService service;

    @BeforeEach
    void setUp() {
        service = new NowInEnglishCoachFeedbackService(openAiClient, feedbackTimingRecorder, evidenceStore,
                entryRepository, growthReader);
    }

    @Test
    void returnsUnavailableInsteadOfFixedPraiseWhenLlmFails() {
        when(openAiClient.isConfigured()).thenReturn(true);
        when(openAiClient.review(anyString(), anyString(), eq(""), isNull())).thenThrow(new IllegalStateException("timeout"));

        // 누구에게나 같은 칭찬 문구를 AI 피드백처럼 보여 주지 않는다. 문장은 /entries로 이미 저장됐다.
        assertThatThrownBy(() -> service.review(7L, request()))
                .isInstanceOfSatisfying(ApiException.class, exception -> {
                    assertThat(exception.getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
                    assertThat(exception.getCode()).isEqualTo("NOW_COACH_FEEDBACK_UNAVAILABLE");
                    assertThat(exception.getMessage()).contains("문장은 저장됐어요");
                });
    }

    @Test
    void returnsUnavailableWhenProviderIsNotConfigured() {
        when(openAiClient.isConfigured()).thenReturn(false);

        assertThatThrownBy(() -> service.review(7L, request()))
                .isInstanceOfSatisfying(ApiException.class,
                        exception -> assertThat(exception.getCode()).isEqualTo("NOW_COACH_FEEDBACK_UNAVAILABLE"));
    }

    @Test
    void returnsLlmFeedbackWhenAvailable() {
        when(openAiClient.isConfigured()).thenReturn(true);
        when(openAiClient.review(anyString(), anyString(), eq(""), isNull())).thenReturn(new OpenAiNowInEnglishCoachFeedbackClient.Result(new NowInEnglishCoachFeedbackResponseDto(
                "Different text from the model",
                "쉬는 순간을 잘 잡았어요",
                "현재진행형으로 지금 하는 일을 말했어요.",
                "",
                "",
                "",
                "왜 쉬고 있는지 붙여 볼까요?",
                "take a break",
                "잠깐 쉬다",
                "I take a break after lunch."
        ), true, List.of(), "NONE"));

        NowInEnglishCoachFeedbackResponseDto response = service.review(7L, request());

        verifyNoInteractions(evidenceStore);
        assertThat(response.headlineKo()).isEqualTo("쉬는 순간을 잘 잡았어요");
        assertThat(response.originalText()).isEqualTo(request().text());
        assertThat(response.suggestionEn()).isEmpty();
        assertThat(response.suggestionTranslationKo()).isEmpty();
        assertThat(response.suggestionKo()).isEmpty();
        assertThat(response.expression()).isEqualTo("take a break");
        assertThat(response.expressionMeaningKo()).isEqualTo("잠깐 쉬다");
        assertThat(response.expressionExampleEn()).isEqualTo("I take a break after lunch.");
    }

    @ParameterizedTest
    @ValueSource(ints = {0, 1, 2})
    void hidesAnIncompleteExpressionAndEmptyQuestion(int missing) {
        String[] chunk = {"take a break", "잠깐 쉬다", "Let's take a break."};
        chunk[missing] = "  ";
        when(openAiClient.isConfigured()).thenReturn(true);
        when(openAiClient.review(anyString(), anyString(), eq(""), isNull())).thenReturn(new OpenAiNowInEnglishCoachFeedbackClient.Result(new NowInEnglishCoachFeedbackResponseDto(
                null, "", "쉬는 순간을 담았어요.", "", "", "", "", chunk[0], chunk[1], chunk[2]), true, List.of(), "NONE"));
        var response = service.review(7L, request());
        assertThat(response.headlineKo()).isEmpty();
        assertThat(response.nextQuestionKo()).isEmpty();
        assertThat(response.expression()).isEmpty();
        assertThat(response.expressionMeaningKo()).isEmpty();
        assertThat(response.expressionExampleEn()).isEmpty();
    }

    @Test
    void rejectsFeedbackWithoutHeadlineOrPraise() {
        when(openAiClient.isConfigured()).thenReturn(true);
        when(openAiClient.review(anyString(), anyString(), eq(""), isNull())).thenReturn(new OpenAiNowInEnglishCoachFeedbackClient.Result(new NowInEnglishCoachFeedbackResponseDto(
                null, " ", null, "", "", "", "", "", "", ""), true, List.of(), "NONE"));
        assertThatThrownBy(() -> service.review(7L, request()))
                .isInstanceOfSatisfying(ApiException.class, error ->
                        assertThat(error.getCode()).isEqualTo("NOW_COACH_FEEDBACK_UNAVAILABLE"));
    }

    @Test
    void returnsFeedbackEvenWhenRecordingTheDraftFails() {
        when(openAiClient.isConfigured()).thenReturn(true);
        var feedback = new NowInEnglishCoachFeedbackResponseDto(null, "산책", "", "I walk to the park.",
                "", "", "", "", "", "");
        when(openAiClient.review(anyString(), anyString(), eq(""), isNull())).thenReturn(
                new OpenAiNowInEnglishCoachFeedbackClient.Result(feedback, true, List.of("ARTICLE"), "NONE"));
        doThrow(new IllegalStateException("storage unavailable")).when(evidenceStore)
                .record(eq(7L), eq("now-1"),
                        any(NowInEnglishCoachFeedbackResponseDto.class), any());
        var response = service.review(7L, new NowInEnglishCoachFeedbackRequestDto("I walk to park.", "", "now-1"));
        assertThat(response.suggestionEn()).isEqualTo("I walk to the park.");
        assertThat(response.suggestionKind()).isEqualTo("FIX");
    }

    @ParameterizedTest
    @CsvSource({"I walk.,FIX,false,''", "I walked.,NONE,false,NATURAL_ALTERNATIVE", "I walked.,NONE,true,FIX",
            "I walked.,FIX,false,FIX", "I walked.,NATURAL_ALTERNATIVE,true,NATURAL_ALTERNATIVE",
            "I walked.,UNKNOWN,true,''", "I walked.,,true,''"})
    void classifiesOnlyDistinctSuggestions(String suggestion, String kind, boolean hasErrors, String expected) {
        var feedback = new NowInEnglishCoachFeedbackResponseDto(null, "산책", "", suggestion, "", "", "", "", "", "");
        when(openAiClient.isConfigured()).thenReturn(true);
        when(openAiClient.review("I walk", "", "", null)).thenReturn(new OpenAiNowInEnglishCoachFeedbackClient.Result(
                feedback, true, hasErrors ? List.of("VERB_TENSE") : List.of(), kind));
        var response = service.review(null, new NowInEnglishCoachFeedbackRequestDto("I walk", null, "entry"));
        assertThat(response.suggestionKind()).isEqualTo(expected);
        verifyNoInteractions(entryRepository, growthReader, evidenceStore);
    }

    @ParameterizedTest
    @ValueSource(ints = {181, 250, 500})
    void comparesTheWholeSentenceAndRetainsLongCorrectionsAndTranslations(int length) {
        String original = "a".repeat(length - 5) + " walk";
        String corrected = original + "ed";
        String translation = "가".repeat(500);
        when(openAiClient.isConfigured()).thenReturn(true);
        for (String suggestion : List.of(original, corrected, "x".repeat(551))) {
            var feedback = new NowInEnglishCoachFeedbackResponseDto(null, "산책", "", suggestion, translation,
                    "과거형", "", "", "", "");
            when(openAiClient.review(original, "", "", null)).thenReturn(
                    new OpenAiNowInEnglishCoachFeedbackClient.Result(feedback, true, List.of(), "FIX"));
            var response = service.review(null, new NowInEnglishCoachFeedbackRequestDto(original, null, null));
            boolean same = original.equals(suggestion);
            assertThat(response.suggestionEn()).isEqualTo(same ? "" : suggestion.substring(0, Math.min(550, suggestion.length())));
            assertThat(response.suggestionTranslationKo()).isEqualTo(same ? "" : translation);
            assertThat(response.suggestionKind()).isEqualTo(same ? "" : "FIX");
        }
    }

    @Test
    void usesRequestDraftBeforeStorageAndLoadsTheSignedInProfile() {
        var profile = new LearnerFeedbackProfile(List.of(LearningTag.ARTICLE), List.of(), "STEADY");
        when(growthReader.readFeedbackProfile(eq(7L), any())).thenReturn(Optional.of(profile));
        when(openAiClient.isConfigured()).thenReturn(true);
        String draft = "x".repeat(500);
        when(openAiClient.review("I walk.", "", draft, profile)).thenReturn(praiseOnly());
        service.review(7L, new NowInEnglishCoachFeedbackRequestDto("I walk.", "", "entry", "  " + draft + " more"));
        verifyNoInteractions(entryRepository);
    }

    @Test
    void loadsOnlyTheOwnersDraftAndToleratesUnavailableContext() {
        var entry = mock(NowInEnglishEntryEntity.class);
        when(entry.getPolishedFromText()).thenReturn("  I   walking ");
        when(entryRepository.findByUserIdAndEntryId(7L, "entry")).thenReturn(Optional.of(entry))
                .thenThrow(new IllegalStateException("storage unavailable"));
        when(growthReader.readFeedbackProfile(eq(7L), any())).thenThrow(new IllegalStateException("profile unavailable"));
        when(openAiClient.isConfigured()).thenReturn(true);
        when(openAiClient.review("I walk.", "", "I walking", null)).thenReturn(praiseOnly());
        when(openAiClient.review("I walk.", "", "", null)).thenReturn(praiseOnly());
        var request = new NowInEnglishCoachFeedbackRequestDto("I walk.", "", " entry ", " ");
        assertThat(service.review(7L, request).praiseKo()).isNotBlank();
        assertThat(service.review(7L, request).praiseKo()).isNotBlank();
        verify(openAiClient).review("I walk.", "", "I walking", null);
        service = new NowInEnglishCoachFeedbackService(openAiClient, feedbackTimingRecorder, evidenceStore, null, null);
        assertThat(service.review(7L, request).praiseKo()).isNotBlank();
    }

    private OpenAiNowInEnglishCoachFeedbackClient.Result praiseOnly() {
        return new OpenAiNowInEnglishCoachFeedbackClient.Result(new NowInEnglishCoachFeedbackResponseDto(
                null, "", "걷는 모습을 담았어요.", "", "", "", "", "", "", ""), true, List.of(), "NONE");
    }

    private NowInEnglishCoachFeedbackRequestDto request() {
        return new NowInEnglishCoachFeedbackRequestDto("I am taking a short break.", "2026-10-22T12:00:00+09:00", null);
    }
}
