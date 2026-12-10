package com.writeloop.service;

record FeedbackAnalysisSnapshot(
        String provider,
        String model,
        Integer responseStatusCode,
        String responseBodyJson,
        FeedbackDiagnosisResult diagnosis,
        GeneratedSections finalSections,
        FeedbackContractRetryTrace contractRetry,
        LearningEvidence evidence
) {

    FeedbackAnalysisSnapshot(
            String provider,
            String model,
            Integer responseStatusCode,
            String responseBodyJson,
            FeedbackDiagnosisResult diagnosis,
            GeneratedSections finalSections
    ) {
        this(
                provider,
                model,
                responseStatusCode,
                responseBodyJson,
                diagnosis,
                finalSections,
                FeedbackContractRetryTrace.notAttempted()
        );
    }

    FeedbackAnalysisSnapshot(String provider, String model, Integer status, String body, FeedbackDiagnosisResult diagnosis,
                             GeneratedSections sections, FeedbackContractRetryTrace retry) {
        this(provider, model, status, body, diagnosis, sections, retry, null);
    }

    FeedbackAnalysisSnapshot {
        contractRetry = contractRetry == null
                ? FeedbackContractRetryTrace.notAttempted()
                : contractRetry;
    }
}
