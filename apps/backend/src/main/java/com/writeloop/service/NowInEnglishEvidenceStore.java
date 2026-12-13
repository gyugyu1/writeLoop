package com.writeloop.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.NowInEnglishCoachFeedbackResponseDto;
import com.writeloop.persistence.NowInEnglishEntryRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
@RequiredArgsConstructor
class NowInEnglishEvidenceStore {
    private final NowInEnglishEntryRepository entries;
    private final ObjectMapper mapper;
    private final LearningObservationWriter observations;
    private final TransactionTemplate transactions;

    public void record(long user, String entryId, NowInEnglishCoachFeedbackResponseDto feedback, LearningEvidence evidence) {
        Long observedId = transactions.execute(tx -> {
            var entry = entries.lockForUpdate(user, entryId).orElse(null);
            if (entry == null || !feedback.originalText().equals(entry.getText())) return null;
            try {
                entry.setCoachFeedbackJson(mapper.writeValueAsString(feedback));
                if (evidence == null || entry.getPolishedFromEntryId() != null || entry.getLearningEvidenceJson() != null)
                    return null;
                entry.setLearningEvidenceJson(mapper.writeValueAsString(evidence));
                return entry.getId();
            } catch (JsonProcessingException failure) {
                throw new IllegalStateException("Could not serialize Now-in-English feedback", failure);
            }
        });
        if (observedId != null) observations.committed(user, LearningSource.NOW, observedId);
    }
}
