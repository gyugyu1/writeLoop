package com.writeloop.service;

import com.writeloop.dto.PromptDto;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

import static com.writeloop.service.CoachTextMatcher.inferCategories;
import static com.writeloop.service.CoachTextMatcher.tokenize;

@Service
@RequiredArgsConstructor
class CoachPromptSuggester {

    private static final String DIARY_FREE_WRITING_PROMPT_ID = "diary-free-writing";

    private final PromptService promptService;

    PromptDto requirePrompt(String promptId) {
        String normalizedPromptId = promptId == null ? "" : promptId.trim();
        if (normalizedPromptId.isEmpty()) {
            throw new IllegalArgumentException("promptId is required");
        }
        if (DIARY_FREE_WRITING_PROMPT_ID.equals(normalizedPromptId)) {
            return new PromptDto(
                    DIARY_FREE_WRITING_PROMPT_ID,
                    "Diary - Free Writing",
                    "FREE",
                    "Write a short English diary entry about your day.",
                    "오늘 하루를 짧은 영어 일기로 남겨 보세요.",
                    "Focus on one small moment, how you felt, and what happened next."
            );
        }

        return promptService.findAll().stream()
                .filter(prompt -> prompt.id().equals(normalizedPromptId))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("Prompt not found"));
    }

    List<String> suggestPromptIds(PromptDto currentPrompt, String answer, Set<String> usedCategories) {
        List<PromptDto> prompts = promptService.findAll();
        List<ScoredPrompt> scoredPrompts = new ArrayList<>();

        Set<String> currentCategories = new LinkedHashSet<>(inferCategories(
                currentPrompt.questionEn() + " " + currentPrompt.questionKo() + " " + currentPrompt.tip() + " " + currentPrompt.topic()
        ));
        currentCategories.addAll(usedCategories);
        String currentTopicCategory = normalizePromptTopicKey(currentPrompt.topicCategory());
        String currentTopicDetail = normalizePromptTopicKey(currentPrompt.topicDetail());

        Set<String> answerTokens = tokenize(answer);
        Set<String> currentTokens = tokenize(
                currentPrompt.topic() + " " + currentPrompt.questionEn() + " " + currentPrompt.questionKo() + " " + currentPrompt.tip()
        );

        for (int i = 0; i < prompts.size(); i++) {
            PromptDto prompt = prompts.get(i);
            if (prompt.id().equals(currentPrompt.id())) {
                continue;
            }

            TopicMatch topicMatch = matchPromptTopics(
                    currentTopicCategory,
                    currentTopicDetail,
                    normalizePromptTopicKey(prompt.topicCategory()),
                    normalizePromptTopicKey(prompt.topicDetail())
            );
            int score = 0;
            if (prompt.difficulty().equalsIgnoreCase(currentPrompt.difficulty())) {
                score += 4;
            }
            if (topicMatch.sameTopicDetail()) {
                score += 12;
            } else if (topicMatch.sameCategory()) {
                score += 7;
            }

            Set<String> promptCategories = inferCategories(
                    prompt.questionEn() + " " + prompt.questionKo() + " " + prompt.tip() + " " + prompt.topic()
            );
            for (String category : promptCategories) {
                if (currentCategories.contains(category)) {
                    score += 5;
                }
            }

            Set<String> promptTokens = tokenize(
                    prompt.topic() + " " + prompt.questionEn() + " " + prompt.questionKo() + " " + prompt.tip()
            );
            for (String token : promptTokens) {
                if (answerTokens.contains(token)) {
                    score += 2;
                }
                if (currentTokens.contains(token)) {
                    score += 1;
                }
            }

            if (score > 0) {
                scoredPrompts.add(new ScoredPrompt(
                        prompt.id(),
                        score,
                        i,
                        topicMatch.sameTopicDetail(),
                        topicMatch.sameCategory(),
                        prompt.difficulty().equalsIgnoreCase(currentPrompt.difficulty())
                ));
            }
        }

        scoredPrompts.sort((left, right) -> {
            int leftPriority = left.score()
                    + (left.sameTopicDetail() ? 1_000 : 0)
                    + (left.sameCategory() ? 100 : 0)
                    + (left.sameDifficulty() ? 10 : 0);
            int rightPriority = right.score()
                    + (right.sameTopicDetail() ? 1_000 : 0)
                    + (right.sameCategory() ? 100 : 0)
                    + (right.sameDifficulty() ? 10 : 0);
            if (rightPriority != leftPriority) {
                return Integer.compare(rightPriority, leftPriority);
            }
            return Integer.compare(left.order(), right.order());
        });

        List<String> suggested = new ArrayList<>();
        List<ScoredPrompt> sameTopicDetailPrompts = scoredPrompts.stream()
                .filter(ScoredPrompt::sameTopicDetail)
                .toList();
        List<ScoredPrompt> sameCategoryPrompts = scoredPrompts.stream()
                .filter(prompt -> prompt.sameCategory() && !prompt.sameTopicDetail())
                .toList();
        List<ScoredPrompt> otherPrompts = scoredPrompts.stream()
                .filter(prompt -> !prompt.sameCategory())
                .toList();

        addFirstSuggestedPrompt(suggested, sameTopicDetailPrompts);
        addFirstSuggestedPrompt(suggested, sameCategoryPrompts);
        addSuggestedPrompts(suggested, sameTopicDetailPrompts);
        addSuggestedPrompts(suggested, sameCategoryPrompts);
        addSuggestedPrompts(suggested, otherPrompts);

        if (suggested.size() < 3) {
            for (PromptDto prompt : prompts) {
                if (!prompt.id().equals(currentPrompt.id()) && !suggested.contains(prompt.id())) {
                    suggested.add(prompt.id());
                }
                if (suggested.size() >= 3) {
                    break;
                }
            }
        }

        return suggested;
    }

    private void addFirstSuggestedPrompt(List<String> suggested, List<ScoredPrompt> candidates) {
        if (suggested.size() >= 3 || candidates.isEmpty()) {
            return;
        }

        ScoredPrompt candidate = candidates.get(0);
        if (!suggested.contains(candidate.promptId())) {
            suggested.add(candidate.promptId());
        }
    }

    private void addSuggestedPrompts(List<String> suggested, List<ScoredPrompt> candidates) {
        if (suggested.size() >= 3) {
            return;
        }

        for (ScoredPrompt candidate : candidates) {
            if (!suggested.contains(candidate.promptId())) {
                suggested.add(candidate.promptId());
            }
            if (suggested.size() >= 3) {
                return;
            }
        }
    }

    private String normalizePromptTopicKey(String value) {
        if (value == null) {
            return "";
        }
        return value.trim().toUpperCase(Locale.ROOT);
    }

    private TopicMatch matchPromptTopics(
            String currentCategory,
            String currentDetail,
            String candidateCategory,
            String candidateDetail
    ) {
        if (currentCategory.isBlank() || candidateCategory.isBlank()) {
            return new TopicMatch(false, false);
        }

        boolean sameCategory = currentCategory.equals(candidateCategory);
        boolean sameTopicDetail = sameCategory
                && !currentDetail.isBlank()
                && !candidateDetail.isBlank()
                && currentDetail.equals(candidateDetail);
        return new TopicMatch(sameCategory, sameTopicDetail);
    }

    private record TopicMatch(boolean sameCategory, boolean sameTopicDetail) {
    }

    private record ScoredPrompt(
            String promptId,
            int score,
            int order,
            boolean sameTopicDetail,
            boolean sameCategory,
            boolean sameDifficulty
    ) {
    }
}
