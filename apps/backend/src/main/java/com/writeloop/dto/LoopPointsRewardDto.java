package com.writeloop.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * 완료 응답에 붙는 이번 적립 결과. 이웃 보상의 activity는 npcMission, npcPractice, npcEpisode, npcFriendship이다.
 * 하루 한도에 닿아 0룹이면 earned 0, dailyLimitReached true다. balance는 적립 뒤 잔액이다.
 */
public record LoopPointsRewardDto(
        String activity,
        int earned,
        int balance,
        boolean dailyLimitReached,
        @JsonInclude(JsonInclude.Include.NON_NULL) Integer furnitureBuffBonus
) {
    public LoopPointsRewardDto(String activity, int earned, int balance, boolean dailyLimitReached) {
        this(activity, earned, balance, dailyLimitReached, null);
    }

    public static LoopPointsRewardDto finalBalance(LoopPointsRewardDto reward, int balance) {
        return reward == null ? null : new LoopPointsRewardDto(reward.activity(), reward.earned(), balance,
                reward.dailyLimitReached(), reward.furnitureBuffBonus());
    }
}
