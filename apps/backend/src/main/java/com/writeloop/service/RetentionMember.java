package com.writeloop.service;

import java.time.LocalDate;
import java.util.BitSet;

import static java.time.temporal.ChronoUnit.DAYS;

final class RetentionMember {
    final LocalDate signup;
    final BitSet firstMonth = new BitSet(31);
    boolean loop;
    int periodDays;
    int weeklyDays;
    int longest;
    private int consecutive;
    private LocalDate last;

    RetentionMember(LocalDate signup) {
        this.signup = signup;
    }

    void write(LocalDate date, boolean loopDone, AdminRetentionService.Filter filter) {
        if (date.equals(signup) && loopDone) loop = true;
        if (date.equals(last)) return;
        long offset = DAYS.between(signup, date);
        if (offset >= 0 && offset <= 30) firstMonth.set((int) offset);
        if (!date.isBefore(filter.from())) periodDays++;
        if (DAYS.between(date, filter.asOf()) < 7) weeklyDays++;
        consecutive = last != null && date.equals(last.plusDays(1)) ? consecutive + 1 : 1;
        longest = Math.max(longest, consecutive);
        last = date;
    }

    long inactiveDays(LocalDate asOf) {
        return last == null ? Long.MAX_VALUE : DAYS.between(last, asOf);
    }

    int current(LocalDate asOf) {
        // AnswerHistoryService와 동일하게 어제까지 이어진 기록도 활성으로 본다.
        return inactiveDays(asOf) <= 1 ? consecutive : 0;
    }

    String segment(LocalDate asOf) {
        if (last == null) return "UNACTIVATED";
        long gap = inactiveDays(asOf);
        if (gap >= 14) return "DORMANT";
        if (gap >= 4) return "AT_RISK";
        if (weeklyDays >= 3) return "CORE_HABIT";
        return DAYS.between(signup, asOf) < 7 ? "NEW_7D" : "CASUAL";
    }
}
