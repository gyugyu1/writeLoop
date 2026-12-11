package com.writeloop.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.persistence.NowInEnglishEntryRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
class NowInEnglishEvidenceStore {
    private final NowInEnglishEntryRepository entries;
    private final ObjectMapper mapper;
    private final LearningObservationWriter observations;

    @Transactional
    public void record(long user, String entryId, String original, LearningEvidence evidence) {
        var entry = entries.lockForEvidence(user, entryId).orElse(null);
        if (entry == null || entry.getPolishedFromEntryId() != null || entry.getLearningEvidenceJson() != null
                || !original.equals(entry.getText())) return;
        try {
            entry.setLearningEvidenceJson(mapper.writeValueAsString(evidence));
        } catch (JsonProcessingException failure) {
            throw new IllegalStateException("Could not serialize Now-in-English evidence", failure);
        }
        observations.committed(user, LearningSource.NOW, entry.getId());
    }
}
