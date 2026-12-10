package com.writeloop.service;

public enum LlmOperation {
    FEEDBACK("writeloop_feedback_canonical", "ANSWER"),
    DIARY_FEEDBACK("diary_feedback_response", "DIARY"),
    COACH_HELP("english_expression_coach", "COACH"),
    SLOT_TRANSLATION("english_slot_translation", "COACH"),
    SELF_DISCOVERED_EXTRACTION("english_self_discovered_expressions", "COACH"),
    NOW_COACH_FEEDBACK("now_in_english_coach_feedback", "NOW_IN_ENGLISH"),
    NOW_REFLECTION("now_in_english_reflection", "NOW_IN_ENGLISH");

    final String schemaName;
    final String feature;
    LlmOperation(String schemaName, String feature) {
        this.schemaName = schemaName;
        this.feature = feature;
    }

}
