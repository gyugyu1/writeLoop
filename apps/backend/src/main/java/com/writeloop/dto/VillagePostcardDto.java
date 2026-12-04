package com.writeloop.dto;

import com.writeloop.dto.NpcMissionDto.SuggestedExpression;

import java.time.LocalDate;

public record VillagePostcardDto(LocalDate postcardDate, String senderId, String messageEn, String messageKo,
                                SuggestedExpression suggestedExpression, boolean opened) {
    public record OpenResponse(VillagePostcardDto postcard, LoopPointsRewardDto loopReward,
                               LoopPointsRewardDto stampCollectionReward) {}
}
