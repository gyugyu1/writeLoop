package com.writeloop.service;

import com.writeloop.dto.NowInEnglishCoachFeedbackRequestDto;
import com.writeloop.dto.NowInEnglishCoachFeedbackResponseDto;
import com.writeloop.exception.ApiException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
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

    private NowInEnglishCoachFeedbackService service;

    @BeforeEach
    void setUp() {
        service = new NowInEnglishCoachFeedbackService(openAiClient, feedbackTimingRecorder, evidenceStore);
    }

    @Test
    void returnsUnavailableInsteadOfFixedPraiseWhenLlmFails() {
        when(openAiClient.isConfigured()).thenReturn(true);
        when(openAiClient.review(anyString(), anyString())).thenThrow(new IllegalStateException("timeout"));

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
        when(openAiClient.review(anyString(), anyString())).thenReturn(new OpenAiNowInEnglishCoachFeedbackClient.Result(new NowInEnglishCoachFeedbackResponseDto(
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
        ), true, List.of()));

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
        when(openAiClient.review(anyString(), anyString())).thenReturn(new OpenAiNowInEnglishCoachFeedbackClient.Result(new NowInEnglishCoachFeedbackResponseDto(
                null, "", "쉬는 순간을 담았어요.", "", "", "", "", chunk[0], chunk[1], chunk[2]), true, List.of()));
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
        when(openAiClient.review(anyString(), anyString())).thenReturn(new OpenAiNowInEnglishCoachFeedbackClient.Result(new NowInEnglishCoachFeedbackResponseDto(
                null, " ", null, "", "", "", "", "", "", ""), true, List.of()));
        assertThatThrownBy(() -> service.review(7L, request()))
                .isInstanceOfSatisfying(ApiException.class, error ->
                        assertThat(error.getCode()).isEqualTo("NOW_COACH_FEEDBACK_UNAVAILABLE"));
    }

    @Test
    void returnsFeedbackEvenWhenRecordingTheDraftFails() {
        when(openAiClient.isConfigured()).thenReturn(true);
        var feedback = new NowInEnglishCoachFeedbackResponseDto(null, "산책", "", "I walk to the park.",
                "", "", "", "", "", "");
        when(openAiClient.review(anyString(), anyString())).thenReturn(
                new OpenAiNowInEnglishCoachFeedbackClient.Result(feedback, true, List.of("ARTICLE")));
        doThrow(new IllegalStateException("storage unavailable")).when(evidenceStore)
                .record(eq(7L), eq("now-1"),
                        eq("I walk to park."), any());
        var response = service.review(7L, new NowInEnglishCoachFeedbackRequestDto("I walk to park.", "", "now-1"));
        assertThat(response.suggestionEn()).isEqualTo("I walk to the park.");
    }

    private NowInEnglishCoachFeedbackRequestDto request() {
        return new NowInEnglishCoachFeedbackRequestDto("I am taking a short break.", "2026-10-22T12:00:00+09:00", null);
    }
}
