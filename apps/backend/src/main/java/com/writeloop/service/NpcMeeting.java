package com.writeloop.service;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.Optional;
import java.util.regex.Pattern;

enum NpcMeeting {
    FIRST, NEXT_DAY, REUNION;

    // A model can echo a dated remark from a memory even though we only supply qualitative timing.
    private static final String NUMBER = "(?:\\d+|(?:a|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|"
            + "\\w+teen|\\w+ty|hundred|thousand)(?:[ -](?:one|two|three|four|five|six|seven|eight|nine))?)";
    private static final String DURATION = NUMBER + "[ -]+(?:(?:whole|full|long) )?(?:days?|weeks?|months?)";
    private static final Pattern COUNTED_GAP = Pattern.compile(
            "\\b(?:been|after|away for|gone for|back in)\\s+(?:exactly )?" + DURATION + "\\b|\\b" + DURATION
                    + "\\s+(?:ago|apart|away|since|in a row|absence|break|streak)\\b|\\b(?:visit|day|learning) streak\\b"
                    + "|(?:[\\d일이삼사오육칠팔구십백]+\\s*(?:일|주|개월)|하루|이틀|사흘|나흘|닷새|엿새|일주일|열흘)\\s*(?:만|째|연속|전)"
                    + "|스트릭", Pattern.CASE_INSENSITIVE);
    private static final Pattern YESTERDAY = Pattern.compile("\\byesterday\\b|\\blast night\\b|어제|어젯밤", Pattern.CASE_INSENSITIVE);

    static NpcMeeting since(Optional<LocalDate> lastSessionDate, LocalDate today) {
        if (lastSessionDate.isEmpty()) return FIRST;
        return ChronoUnit.DAYS.between(lastSessionDate.get(), today) >= 2 ? REUNION : NEXT_DAY;
    }

    boolean allowsOpening(String line) {
        return !COUNTED_GAP.matcher(line).find() && (this != REUNION || !YESTERDAY.matcher(line).find());
    }
}
