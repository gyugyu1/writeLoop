package com.writeloop.service;

import java.time.temporal.ChronoUnit;
import java.util.HashSet;
import java.util.function.Supplier;
import com.writeloop.dto.SavedExpressionPracticeDto;
import com.writeloop.dto.SavedExpressionPracticeDto.Match;
import com.writeloop.persistence.ExpressionPracticeSource;
import com.writeloop.persistence.SavedExpressionRepository;
import static com.writeloop.util.UsedExpressionSanitizer.displayExpression;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;

@Service
@Slf4j
public class SavedExpressionPracticeService {
    private final SavedExpressionRepository expressions;
    private final LoopPointService points;
    private final TransactionTemplate historyTransaction;
    private final SavedExpressionReviewStore reviews;

    public SavedExpressionPracticeService(SavedExpressionRepository expressions, LoopPointService points,
                                          PlatformTransactionManager transactionManager, SavedExpressionReviewStore reviews) {
        this.reviews = reviews;
        this.expressions = expressions;
        this.points = points;
        historyTransaction = new TransactionTemplate(transactionManager);
        historyTransaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    public SavedExpressionPracticeDto record(Long userId, ExpressionPracticeSource source, String text) {
        return record(userId, source, text, null);
    }

    SavedExpressionPracticeDto record(Long userId, ExpressionPracticeSource source, String text,
                                      Supplier<ExpressionReviewEvidence> evidence) {
        if (userId == null || text == null || text.isBlank()) return null;
        try {
            var matcher = new ExpressionPracticeMatcher(text);
            var snippets = new LinkedHashMap<Long, String>();
            var owned = new HashSet<Long>();
            for (var candidate : expressions.findCandidatesByUserId(userId)) {
                owned.add(candidate.getId());
                String phrase = displayExpression(candidate.getExpression(), candidate.getSourceType());
                String snippet = matcher.matchingSnippet(phrase);
                if (snippet != null) snippets.put(candidate.getId(), snippet);
            }
            if (snippets.isEmpty()) return null;

            if (evidence != null) {
                try {
                    historyTransaction.executeWithoutResult(tx -> {
                        var rows = expressions.findByUserIdAndIdInOrderById(userId, snippets.keySet());
                        var proof = evidence.get();
                        var at = points.currentInstant().truncatedTo(ChronoUnit.MICROS);
                        String body = NpcLearningContext.words(text);
                        for (var row : rows) reviews.record(row, source.name(), proof.key, at, proof.rating(row, body, owned));
                    });
                } catch (RuntimeException failure) {
                    log.warn("FSRS skipped for user {} in {} ({})", userId, source, failure.getClass().getSimpleName());
                }
            }
            List<Match> matches = historyTransaction.execute(tx -> {
                var rows = expressions.findByUserIdAndIdInOrderById(userId, snippets.keySet());
                var now = points.currentInstant();
                var recorded = new ArrayList<Match>();
                for (var row : rows) {
                    if (row.getLastPracticedAt() != null) {
                        var previousWeek = WeeklyGrowthLetterService.monday(LoopPointService.seoulDate(row.getLastPracticedAt()));
                        if (!previousWeek.equals(WeeklyGrowthLetterService.monday(LoopPointService.seoulDate(now)))) {
                            var previousSource = row.getLastPracticedSourceType();
                            expressions.preservePracticeWeek(row.getId(), previousWeek,
                                    previousSource == null ? null : previousSource.name(), row.getLastPracticedSnippet());
                        }
                    }
                    row.recordPractice(source, now, snippets.get(row.getId()));
                    recorded.add(new Match(row.getId(), displayExpression(row.getExpression(), row.getSourceType())));
                }
                return recorded;
            });
            if (matches.isEmpty()) return null;
            var reward = source == ExpressionPracticeSource.NPC_MISSION ? null
                    : points.earnSavedExpressionPractice(userId);
            return new SavedExpressionPracticeDto(matches, reward);
        } catch (RuntimeException failure) {
            log.warn("Saved expression practice skipped for user {} in {} ({})", userId, source,
                    failure.getClass().getSimpleName());
            return null;
        }
    }
}
