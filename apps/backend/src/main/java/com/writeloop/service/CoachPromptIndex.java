package com.writeloop.service;

import com.writeloop.dto.PromptDto;

import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import static com.writeloop.service.CoachTextMatcher.inferCategories;
import static com.writeloop.service.CoachTextMatcher.tokenize;

final class CoachPromptIndex {

    private final List<PromptDto> prompts;
    private final Map<String, PromptDto> promptsById;
    private final Map<String, Terms> termsById;

    CoachPromptIndex(List<PromptDto> activePrompts) {
        prompts = List.copyOf(activePrompts);
        Map<String, PromptDto> byId = new HashMap<>();
        Map<String, Terms> terms = new HashMap<>();
        for (PromptDto prompt : prompts) {
            byId.put(prompt.id(), prompt);
            terms.put(prompt.id(), Terms.from(prompt));
        }
        promptsById = Map.copyOf(byId);
        termsById = Map.copyOf(terms);
    }

    List<PromptDto> prompts() {
        return prompts;
    }

    PromptDto requirePrompt(String id) {
        PromptDto prompt = promptsById.get(id);
        if (prompt == null) {
            throw new IllegalArgumentException("Prompt not found");
        }
        return prompt;
    }

    Terms termsFor(PromptDto prompt) {
        // 사용 검사 도중 캐시가 갱신되면 현재 답변의 기준은 처음 조회한 질문이다.
        if (promptsById.get(prompt.id()) != prompt) {
            return Terms.from(prompt);
        }
        return termsById.get(prompt.id());
    }

    record Terms(Set<String> categories, Set<String> tokens, String topicCategory, String topicDetail) {
        static Terms from(PromptDto prompt) {
            String question = prompt.questionEn() + " " + prompt.questionKo() + " " + prompt.tip();
            return new Terms(
                    Set.copyOf(inferCategories(question + " " + prompt.topic())),
                    Set.copyOf(tokenize(prompt.topic() + " " + question)),
                    normalizePromptTopicKey(prompt.topicCategory()),
                    normalizePromptTopicKey(prompt.topicDetail())
            );
        }

        private static String normalizePromptTopicKey(String value) {
            if (value == null) {
                return "";
            }
            return value.trim().toUpperCase(Locale.ROOT);
        }
    }
}
