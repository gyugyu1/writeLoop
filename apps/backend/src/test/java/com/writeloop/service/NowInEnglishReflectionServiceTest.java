package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.NowInEnglishReflectionEntryDto;
import com.writeloop.dto.NowInEnglishReflectionRequestDto;
import com.writeloop.dto.NowInEnglishReflectionResponseDto;
import com.writeloop.exception.ApiException;
import com.writeloop.persistence.NowInEnglishEntryEntity;
import com.writeloop.persistence.NowInEnglishEntryRepository;
import com.writeloop.persistence.NowInEnglishReflectionEntity;
import com.writeloop.persistence.NowInEnglishReflectionRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Executors;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.awaitility.Awaitility.await;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class NowInEnglishReflectionServiceTest {

    private static final Long USER_ID = 7L;
    private static final String DATE_KEY = "2026-10-22";
    private static final String STORED_FALLBACK_HEADLINE = "이 날의 영어 조각";
    private static final String STORED_FALLBACK_SUMMARY =
            "이 날 남긴 짧은 문장들이 하루의 작은 흐름처럼 남아 있어요. 다음에는 그중 한 장면을 조금 더 길게 이어 써보면 좋아요.";

    @Mock
    private OpenAiNowInEnglishReflectionClient openAiClient;

    @Mock
    private NowInEnglishEntryRepository entryRepository;

    @Mock
    private NowInEnglishReflectionRepository reflectionRepository;

    @Mock
    private FeedbackTimingRecorder feedbackTimingRecorder;

    private NowInEnglishReflectionService service;

    @BeforeEach
    void setUp() {
        service = new NowInEnglishReflectionService(
                new ObjectMapper(),
                openAiClient,
                entryRepository,
                reflectionRepository,
                feedbackTimingRecorder
        );
        lenient().when(openAiClient.isConfigured()).thenReturn(true);
        lenient().when(entryRepository.findByUserIdAndEntryDateOrderByCreatedAtAsc(USER_ID, LocalDate.parse(DATE_KEY)))
                .thenReturn(List.of(new NowInEnglishEntryEntity(
                        "entry-1",
                        USER_ID,
                        "I am taking a short break.",
                        LocalDate.parse(DATE_KEY),
                        Instant.parse("2026-10-22T03:00:00Z")
                )));
        lenient().when(reflectionRepository.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
    }

    @Test
    void clipsTheFinalFragmentWithoutSplittingAnEmojiAtTheDailyLimit() {
        var entries = new ArrayList<NowInEnglishReflectionEntryDto>();
        for (int i = 0; i < 11; i++) {
            entries.add(new NowInEnglishReflectionEntryDto("a".repeat(500), ""));
        }
        entries.add(new NowInEnglishReflectionEntryDto("b".repeat(497), ""));
        entries.add(new NowInEnglishReflectionEntryDto("ok😀 later", "", " Fine   later "));
        entries.add(new NowInEnglishReflectionEntryDto("another fragment", ""));
        when(openAiClient.reflect(anyString(), anyList())).thenAnswer(call -> {
            List<NowInEnglishReflectionEntryDto> sent = call.getArgument(1);
            assertThat(sent).hasSize(13);
            assertThat(sent.get(12).text()).isEqualTo("ok");
            assertThat(sent.get(12).polishedFromText()).isEqualTo("Fine later");
            return llmReflection();
        });
        assertThat(service.reflect(new NowInEnglishReflectionRequestDto(DATE_KEY, entries, false)).entryCount())
                .isEqualTo(13);
    }

    @ParameterizedTest
    @ValueSource(ints = {141, 180, 181})
    void retainsCorrectionExplanationsUpTo180Characters(int length) {
        String correction = "가".repeat(length);
        when(openAiClient.reflect(anyString(), anyList())).thenReturn(new NowInEnglishReflectionResponseDto(
                null, 0, "산책", "산책을 기록했어요.", List.of("걸은 일을 적었어요."), "", correction, "", "", List.of(), ""));
        assertThat(service.reflectAndStore(USER_ID, request()).gentleCorrectionKo())
                .isEqualTo(correction.substring(0, Math.min(length, 180)));
    }

    @Test
    void emptyFragmentsAndOverlongIndividualFragmentsStillFailValidation() {
        for (String text : List.of(" ", "x".repeat(501))) {
            var request = new NowInEnglishReflectionRequestDto(DATE_KEY,
                    List.of(new NowInEnglishReflectionEntryDto(text, "")), false);
            assertThatThrownBy(() -> service.reflect(request)).isInstanceOf(IllegalArgumentException.class);
        }
        verify(openAiClient, never()).reflect(anyString(), anyList());
    }

    @Test
    void lobbyAndScreenShareOneGenerationEvenWhenTheScreenRequestsRefresh() throws Exception {
        var entered = new CountDownLatch(1);
        var finish = new CountDownLatch(1);
        when(openAiClient.reflect(anyString(), anyList())).thenAnswer(call -> {
            entered.countDown();
            assertThat(finish.await(10, TimeUnit.SECONDS)).isTrue();
            return llmReflection();
        });
        try (var executor = Executors.newSingleThreadExecutor()) {
            var prewarm = executor.submit(() -> service.reflectAndStore(USER_ID, request()));
            assertThat(entered.await(5, TimeUnit.SECONDS)).isTrue();
            var screen = new FutureTask<>(() -> service.reflectAndStore(USER_ID,
                    new NowInEnglishReflectionRequestDto(DATE_KEY, List.of(), true)));
            Thread joiner = Thread.ofPlatform().start(screen);
            try {
                await().atMost(5, TimeUnit.SECONDS).until(() -> joiner.getState() == Thread.State.TIMED_WAITING);
            } finally {
                finish.countDown();
            }
            assertThat(screen.get(5, TimeUnit.SECONDS)).isEqualTo(prewarm.get(5, TimeUnit.SECONDS));
            verify(openAiClient).reflect(anyString(), anyList());
            verify(reflectionRepository).save(any());
        }
    }

    @Test
    void concurrentRequestsShareUnavailableAndTheNextRequestStartsANewGeneration() throws Exception {
        var entered = new CountDownLatch(1);
        var finish = new CountDownLatch(1);
        when(openAiClient.reflect(anyString(), anyList())).thenAnswer(call -> {
            entered.countDown();
            assertThat(finish.await(10, TimeUnit.SECONDS)).isTrue();
            throw new IllegalStateException("timeout");
        }).thenReturn(llmReflection());

        try (var executor = Executors.newSingleThreadExecutor()) {
            var first = executor.submit(() -> service.reflectAndStore(USER_ID, request()));
            assertThat(entered.await(5, TimeUnit.SECONDS)).isTrue();
            var second = new FutureTask<>(() -> service.reflectAndStore(USER_ID, request()));
            Thread joiner = Thread.ofPlatform().start(second);
            try {
                await().atMost(5, TimeUnit.SECONDS).until(() -> joiner.getState() == Thread.State.TIMED_WAITING);
            } finally {
                finish.countDown();
            }
            for (var result : List.of(first, second)) {
                assertThatThrownBy(() -> result.get(5, TimeUnit.SECONDS))
                        .isInstanceOf(ExecutionException.class)
                        .cause().isInstanceOfSatisfying(ApiException.class, error -> {
                            assertThat(error.getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
                            assertThat(error.getCode()).isEqualTo("NOW_REFLECTION_UNAVAILABLE");
                        });
            }
            verify(openAiClient).reflect(anyString(), anyList());
            verify(reflectionRepository, never()).save(any());
        }

        assertThat(service.reflectAndStore(USER_ID, request()).headlineKo()).isEqualTo(llmReflection().headlineKo());
        verify(openAiClient, times(2)).reflect(anyString(), anyList());
        verify(reflectionRepository).save(any());
    }

    @Test
    void dateContextDistinguishesYesterdayFromAnOlderDayAndToday() {
        LocalDate today = LocalDate.parse(DATE_KEY);
        assertThat(OpenAiNowInEnglishReflectionClient.dateContext(today, today)).contains("still in progress");
        assertThat(OpenAiNowInEnglishReflectionClient.dateContext(today.minusDays(1), today)).contains("Yesterday");
        assertThat(OpenAiNowInEnglishReflectionClient.dateContext(today.minusDays(2), today))
                .contains("specified date").doesNotContain("Yesterday");
    }

    @Test
    void returnsUnavailableInsteadOfAFixedReflectionWhenLlmFails() {
        when(reflectionRepository.findByUserIdAndReflectionDate(USER_ID, LocalDate.parse(DATE_KEY)))
                .thenReturn(Optional.empty());
        when(openAiClient.reflect(anyString(), anyList()))
                .thenThrow(new IllegalStateException("timeout")).thenReturn(llmReflection());

        // 고정 문구를 AI 회고처럼 보여 주지 않는다. 저장하지 않으므로 다음 요청에서 다시 만든다.
        assertThatThrownBy(() -> service.reflectAndStore(USER_ID, request()))
                .isInstanceOfSatisfying(ApiException.class, exception -> {
                    assertThat(exception.getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
                    assertThat(exception.getCode()).isEqualTo("NOW_REFLECTION_UNAVAILABLE");
                });
        verify(reflectionRepository, never()).save(any());
        assertThat(service.reflectAndStore(USER_ID, request()).headlineKo()).isEqualTo(llmReflection().headlineKo());
    }

    @Test
    void regeneratesAFixedReflectionStoredBeforeThisChange() {
        String entrySignature = storeLlmReflectionAndCaptureSignature();
        when(reflectionRepository.findByUserIdAndReflectionDate(USER_ID, LocalDate.parse(DATE_KEY)))
                .thenReturn(Optional.of(storedFallback(entrySignature)));

        NowInEnglishReflectionResponseDto response = service.reflectAndStore(USER_ID, request());

        assertThat(response.headlineKo()).isEqualTo("쉬는 순간을 영어로");
        verify(openAiClient, times(2)).reflect(anyString(), anyList());
    }

    @ParameterizedTest
    @ValueSource(strings = {"headline", "summary", "highlights"})
    void rejectsIncompleteReflectionWithoutSavingAndRetriesOnNextOpen(String missing) {
        var valid = llmReflection();
        var incomplete = new NowInEnglishReflectionResponseDto(null, 0,
                missing.equals("headline") ? " " : valid.headlineKo(),
                missing.equals("summary") ? null : valid.summaryKo(),
                missing.equals("highlights") ? List.of(" ") : valid.highlightsKo(),
                "", "", "", "", List.of(), "");
        when(openAiClient.reflect(anyString(), anyList())).thenReturn(incomplete, valid);
        assertThatThrownBy(() -> service.reflectAndStore(USER_ID, request()))
                .isInstanceOfSatisfying(ApiException.class, error -> {
                    assertThat(error.getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
                    assertThat(error.getCode()).isEqualTo("NOW_REFLECTION_UNAVAILABLE");
                });
        verify(reflectionRepository, never()).save(any());
        var saved = service.reflectAndStore(USER_ID, request());
        assertThat(saved.dateKey()).isEqualTo(DATE_KEY);
        assertThat(saved.entryCount()).isOne();
        assertThat(saved.patternKo()).isEmpty();
        assertThat(saved.highlightsKo()).containsExactlyElementsOf(valid.highlightsKo());
        verify(reflectionRepository).save(any());
    }

    @Test
    void hidesAFixedReflectionStoredBeforeThisChange() {
        when(reflectionRepository.findByUserIdAndReflectionDate(USER_ID, LocalDate.parse(DATE_KEY)))
                .thenReturn(Optional.of(storedFallback("any-signature")));

        assertThat(service.getSavedReflection(USER_ID, DATE_KEY)).isEmpty();
    }

    @Test
    void servesAStoredLlmReflectionFromCache() {
        storeLlmReflectionAndCaptureSignature();
        ArgumentCaptor<NowInEnglishReflectionEntity> savedCaptor =
                ArgumentCaptor.forClass(NowInEnglishReflectionEntity.class);
        verify(reflectionRepository).save(savedCaptor.capture());
        when(reflectionRepository.findByUserIdAndReflectionDate(USER_ID, LocalDate.parse(DATE_KEY)))
                .thenReturn(Optional.of(savedCaptor.getValue()));

        NowInEnglishReflectionResponseDto response = service.reflectAndStore(USER_ID, request());

        assertThat(response.headlineKo()).isEqualTo("쉬는 순간을 영어로");
        verify(openAiClient, times(1)).reflect(anyString(), anyList());
    }

    @Test
    void refreshesCachedReflectionWhenOnlyThePriorDraftChanges() {
        var entry = new NowInEnglishEntryEntity("entry-1", USER_ID, "I took a walk.", LocalDate.parse(DATE_KEY),
                Instant.parse("2026-10-22T03:00:00Z"));
        when(entryRepository.findByUserIdAndEntryDateOrderByCreatedAtAsc(USER_ID, LocalDate.parse(DATE_KEY)))
                .thenReturn(List.of(entry));
        storeLlmReflectionAndCaptureSignature();
        var saved = ArgumentCaptor.forClass(NowInEnglishReflectionEntity.class);
        verify(reflectionRepository).save(saved.capture());
        when(reflectionRepository.findByUserIdAndReflectionDate(USER_ID, LocalDate.parse(DATE_KEY)))
                .thenReturn(Optional.of(saved.getValue()));
        entry.setPolishedFromText("I take a walk.");
        service.reflectAndStore(USER_ID, request());
        verify(openAiClient, times(2)).reflect(anyString(), anyList());
    }

    // 정상 회고를 한 번 저장하고, 그때 저장된 항목 서명을 돌려준다.
    private String storeLlmReflectionAndCaptureSignature() {
        when(reflectionRepository.findByUserIdAndReflectionDate(USER_ID, LocalDate.parse(DATE_KEY)))
                .thenReturn(Optional.empty());
        when(openAiClient.reflect(anyString(), anyList())).thenReturn(llmReflection());
        service.reflectAndStore(USER_ID, request());
        ArgumentCaptor<NowInEnglishReflectionEntity> savedCaptor =
                ArgumentCaptor.forClass(NowInEnglishReflectionEntity.class);
        verify(reflectionRepository).save(savedCaptor.capture());
        return savedCaptor.getValue().getEntrySignature();
    }

    private NowInEnglishReflectionEntity storedFallback(String entrySignature) {
        NowInEnglishReflectionEntity reflection = new NowInEnglishReflectionEntity(USER_ID, LocalDate.parse(DATE_KEY));
        reflection.updateReflection(
                1,
                entrySignature,
                STORED_FALLBACK_HEADLINE,
                STORED_FALLBACK_SUMMARY,
                "[]",
                "",
                "",
                "",
                "",
                "[]",
                ""
        );
        return reflection;
    }

    private NowInEnglishReflectionRequestDto request() {
        return new NowInEnglishReflectionRequestDto(DATE_KEY, List.of(), false);
    }

    private NowInEnglishReflectionResponseDto llmReflection() {
        return new NowInEnglishReflectionResponseDto(
                "",
                0,
                "쉬는 순간을 영어로",
                "짧은 휴식을 영어로 남겼어요.",
                List.of("현재진행형으로 지금 하는 일을 말했어요."),
                "",
                "잘 썼어요.",
                "이유를 하나 붙여 보세요.",
                "I am taking a short break because I am tired.",
                List.of(),
                "내일도 한 줄 남겨 보세요."
        );
    }
}
