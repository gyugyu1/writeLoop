package com.writeloop.dto;

import com.writeloop.dto.NpcMissionDto.SuggestedExpression;

import java.time.LocalDate;

public record VillagePostcardDto(LocalDate postcardDate, String senderId, String messageEn, String messageKo,
                                SuggestedExpression suggestedExpression, boolean opened) {
    // The legacy mobile parser requires a sender, bilingual text and a nonblank expression.
    public static VillagePostcardDto empty(LocalDate date) {
        return new VillagePostcardDto(date, "", "No new mail yet.",
                "아직 도착한 새 편지가 없어요. 이웃들과 더 친해지면 편지가 올지도 몰라요.",
                new SuggestedExpression("not yet", "아직은 아닌", "Has the mail arrived? Not yet."), true);
    }

    @com.fasterxml.jackson.annotation.JsonProperty("emptyMailbox")
    public boolean emptyMailbox() {
        return senderId.isEmpty();
    }

    public record OpenResponse(VillagePostcardDto postcard, LoopPointsRewardDto loopReward,
                               LoopPointsRewardDto stampCollectionReward) {}
}
