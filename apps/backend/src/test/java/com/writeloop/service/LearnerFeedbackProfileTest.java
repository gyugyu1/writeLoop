package com.writeloop.service;

import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.jdbc.core.ResultSetExtractor;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class LearnerFeedbackProfileTest {
    @Test
    void guestsSkipTheReaderAndSignedInRequestsUseTheirOwnProfileOnce() {
        var reader = mock(LearningGrowthReader.class);
        var engine = mock(FeedbackLlmEngine.class);
        var client = new LlmFeedbackClient(engine, reader);
        client.review(null, "I walk.", List.of(), 1, null, null);
        verifyNoInteractions(reader);
        verify(engine).review(null, "I walk.", List.of(), 1, null, null);

        var profile = new LearnerFeedbackProfile(List.of(LearningTag.ARTICLE), List.of(), "STEADY");
        when(reader.readFeedbackProfile(eq(7L), any(Instant.class))).thenReturn(Optional.of(profile));
        client.review(null, "I run.", List.of(), 1, null, 7L);
        verify(reader).readFeedbackProfile(eq(7L), any(Instant.class));
        verify(engine).review(null, "I run.", List.of(), 1, null, profile);
        verifyNoMoreInteractions(engine, reader);
    }

    @Test
    void aFailedReadStillDispatchesOrdinaryFeedbackOnceWithoutReplaying() {
        var jdbc = mock(NamedParameterJdbcTemplate.class);
        when(jdbc.query(anyString(), anyMap(), any(ResultSetExtractor.class)))
                .thenThrow(new DataAccessResourceFailureException("test read failed"));
        var writer = mock(LearningObservationWriter.class);
        var reader = new LearningGrowthReader(null, jdbc, writer);
        var engine = mock(FeedbackLlmEngine.class);
        new LlmFeedbackClient(engine, reader).review(null, "I walk.", List.of(), 1, null, 7L);
        verify(engine).review(null, "I walk.", List.of(), 1, null, null);
        verifyNoMoreInteractions(engine);
        verifyNoInteractions(writer);
    }
}
