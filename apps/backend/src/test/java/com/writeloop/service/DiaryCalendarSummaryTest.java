package com.writeloop.service;

import com.writeloop.dto.DiaryCalendarDayDto;
import com.writeloop.dto.DiaryCalendarSummaryDto;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class DiaryCalendarSummaryTest extends IntegrationTestSupport {

    @Autowired
    private DiaryService diary;

    @Test
    void groupsOnlyTheOwnersEntriesAndKeepsExplicitDatesFirst() {
        long owner = newUser();
        long other = newUser();
        insertEntry(other, "2026-12-01", "2026-12-01T14:59:59Z");
        assertThat(diary.getCalendarSummary(owner)).isEqualTo(new DiaryCalendarSummaryDto(0, List.of()));

        insertEntry(owner, "2026-12-01", "2026-11-29T04:00:00Z");
        String decemberFirst = insertEntry(owner, "2026-12-01", "2026-11-30T04:00:00Z");
        insertEntry(owner, null, "2026-12-01T14:59:59Z");
        String november = insertEntry(owner, "2026-11-15", "2026-12-04T04:00:00Z");
        insertEntry(owner, null, "2026-12-01T15:00:00Z");
        String decemberSecond = insertEntry(owner, null, "2026-12-01T15:00:01Z");
        String decemberThird = insertEntry(owner, null, "2026-12-02T15:00:00Z");

        assertThat(diary.getCalendarSummary(owner)).isEqualTo(new DiaryCalendarSummaryDto(7, List.of(
                new DiaryCalendarDayDto(LocalDate.of(2026, 12, 1), decemberFirst, 3),
                new DiaryCalendarDayDto(LocalDate.of(2026, 11, 15), november, 1),
                new DiaryCalendarDayDto(LocalDate.of(2026, 12, 3), decemberThird, 1),
                new DiaryCalendarDayDto(LocalDate.of(2026, 12, 2), decemberSecond, 2)
        )));
    }

    private long newUser() {
        String suffix = UUID.randomUUID().toString();
        String email = suffix + "@example.com";
        jdbc.update("insert into users (email, password_hash, display_name) values (?, 'unused', ?)", email, suffix);
        return jdbc.queryForObject("select id from users where email = ?", Long.class, email);
    }

    private String insertEntry(long userId, String entryDate, String createdAt) {
        String id = UUID.randomUUID().toString();
        jdbc.update("""
                insert into diary_entries (id, user_id, entry_text, entry_date, created_at)
                values (?, ?, 'diary', ?, from_unixtime(?))
                """, id, userId, entryDate, Instant.parse(createdAt).getEpochSecond());
        return id;
    }
}
