package com.writeloop.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.CoachExpressionUsageDto;
import com.writeloop.dto.CoachHelpRequestDto;
import com.writeloop.dto.CoachUsageCheckRequestDto;
import com.writeloop.dto.PromptDto;
import com.writeloop.persistence.AttemptType;
import com.writeloop.persistence.CoachInteractionEntity;
import com.writeloop.persistence.CoachInteractionRepository;
import com.writeloop.service.CoachService.CoachHelpBuildResult;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

import static com.writeloop.service.CoachTextMatcher.blankToNull;

@Service
@RequiredArgsConstructor
class CoachInteractionStore {

    private final CoachInteractionRepository coachInteractionRepository;
    private final ObjectMapper objectMapper;

    String persistCoachInteraction(
            CoachHelpRequestDto request,
            PromptDto prompt,
            Long currentUserId,
            String httpSessionId,
            CoachQueryAnalyzer.CoachQueryAnalysis analysis,
            CoachQueryAnalyzer.MeaningLookupSpec effectiveLookupSpec,
            String answerSnapshot,
            CoachHelpBuildResult buildResult
    ) {
        String interactionId = UUID.randomUUID().toString();
        String analysisPayloadJson = writeJson(buildAnalysisPayload(analysis, effectiveLookupSpec));
        String expressionsJson = writeJson(buildResult.expressions());
        String meaningFamily = effectiveLookupSpec == null ? null : effectiveLookupSpec.frame().family().name();
        AttemptType attemptContextType = normalizeAttemptContextType(request.attemptType());

        CoachInteractionEntity interaction = new CoachInteractionEntity(
                interactionId,
                currentUserId,
                blankToNull(httpSessionId),
                blankToNull(request.sessionId()),
                attemptContextType,
                prompt.id(),
                prompt.topic(),
                prompt.difficulty(),
                prompt.questionEn(),
                prompt.questionKo(),
                prompt.tip(),
                request.question().trim(),
                analysis.normalizedQuestion(),
                blankToNull(answerSnapshot),
                analysis.queryMode().name(),
                meaningFamily,
                analysisPayloadJson,
                buildResult.coachReply(),
                expressionsJson,
                buildResult.responseSource(),
                blankToNull(buildResult.responseModel())
        );

        coachInteractionRepository.save(interaction);
        return interactionId;
    }

    private Map<String, Object> buildAnalysisPayload(
            CoachQueryAnalyzer.CoachQueryAnalysis analysis,
            CoachQueryAnalyzer.MeaningLookupSpec effectiveLookupSpec
    ) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("rawQuestion", analysis.rawQuestion());
        payload.put("normalizedQuestion", analysis.normalizedQuestion());
        payload.put("intents", analysis.intentKeys());

        CoachQueryAnalyzer.MeaningLookupSpec lookupSpec = effectiveLookupSpec != null
                ? effectiveLookupSpec
                : analysis.lookup().orElse(null);
        if (lookupSpec == null) {
            payload.put("queryMode", analysis.queryMode().name());
            payload.put("lookupCue", analysis.detection().cue());
            return payload;
        }

        payload.put("queryMode", lookupSpec.detection().mode().name());
        payload.put("lookupCue", lookupSpec.detection().cue());
        payload.put("meaningFamily", lookupSpec.frame().family().name());
        payload.put("surfaceMeaning", lookupSpec.frame().surfaceMeaning());
        payload.put("sourceSlots", lookupSpec.frame().sourceSlots());
        payload.put("translations", lookupSpec.translations());
        return payload;
    }

    void updateCoachInteractionUsage(
            CoachUsageCheckRequestDto request,
            List<CoachExpressionUsageDto> usedExpressions,
            List<CoachExpressionUsageDto> unusedExpressions,
            List<String> suggestedPromptIds,
            String coachReply,
            Long currentUserId,
            String httpSessionId,
            String verifiedAnswerSessionId
    ) {
        String interactionId = blankToNull(request.interactionId());
        if (interactionId == null) {
            return;
        }

        CoachInteractionEntity interaction = coachInteractionRepository.findByRequestId(interactionId)
                .orElse(null);
        if (interaction == null) {
            return;
        }

        if (interaction.getUserId() != null) {
            if (currentUserId == null || !interaction.getUserId().equals(currentUserId)) {
                return;
            }
        } else if (interaction.getHttpSessionId() != null
                && httpSessionId != null
                && !interaction.getHttpSessionId().equals(httpSessionId)) {
            return;
        }

        String safeAnswerSessionId = blankToNull(verifiedAnswerSessionId);
        if (safeAnswerSessionId == null) {
            safeAnswerSessionId = blankToNull(request.sessionId());
        }

        String existingAnswerSessionId = blankToNull(interaction.getAnswerSessionId());
        if (existingAnswerSessionId != null
                && safeAnswerSessionId != null
                && !existingAnswerSessionId.equals(safeAnswerSessionId)) {
            return;
        }

        Map<String, Object> usagePayload = new LinkedHashMap<>();
        usagePayload.put("promptId", request.promptId());
        usagePayload.put("coachReply", coachReply);
        usagePayload.put("usedExpressions", usedExpressions);
        usagePayload.put("unusedExpressions", unusedExpressions);
        usagePayload.put("suggestedPromptIds", suggestedPromptIds);

        interaction.updateUsage(
                safeAnswerSessionId,
                request.attemptNo(),
                writeJson(usedExpressions),
                writeJson(usagePayload)
        );
        coachInteractionRepository.save(interaction);
    }

    private AttemptType normalizeAttemptContextType(String attemptType) {
        if (attemptType == null || attemptType.isBlank()) {
            return null;
        }

        try {
            return AttemptType.valueOf(attemptType.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException exception) {
            return null;
        }
    }

    private String writeJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("Failed to serialize coach interaction payload", exception);
        }
    }
}
