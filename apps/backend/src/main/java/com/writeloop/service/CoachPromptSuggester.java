package com.writeloop.service;

import com.writeloop.dto.PromptDto;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

import static com.writeloop.service.CoachTextMatcher.tokenize;

@Service
@RequiredArgsConstructor
class CoachPromptSuggester {

    private static final String DIARY_FREE_WRITING_PROMPT_ID = "diary-free-writing";

    private static final PromptDto DIARY_PROMPT = new PromptDto(
            DIARY_FREE_WRITING_PROMPT_ID,
            "Diary - Free Writing",
            "FREE",
            "Write a short English diary entry about your day.",
            "오늘 하루를 짧은 영어 일기로 남겨 보세요.",
            "Focus on one small moment, how you felt, and what happened next."
    );
    private static final CoachPromptIndex.Terms DIARY_TERMS = CoachPromptIndex.Terms.from(DIARY_PROMPT);
    private static final PromptDto NOW_IN_ENGLISH_PROMPT = new PromptDto(
            "now-in-english-free-writing",
            "Now in English - Free Writing",
            "FREE",
            "Write one line in English about what is on your mind right now.",
            "지금 떠오른 생각을 영어로 한 줄 써 보세요.",
            "Describe a thought, feeling, or detail you notice right now."
    );
    private static final CoachPromptIndex.Terms NOW_IN_ENGLISH_TERMS = CoachPromptIndex.Terms.from(NOW_IN_ENGLISH_PROMPT);

    private final PromptService promptService;

    PromptDto requirePrompt(String promptId) {
        String normalizedPromptId = promptId == null ? "" : promptId.trim();
        if (normalizedPromptId.isEmpty()) {
            throw new IllegalArgumentException("promptId is required");
        }
        if (DIARY_FREE_WRITING_PROMPT_ID.equals(normalizedPromptId)) {
            return DIARY_PROMPT;
        }
        if (NOW_IN_ENGLISH_PROMPT.id().equals(normalizedPromptId)) {
            return NOW_IN_ENGLISH_PROMPT;
        }

        return promptService.activePromptIndex().requirePrompt(normalizedPromptId);
    }

    private static CoachPromptIndex.Terms termsFor(PromptDto prompt, CoachPromptIndex index) {
        if (prompt == DIARY_PROMPT) return DIARY_TERMS;
        if (prompt == NOW_IN_ENGLISH_PROMPT) return NOW_IN_ENGLISH_TERMS;
        return index.termsFor(prompt);
    }

    List<String> suggestPromptIds(PromptDto currentPrompt, String answer, Set<String> usedCategories) {
        CoachPromptIndex index = promptService.activePromptIndex();
        List<PromptDto> prompts = index.prompts();
        List<ScoredPrompt> scoredPrompts = new ArrayList<>();

        CoachPromptIndex.Terms current = termsFor(currentPrompt, index);
        Set<String> currentCategories = new LinkedHashSet<>(current.categories());
        currentCategories.addAll(usedCategories);
        Set<String> answerTokens = tokenize(answer);

        for (int i = 0; i < prompts.size(); i++) {
            PromptDto prompt = prompts.get(i);
            if (prompt.id().equals(currentPrompt.id())) {
                continue;
            }

            CoachPromptIndex.Terms candidate = index.termsFor(prompt);
            TopicMatch topicMatch = matchPromptTopics(
                    current.topicCategory(),
                    current.topicDetail(),
                    candidate.topicCategory(),
                    candidate.topicDetail()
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

            for (String category : candidate.categories()) {
                if (currentCategories.contains(category)) {
                    score += 5;
                }
            }

            for (String token : candidate.tokens()) {
                if (answerTokens.contains(token)) {
                    score += 2;
                }
                if (current.tokens().contains(token)) {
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
