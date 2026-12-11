package com.writeloop.service;

import com.writeloop.dto.DiaryFeedbackResponseDto;

interface DiaryFeedbackLlmEngine {

    String provider();

    String model();

    boolean isConfigured();

    DiaryReview review(DiaryFeedbackPromptContext context);
}

record DiaryReview(DiaryFeedbackResponseDto feedback, LearningEvidence evidence) {}
