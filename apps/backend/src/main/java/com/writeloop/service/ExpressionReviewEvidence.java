package com.writeloop.service;

import com.writeloop.dto.*;
import com.writeloop.persistence.SavedExpressionEntity;
import com.writeloop.service.SavedExpressionReviewScheduler.Rating;
import com.writeloop.util.UsedExpressionSanitizer;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;

final class ExpressionReviewEvidence {
    final String key;
    private final ReviewContext context;
    private final List<ExpressionPracticeMatcher> clues = new ArrayList<>();
    private final Set<String> examples = new HashSet<>();
    private final Set<String> resolvedHints = new HashSet<>();

    ExpressionReviewEvidence(String key, ReviewContext context) {
        this.key = key;
        this.context = context;
    }

    static ExpressionReviewEvidence question(Long attemptId, ReviewContext context, List<PromptHintDto> hints,
                                             String previousAnswer, FeedbackCoachMoveDto goal) {
        var evidence = new ExpressionReviewEvidence(attemptId.toString(), context);
        evidence.clue(previousAnswer);
        if (goal != null) {
            evidence.clue(goal.skeletonEn());
            evidence.clue(goal.instruction());
            evidence.example(goal.after());
            goal.suggestedPhrases().forEach(p -> evidence.clue(p.phrase()));
            goal.languageCorrections().forEach(c -> evidence.clue(c.after()));
        }
        for (var hint : hints) {
            boolean revealed = evidence.revealed(hint.id());
            for (var item : hint.items()) {
                boolean itemRevealed = evidence.revealed(item.id());
                evidence.knownExample(item.exampleEn());
                if (revealed || itemRevealed) {
                    evidence.clue(item.content());
                    evidence.clue(item.exampleEn());
                }
            }
        }
        return evidence;
    }

    static ExpressionReviewEvidence diary(String key, ReviewContext context, String previousText, DiaryFeedbackResponseDto prior) {
        var evidence = new ExpressionReviewEvidence(key, context);
        evidence.clue(previousText);
        if (prior != null) {
            evidence.clue(prior.nextDiaryMission().starterEn());
            evidence.clue(prior.nextDiaryMission().instructionKo());
            evidence.example(prior.modelDiary());
            evidence.example(prior.correctedDiary());
            prior.rewriteIdeas().forEach(i -> evidence.example(i.exampleEn()));
            prior.diaryExpressions().forEach(e -> {
                evidence.clue(e.expression());
                evidence.example(e.exampleEn());
            });
        }
        return evidence;
    }

    static ExpressionReviewEvidence npc(NpcMissionDto session, ReviewContext context) {
        // (session_id, turn_no) is the persisted user turn's unique key, including for legacy requests.
        int turn = session.turns().getLast().turnNo() + 1;
        var evidence = new ExpressionReviewEvidence(session.sessionId() + ":" + turn, context);
        session.targetExpressions().forEach(evidence::clue);
        session.suggestedPhrases().forEach(evidence::clue);
        for (var message : session.turns()) {
            if (message.suggestedExpression() != null) {
                evidence.clue(message.suggestedExpression().expression());
                evidence.example(message.suggestedExpression().exampleEn());
            }
        }
        if (session.laroopChance() != null) {
            session.laroopChance().frames().forEach(h -> evidence.clue(h.phrase()));
            session.laroopChance().phrases().forEach(h -> evidence.clue(h.phrase()));
        }
        return evidence;
    }

    static ExpressionReviewEvidence now(String id, String body, String previous, ReviewContext context) {
        try {
            var digest = MessageDigest.getInstance("SHA-256").digest(body.getBytes(StandardCharsets.UTF_8));
            var evidence = new ExpressionReviewEvidence(id + ":" + HexFormat.of().formatHex(digest), context);
            evidence.clue(previous);
            return evidence;
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private boolean revealed(String id) {
        if (context == null || !context.revealedHintIds().contains(id)) return false;
        resolvedHints.add(id);
        return true;
    }

    private void clue(String text) {
        if (text != null && !text.isBlank()) clues.add(new ExpressionPracticeMatcher(text));
    }

    private void example(String text) {
        knownExample(text);
        clue(text);
    }

    private void knownExample(String text) {
        if (text != null && !text.isBlank()) examples.add(NpcLearningContext.words(text));
    }

    Rating rating(SavedExpressionEntity row, String normalizedBody, Set<Long> ownedIds) {
        String display = UsedExpressionSanitizer.displayExpression(row.getExpression(), row.getSourceType());
        boolean prefilled = context != null && context.prefilledExpressionIds().contains(row.getId());
        if ((prefilled && normalizedBody.equals(NpcLearningContext.words(display))) || examples.contains(normalizedBody)
                || (row.getExampleEn() != null && normalizedBody.equals(NpcLearningContext.words(row.getExampleEn())))) return null;
        if (context == null || !Integer.valueOf(1).equals(context.version()) || prefilled
                || !ownedIds.containsAll(context.prefilledExpressionIds()) || !ownedIds.containsAll(context.revealedExpressionIds())
                || !resolvedHints.containsAll(context.revealedHintIds()) || context.revealedExpressionIds().contains(row.getId())
                || clues.stream().anyMatch(c -> c.matchingSnippet(display) != null)) return Rating.HARD;
        return Rating.GOOD;
    }
}
