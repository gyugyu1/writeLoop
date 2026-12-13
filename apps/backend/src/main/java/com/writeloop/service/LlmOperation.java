package com.writeloop.service;

public enum LlmOperation {
    FEEDBACK("writeloop_feedback_canonical", "ANSWER"),
    DIARY_FEEDBACK("diary_feedback_response", "DIARY"),
    COACH_HELP("english_expression_coach", "COACH"),
    SLOT_TRANSLATION("english_slot_translation", "COACH"),
    SELF_DISCOVERED_EXTRACTION("english_self_discovered_expressions", "COACH"),
    NOW_COACH_FEEDBACK("now_in_english_coach_feedback", "NOW_IN_ENGLISH"),
    NOW_REFLECTION("now_in_english_reflection", "NOW_IN_ENGLISH"),
    NPC_MISSION_OPENING("npc_mission_opening", "NPC_MISSION"),
    NPC_WORD_LOOKUP("npc_word_lookup", "NPC_MISSION"),
    NPC_MISSION_REPLY("npc_mission_reply", "NPC_MISSION"),
    NPC_LAROOP_CHANCE("npc_laroop_chance", "NPC_MISSION"),
    NPC_NEIGHBOR_GIFT("npc_neighbor_gift", "NPC_MISSION"),
    LAROOP_DAILY_PACK("laroop_daily_pack", "LAROOP_DIALOGUE"),
    WEEKLY_GROWTH_LETTER("weekly_growth_letter", "WEEKLY_GROWTH_LETTER");

    final String schemaName;
    final String feature;
    LlmOperation(String schemaName, String feature) {
        this.schemaName = schemaName;
        this.feature = feature;
    }

    boolean countTimeoutAsCircuitFailure() {
        return this != NPC_MISSION_OPENING && this != NPC_NEIGHBOR_GIFT && this != NPC_WORD_LOOKUP;
    }

    RetryPolicy retries() {
        return countTimeoutAsCircuitFailure() ? RetryPolicy.standardOnce : RetryPolicy.none;
    }
}
