package com.writeloop.service;

enum LearningSource {
    QUESTION("answer_attempts a join answer_sessions p on p.id=a.session_id", "p.user_id", "p.id", "a.attempt_no", "a.answer_text"),
    DIARY("diary_attempts a join diary_entries p on p.id=a.entry_id", "p.user_id", "p.id", "a.attempt_no", "a.diary_text"),
    NOW("now_in_english_entries a", "a.user_id", "a.entry_id", "1", "a.entry_text");

    // All callers select first attempts and use the report's KST session dates.
    static final String DRAFT_COUNT_SQL = "count(case when source in ('QUESTION','DIARY') then 1 end)"
            + " + count(distinct case when source='NOW' then date(observed_at) end)";

    final String tables;
    final String owner;
    final String writingId;
    final String attemptNo;
    final String textColumn;

    LearningSource(String tables, String owner, String writingId, String attemptNo, String textColumn) {
        this.tables = tables;
        this.owner = owner;
        this.writingId = writingId;
        this.attemptNo = attemptNo;
        this.textColumn = textColumn;
    }
}
