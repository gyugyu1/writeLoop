package com.writeloop.service;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.Optional;
import java.util.regex.Pattern;

enum NpcMeeting {
    FIRST, NEXT_DAY, REUNION;

    // A model can echo a dated remark from a memory even though we only supply qualitative timing.
    // Reject only phrases that count the time between visits; everyday durations must stay usable.
    private static final String UNIT_DIGIT = "(?:one|two|three|four|five|six|seven|eight|nine)";
    private static final String NUMBER = "(?:\\d+|several|a few|a couple of|" + UNIT_DIGIT
            + "|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen"
            + "|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[ -]" + UNIT_DIGIT + ")?|hundred|thousand)";
    private static final String DURATION = NUMBER + "[ -]+(?:days?|weeks?|months?)";
    private static final String COUNTED_EN =
            "\\b(?:been|after|away for|gone for|back in|first time in)\\s+(?:exactly )?" + DURATION + "\\b"
                    + "|\\b" + DURATION + "\\s+(?:ago|apart|since|absence|break|streak)\\b"
                    + "|\\b(?:visit|day|learning) streak\\b";
    // The number is attached to its unit, so "이 주전자" or "이 일만" are not counts.
    private static final String COUNTED_KO =
            "(?:(?:\\d+|(?<![가-힣])(?:[일이삼사오육칠팔구십백]+(?!달)|한|두|세|석|네|넉|다섯|여섯|일곱|여덟|아홉|열))(?:일|주|개월|달)"
                    + "|(?<![가-힣])(?:이틀|사흘|나흘|닷새|엿새|일주일|열흘))\\s*(?:만|째|전(?![부체자]))"
                    + "|(?<![가-힣])하루\\s*만에|스트릭";
    private static final Pattern COUNTED_GAP =
            Pattern.compile(COUNTED_EN + "|" + COUNTED_KO, Pattern.CASE_INSENSITIVE);
    private static final Pattern YESTERDAY = Pattern.compile("\\byesterday\\b|\\blast night\\b|어제|어젯밤", Pattern.CASE_INSENSITIVE);

    static NpcMeeting since(Optional<LocalDate> lastSessionDate, LocalDate today) {
        if (lastSessionDate.isEmpty()) return FIRST;
        return ChronoUnit.DAYS.between(lastSessionDate.get(), today) >= 2 ? REUNION : NEXT_DAY;
    }

    boolean allowsOpening(String line) {
        return !COUNTED_GAP.matcher(line).find() && (this != REUNION || !YESTERDAY.matcher(line).find());
    }
}
