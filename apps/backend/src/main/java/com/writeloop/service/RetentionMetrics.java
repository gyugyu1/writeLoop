package com.writeloop.service;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.*;
import java.util.function.Predicate;
import java.util.stream.Collectors;

import static com.writeloop.service.AdminRetentionService.*;
import static java.time.temporal.ChronoUnit.DAYS;

final class RetentionMetrics {
    private final Filter filter;
    private final LocalDate asOf;
    private final Collection<RetentionMember> members;
    private final List<RetentionMember> signups;

    RetentionMetrics(Filter filter, Collection<RetentionMember> members) {
        this.filter = filter;
        this.asOf = filter.asOf();
        this.members = members;
        signups = members.stream().filter(m -> !m.signup.isBefore(filter.from())).toList();
    }

    Result result(Conversion conversion, Guests guests) {
        return new Result(filter.from(), filter.to(), (int) DAYS.between(filter.from(), filter.to()) + 1,
                filter.granularity(), filter.provider(), filter.platform(), stickiness(), cohorts(),
                summary(signups), activation(), segments(), streaks(), conversion, guests);
    }

    private List<Cohort> cohorts() {
        boolean weekly = filter.granularity() == Granularity.WEEKLY;
        var monday = TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY);
        var groups = signups.stream().collect(Collectors.groupingBy(
                m -> weekly ? m.signup.with(monday) : m.signup, TreeMap::new, Collectors.toList()));
        var rows = new ArrayList<Cohort>();
        groups.forEach((start, group) -> {
            LocalDate end = weekly ? start.plusDays(6) : start;
            Summary s = summary(group);
            rows.add(new Cohort(start, end, weekly ? start + " ~ " + end : start.toString(),
                    group.size(), s.exactDays(), s.windows(), s.weeks()));
        });
        return rows;
    }

    private Summary summary(List<RetentionMember> group) {
        var exact = new LinkedHashMap<String, Cell>();
        for (int day : new int[]{1, 3, 7, 14, 30}) exact.put("d" + day, cell(group, day, day));
        var windows = new LinkedHashMap<String, Cell>();
        int first = 1;
        for (int last : new int[]{3, 7, 14, 30}) {
            windows.put("d" + first + "To" + last, cell(group, first, last));
            first = last + 1;
        }
        var weeks = new LinkedHashMap<String, Cell>();
        for (int week = 1; week <= 4; week++) {
            weeks.put("w" + week, cell(group, week * 7 - 6, week * 7));
        }
        return new Summary(group.size(), exact, windows, weeks);
    }

    private Cell cell(List<RetentionMember> group, int first, int last) {
        int eligible = 0, retained = 0;
        LocalDate cutoff = asOf.minusDays(last);
        for (var member : group) {
            if (member.signup.isAfter(cutoff)) continue;
            eligible++;
            int day = member.firstMonth.nextSetBit(first);
            if (day >= 0 && day <= last) retained++;
        }
        return new Cell(eligible, retained, rate(retained, eligible));
    }

    private Activation activation() {
        var written = signups.stream().filter(m -> m.firstMonth.get(0)).toList();
        var completed = written.stream().filter(m -> m.loop).toList();
        var comparison = new LoopComparison(cell(completed, 1, 7),
                cell(written.stream().filter(m -> !m.loop).toList(), 1, 7),
                cell(signups.stream().filter(m -> !m.firstMonth.get(0)).toList(), 1, 7));
        Cell returned = cell(signups, 1, 7);
        return new Activation(signups.size(), written.size(), rate(written.size(), signups.size()),
                completed.size(), rate(completed.size(), signups.size()), returned.retained(),
                returned.eligible(), returned.rate(), comparison);
    }

    private Stickiness stickiness() {
        long days = DAYS.between(filter.from(), asOf) + 1;
        double avg = days <= 0 ? 0 : members.stream().mapToLong(m -> m.periodDays).sum() / (double) days;
        int wau = count(m -> m.weeklyDays > 0);
        int mau = count(m -> m.inactiveDays(asOf) < 30);
        int[] distribution = new int[4];
        for (var member : members) {
            int n = member.weeklyDays;
            if (n > 0) distribution[n / 2]++;
        }
        return new Stickiness(avg, wau, mau, rate(avg, wau), rate(avg, mau), List.of(
                bucket("1d", "1일", distribution[0], wau), bucket("2_3d", "2~3일", distribution[1], wau),
                bucket("4_5d", "4~5일", distribution[2], wau), bucket("6_7d", "6~7일", distribution[3], wau)));
    }

    private int count(Predicate<RetentionMember> predicate) {
        return (int) members.stream().filter(predicate).count();
    }

    private Segments segments() {
        var counts = members.stream().collect(Collectors.groupingBy(m -> m.segment(asOf), Collectors.counting()));
        var items = new ArrayList<Segment>();
        String[] keys = {"NEW_7D", "CORE_HABIT", "CASUAL", "AT_RISK", "DORMANT", "UNACTIVATED"};
        String[] labels = {"신규", "습관 형성", "간헐적 작성", "이탈 위험", "휴면", "미활성"};
        for (int i = 0; i < keys.length; i++) {
            int users = counts.getOrDefault(keys[i], 0L).intValue();
            items.add(new Segment(keys[i], labels[i], users, rate(users, members.size())));
        }
        return new Segments(asOf, members.size(), items);
    }

    private Streaks streaks() {
        int[] current = new int[6], broken = new int[6];
        for (var member : members) {
            int days = member.current(asOf);
            current[streakIndex(days)]++;
            if (days == 0 && member.longest > 0) broken[streakIndex(member.longest)]++;
        }
        return new Streaks(asOf, members.size() - current[0], buckets(current, 0), buckets(broken, 1));
    }

    private static int streakIndex(int days) {
        if (days < 2) return days;
        if (days < 4) return 2;
        if (days < 7) return 3;
        return days < 14 ? 4 : 5;
    }

    private static List<Bucket> buckets(int[] counts, int start) {
        String[] keys = {"0", "1", "2_3", "4_6", "7_13", "14_PLUS"};
        String[] labels = {"0일", "1일", "2~3일", "4~6일", "7~13일", "14일 이상"};
        int total = Arrays.stream(counts).sum();
        var result = new ArrayList<Bucket>();
        for (int i = start; i < counts.length; i++) {
            result.add(bucket(keys[i], labels[i], counts[i], total));
        }
        return result;
    }

    private static Bucket bucket(String key, String label, int users, int total) {
        return new Bucket(key, label, users, rate(users, total));
    }
}
