package com.writeloop.service;

import com.writeloop.dto.DailyDifficultyDto;
import com.writeloop.dto.DailyPromptRecommendationDto;
import com.writeloop.dto.PromptDto;
import com.writeloop.persistence.PromptEntity;
import com.writeloop.persistence.PromptHintItemRepository;
import com.writeloop.persistence.PromptHintRepository;
import com.writeloop.persistence.PromptRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.CALLS_REAL_METHODS;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class PromptServiceTest {

    @Mock
    private PromptRepository promptRepository;

    @Mock
    private PromptHintRepository promptHintRepository;

    @Mock
    private PromptHintItemRepository promptHintItemRepository;

    @Mock
    private PromptCoachProfileSupport promptCoachProfileSupport;

    @Mock
    private PromptHintItemSupport promptHintItemSupport;

    @Mock
    private PromptTaskMetaSupport promptTaskMetaSupport;

    @Mock
    private TodayQuestionRecommendationService todayQuestionRecommendationService;

    private PromptService promptService;

    @BeforeEach
    void setUp() {
        promptService = new PromptService(
                promptRepository,
                promptHintRepository,
                promptHintItemRepository,
                promptCoachProfileSupport,
                promptHintItemSupport,
                promptTaskMetaSupport,
                todayQuestionRecommendationService
        );
    }

    @Test
    void cacheExpiryReplacesTheIdLookupAndRecommendationTermsTogether() {
        PromptEntity current = prompt("current", "home");
        PromptEntity changed = prompt("changed", "because pottery");
        PromptEntity removed = prompt("removed", "music");
        PromptEntity added = prompt("added", "because pottery");
        when(promptRepository.findAllByActiveTrueOrderByDisplayOrderAsc())
                .thenReturn(List.of(current, removed, changed))
                .thenReturn(List.of(current, prompt("changed", "music"), added));

        CoachPromptSuggester suggester = new CoachPromptSuggester(promptService);
        Instant loadedAt = Instant.parse("2026-12-04T00:00:00Z");
        Instant cacheHit = loadedAt.plusSeconds(59);
        Instant expiresAt = loadedAt.plusSeconds(60);
        try (var clock = mockStatic(Instant.class, CALLS_REAL_METHODS)) {
            clock.when(Instant::now).thenReturn(loadedAt);
            List<PromptDto> initial = promptService.findAll();
            CoachPromptIndex first = promptService.activePromptIndex();
            PromptDto original = suggester.requirePrompt(" changed ");
            assertThat(original).isSameAs(initial.get(2));
            CoachPromptIndex.Terms originalTerms = first.termsFor(original);
            assertThat(originalTerms.categories()).contains("reason");
            assertThat(originalTerms.tokens()).contains("pottery");

            clock.when(Instant::now).thenReturn(cacheHit);
            assertThat(promptService.activePromptIndex()).isSameAs(first);
            assertThat(first.termsFor(original)).isSameAs(originalTerms);
            assertThat(suggester.suggestPromptIds(initial.get(0), "pottery", Set.of("reason")))
                    .containsExactly("changed", "removed");
            verify(promptRepository).findAllByActiveTrueOrderByDisplayOrderAsc();

            clock.when(Instant::now).thenReturn(expiresAt);
            PromptDto updated = suggester.requirePrompt("changed");
            CoachPromptIndex refreshed = promptService.activePromptIndex();
            assertThat(refreshed).isNotSameAs(first);
            assertThat(refreshed.prompts()).isSameAs(promptService.findAll());
            assertThat(updated.questionEn()).isEqualTo("music");
            assertThat(refreshed.termsFor(updated).categories()).doesNotContain("reason");
            assertThat(refreshed.termsFor(updated).tokens()).doesNotContain("pottery");
            assertThat(suggester.suggestPromptIds(initial.get(0), "pottery", Set.of("reason")))
                    .containsExactly("added", "changed");
            assertThatThrownBy(() -> suggester.requirePrompt("removed"))
                    .isInstanceOf(IllegalArgumentException.class).hasMessage("Prompt not found");
            assertThat(first.requirePrompt("changed")).isSameAs(original);
            assertThat(first.requirePrompt("removed").id()).isEqualTo("removed");
            verify(promptRepository, times(2)).findAllByActiveTrueOrderByDisplayOrderAsc();
        }
    }

    @Test
    void emptyActiveSnapshotStillSupportsDiaryAndPreservesValidationErrors() {
        CoachPromptSuggester suggester = new CoachPromptSuggester(promptService);
        assertThatThrownBy(() -> suggester.requirePrompt("   "))
                .isInstanceOf(IllegalArgumentException.class).hasMessage("promptId is required");
        PromptDto diary = suggester.requirePrompt(" diary-free-writing ");
        assertThat(diary.id()).isEqualTo("diary-free-writing");
        verifyNoInteractions(promptRepository);
        assertThat(suggester.suggestPromptIds(diary, "", Set.of())).isEmpty();
        assertThatThrownBy(() -> suggester.requirePrompt("unknown"))
                .isInstanceOf(IllegalArgumentException.class).hasMessage("Prompt not found");
        verify(promptRepository).findAllByActiveTrueOrderByDisplayOrderAsc();
    }

    private static PromptEntity prompt(String id, String question) {
        return new PromptEntity(id, "Topic", "A", question, "", "", 1, true);
    }

    @Test
    void recommendDailyPrompts_delegatesToRecommendationService() {
        DailyPromptRecommendationDto expected = new DailyPromptRecommendationDto(
                "2026-04-21",
                DailyDifficultyDto.A,
                "NEW",
                false,
                null,
                List.of(),
                List.of()
        );

        when(todayQuestionRecommendationService.recommend(DailyDifficultyDto.A, null, null, List.of()))
                .thenReturn(expected);

        DailyPromptRecommendationDto recommendation = promptService.recommendDailyPrompts(DailyDifficultyDto.A);

        assertThat(recommendation).isSameAs(expected);
    }

    @Test
    void recommendDailyPrompts_withExcludedIds_delegatesToRecommendationService() {
        DailyPromptRecommendationDto expected = new DailyPromptRecommendationDto(
                "2026-04-21",
                DailyDifficultyDto.A,
                "STEADY",
                false,
                null,
                List.of(),
                List.of()
        );

        when(todayQuestionRecommendationService.recommend(
                DailyDifficultyDto.A,
                5L,
                "guest-1",
                List.of("prompt-a-1", "prompt-a-2")
        )).thenReturn(expected);

        DailyPromptRecommendationDto recommendation = promptService.recommendDailyPrompts(
                DailyDifficultyDto.A,
                5L,
                "guest-1",
                List.of("prompt-a-1", "prompt-a-2")
        );

        assertThat(recommendation).isSameAs(expected);
    }

    @Test
    void recordDailyPromptClick_delegatesToRecommendationService() {
        promptService.recordDailyPromptClick("prompt-a-1", 3L, null);

        verify(todayQuestionRecommendationService).recordClick("prompt-a-1", 3L, null);
    }
}
