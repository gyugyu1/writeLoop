package com.writeloop.service;

enum LearningSource {
    QUESTION("answer_attempts", "answer_sessions", "session_id", "answer_text"),
    DIARY("diary_attempts", "diary_entries", "entry_id", "diary_text");

    final String attempts;
    final String parents;
    final String writingId;
    final String textColumn;

    LearningSource(String attempts, String parents, String writingId, String textColumn) {
        this.attempts = attempts;
        this.parents = parents;
        this.writingId = writingId;
        this.textColumn = textColumn;
    }

    String ownedAttempts() {
        return " from " + attempts + " a join " + parents + " p on p.id = a." + writingId;
    }
}
