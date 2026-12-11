package com.writeloop.service;

import com.writeloop.dto.FeedbackCoachMoveDto;

import java.util.List;

// 다시 쓴 답을 진단할 때 LLM과 미션 선택에 넘기는 바로 앞 시도의 답·미션·슬롯 판정.
record PreviousAttemptContext(
        String answer,
        MissionKind missionKind,
        String targetSlot,
        List<SlotVerdict> slotAssessments,
        int scaffoldTier,
        boolean hadPriorLanguageFix,
        FeedbackCoachMoveDto previousCoachMove
) {
    PreviousAttemptContext(String answer, MissionKind kind, String slot, List<SlotVerdict> verdicts) {
        this(answer, kind, slot, verdicts, 2, kind == MissionKind.LANGUAGE_FIX, null);
    }

    PreviousAttemptContext(String answer, MissionKind kind, String slot, List<SlotVerdict> verdicts, int scaffoldTier) {
        this(answer, kind, slot, verdicts, scaffoldTier, kind == MissionKind.LANGUAGE_FIX, null);
    }

    PreviousAttemptContext {
        slotAssessments = slotAssessments == null ? List.of() : List.copyOf(slotAssessments);
        hadPriorLanguageFix = hadPriorLanguageFix || missionKind == MissionKind.LANGUAGE_FIX;
    }

    record SlotVerdict(String slot, SlotAssessmentStatus verdict, String evidence) {
    }
}
