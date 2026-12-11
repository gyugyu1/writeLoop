package com.writeloop.service;

import java.time.LocalDate;

record DiaryFeedbackPromptContext(
        String entryId,
        int attemptNo,
        String title,
        LocalDate entryDate,
        String mood,
        String diaryText,
        String previousDiaryText,
        String previousMissionInstruction,
        String previousBand,
        LearnerFeedbackProfile profile
) {
    DiaryFeedbackPromptContext(String entryId, int attemptNo, String title, LocalDate entryDate,
                             String mood, String diaryText, String previousDiaryText) {
        this(entryId, attemptNo, title, entryDate, mood, diaryText, previousDiaryText, null, null, null);
    }
}
