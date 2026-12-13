package com.writeloop.service;

import com.writeloop.dto.DailyDifficultyDto;
import com.writeloop.dto.DailyPromptRecommendationDto;
import com.writeloop.dto.FeaturedDailyPromptDto;
import com.writeloop.dto.PromptHintDto;
import com.writeloop.dto.PromptDto;
import com.writeloop.exception.ApiException;
import com.writeloop.persistence.PromptEntity;
import com.writeloop.persistence.PromptHintEntity;
import com.writeloop.persistence.PromptHintItemEntity;
import com.writeloop.persistence.PromptHintItemRepository;
import com.writeloop.persistence.PromptHintRepository;
import com.writeloop.persistence.PromptRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class PromptService {

    private static final Duration ACTIVE_PROMPTS_CACHE_TTL = Duration.ofSeconds(60);

    private final PromptRepository promptRepository;
    private final PromptHintRepository promptHintRepository;
    private final PromptHintItemRepository promptHintItemRepository;
    private final PromptCoachProfileSupport promptCoachProfileSupport;
    private final PromptHintItemSupport promptHintItemSupport;
    private final PromptTaskMetaSupport promptTaskMetaSupport;
    private final TodayQuestionRecommendationService todayQuestionRecommendationService;

    private volatile List<PromptDto> cachedActivePrompts;
    private volatile Instant cachedActivePromptsExpiresAt = Instant.EPOCH;

    public List<PromptDto> findAll() {
        Instant now = Instant.now();
        List<PromptDto> cachedPrompts = cachedActivePrompts;
        if (cachedPrompts != null && now.isBefore(cachedActivePromptsExpiresAt)) {
            return cachedPrompts;
        }

        synchronized (this) {
            now = Instant.now();
            cachedPrompts = cachedActivePrompts;
            if (cachedPrompts != null && now.isBefore(cachedActivePromptsExpiresAt)) {
                return cachedPrompts;
            }

            List<PromptDto> nextPrompts = promptRepository.findAllByActiveTrueOrderByDisplayOrderAsc().stream()
                    .map(this::toDto)
                    .toList();
            cachedActivePrompts = nextPrompts;
            cachedActivePromptsExpiresAt = now.plus(ACTIVE_PROMPTS_CACHE_TTL);
            return nextPrompts;
        }
    }

    public PromptDto findById(String promptId) {
        return promptRepository.findByIdWithCoachProfile(promptId)
                .filter(prompt -> Boolean.TRUE.equals(prompt.getActive()))
                .map(this::toDto)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "PROMPT_NOT_FOUND", "질문을 찾지 못했어요."));
    }

    public DailyPromptRecommendationDto recommendDailyPrompts(DailyDifficultyDto difficulty) {
        return recommendDailyPrompts(difficulty, null, null);
    }

    public DailyPromptRecommendationDto recommendDailyPrompts(
            DailyDifficultyDto difficulty,
            Long currentUserId,
            String guestId
    ) {
        return recommendDailyPrompts(difficulty, currentUserId, guestId, List.of());
    }

    public DailyPromptRecommendationDto recommendDailyPrompts(
            DailyDifficultyDto difficulty,
            Long currentUserId,
            String guestId,
            List<String> excludePromptIds
    ) {
        return todayQuestionRecommendationService.recommend(difficulty, currentUserId, guestId, excludePromptIds);
    }

    public FeaturedDailyPromptDto recommendFeaturedDailyPrompt(
            DailyDifficultyDto difficulty,
            Long currentUserId,
            String guestId
    ) {
        return todayQuestionRecommendationService.recommendFeatured(difficulty, currentUserId, guestId);
    }

    public FeaturedDailyPromptDto recommendFeaturedDailyPrompt(
            DailyDifficultyDto difficulty, Long currentUserId, String guestId, String weakTag
    ) {
        return todayQuestionRecommendationService.recommendFeatured(difficulty, currentUserId, guestId, weakTag);
    }

    public void recordDailyPromptClick(String promptId, Long currentUserId, String guestId) {
        todayQuestionRecommendationService.recordClick(promptId, currentUserId, guestId);
    }

    public void recordDailyPromptStart(String promptId, Long currentUserId, String guestId, String sessionId) {
        todayQuestionRecommendationService.recordStart(promptId, currentUserId, guestId, sessionId);
    }

    public void recordDailyPromptComplete(String promptId, Long currentUserId, String guestId, String sessionId) {
        todayQuestionRecommendationService.recordComplete(promptId, currentUserId, guestId, sessionId);
    }

    public List<PromptHintDto> findHintsByPromptId(String promptId) {
        List<PromptHintEntity> hints = promptHintRepository.findAllByPromptIdAndActiveTrueOrderByDisplayOrderAsc(promptId);
        Map<String, List<PromptHintItemEntity>> itemsByHintId = loadHintItems(hints);

        return hints.stream()
                .map(hint -> toHintDto(hint, itemsByHintId.get(hint.getId())))
                .toList();
    }

    private PromptDto toDto(PromptEntity prompt) {
        return new PromptDto(
                prompt.getId(),
                prompt.getTopic(),
                prompt.getTopicCategory(),
                prompt.getTopicDetail(),
                prompt.getDifficulty(),
                prompt.getQuestionEn(),
                prompt.getQuestionKo(),
                prompt.getTip(),
                promptCoachProfileSupport.toDto(prompt),
                promptTaskMetaSupport.toDto(prompt)
        );
    }

    private PromptHintDto toHintDto(PromptHintEntity hint, List<PromptHintItemEntity> persistedItems) {
        var resolvedItems = promptHintItemSupport.resolveItems(persistedItems);
        return new PromptHintDto(
                hint.getId(),
                hint.getPromptId(),
                hint.getHintType(),
                promptHintItemSupport.resolveTitle(hint),
                hint.getDisplayOrder(),
                resolvedItems
        );
    }

    private Map<String, List<PromptHintItemEntity>> loadHintItems(List<PromptHintEntity> hints) {
        if (hints.isEmpty()) {
            return Map.of();
        }

        List<String> hintIds = hints.stream()
                .map(PromptHintEntity::getId)
                .toList();

        Map<String, List<PromptHintItemEntity>> itemsByHintId = new LinkedHashMap<>();
        for (PromptHintItemEntity item : promptHintItemRepository.findAllByHintIdInAndActiveTrueOrderByDisplayOrderAsc(hintIds)) {
            itemsByHintId.computeIfAbsent(item.getHintId(), ignored -> new ArrayList<>())
                    .add(item);
        }
        return itemsByHintId;
    }
}
