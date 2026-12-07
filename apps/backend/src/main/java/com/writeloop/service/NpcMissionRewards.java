package com.writeloop.service;

import com.writeloop.dto.LoopPointsRewardDto;
import com.writeloop.dto.NpcMissionDto.Friendship;
import com.writeloop.dto.NpcMissionDto.MilestoneReward;
import com.writeloop.persistence.LoopPointBalanceEntity;
import com.writeloop.persistence.NpcMissionSessionEntity;
import com.writeloop.persistence.NpcMissionSessionRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;

import static com.writeloop.dto.LoopPointsRewardDto.finalBalance;

@Service
@RequiredArgsConstructor
class NpcMissionRewards {
    private final LoopPointService points;
    private final NpcMissionSessionRepository sessions;

    record Result(Friendship friendship, LoopPointsRewardDto base, LoopPointsRewardDto practice,
                  LoopPointsRewardDto episode, List<MilestoneReward> milestones) {}

    record SmalltalkAward(Friendship friendship, int balance, int earned, Integer furnitureBuffBonus) {}

    SmalltalkAward awardSmalltalk(NpcMissionSessionEntity session, LoopPointBalanceEntity balance) {
        int before = sessions.friendshipPoints(session.getUserId(), session.getNpcId());
        if (session.getSmalltalkDoneAt() != null) {
            return new SmalltalkAward(NpcFriendship.state(before, 0), balance.getBalance(), 0, null);
        }
        var reward = points.earnNpcDaily(balance, LoopPointService.Activity.NPC_SMALLTALK,
                session.getNpcId(), session.getMissionDate());
        var friendship = NpcFriendship.state(before + 1, 1);
        recordFriendship(session, balance, before, friendship, 0);
        return new SmalltalkAward(friendship, balance.getBalance(), reward == null ? 0 : reward.earned(),
                reward == null ? null : reward.furnitureBuffBonus());
    }

    Friendship awardGift(NpcMissionSessionEntity session, LoopPointBalanceEntity balance, int gained) {
        int before = sessions.friendshipPoints(session.getUserId(), session.getNpcId());
        var friendship = NpcFriendship.state(before + gained, gained);
        recordFriendship(session, balance, before, friendship, 0);
        return friendship;
    }

    // 호출자가 계정, 세션 순서로 잠근 후 우정 합계와 장부를 읽는다.
    Result award(NpcMissionSessionEntity session, LoopPointBalanceEntity balance, boolean firstClear, boolean firstPractice, boolean firstChapter) {
        long user = session.getUserId();
        String npc = session.getNpcId();
        if (!firstClear && !firstPractice && !firstChapter) {
            return new Result(NpcFriendship.state(sessions.friendshipPoints(user, npc), 0), null, null, null, List.of());
        }

        // 주의: before는 잔액 잠금 뒤에 읽어야 같은 사용자의 동시 적립과 어긋나지 않는다.
        // 잠금 전에 우정 합계를 읽는 일반 조회가 이 앞에 생기면 이 전제가 깨지니 함께 확인한다.
        int before = sessions.friendshipPoints(user, npc);
        var date = session.getMissionDate();
        var base = firstClear ? points.earnNpcDaily(balance, LoopPointService.Activity.NPC_MISSION, npc, date) : null;
        var practice = firstPractice ? points.earnNpcDaily(balance, LoopPointService.Activity.NPC_PRACTICE, npc, date) : null;
        if (practice != null) session.recordPracticeBonus(practice.earned());
        LoopPointsRewardDto episode = null;
        if (firstChapter && Integer.valueOf(3).equals(session.getEpisodeDay())) {
            episode = points.earnLifetime(balance, "NPC_EPISODE", "npcEpisode", npc + ":" + session.getEpisodeKey(), 30, date);
        }
        // 우정은 클리어(첫 클리어)면 항상 +1이지만, 실전 연습은 일일 한도로 earned가 0이면 +1하지 않는다(earned > 0 기준).
        int gained = (firstClear ? 1 : 0) + (practice != null && practice.earned() > 0 ? 1 : 0) + (episode != null ? 2 : 0);
        var friendship = NpcFriendship.state(before + gained, gained);
        var milestones = recordFriendship(session, balance, before, friendship, episode == null ? 0 : episode.earned());
        int total = balance.getBalance();
        return new Result(friendship, finalBalance(base, total), finalBalance(practice, total), finalBalance(episode, total),
                milestones.stream().map(m -> new MilestoneReward(m.level(), finalBalance(m.reward(), total))).toList());
    }

    private List<MilestoneReward> recordFriendship(NpcMissionSessionEntity session, LoopPointBalanceEntity balance,
                                                    int before, Friendship friendship, int episodePoints) {
        var milestones = new ArrayList<MilestoneReward>();
        int milestonePoints = 0;
        for (var level : NpcFriendship.values()) {
            if (before < level.threshold && level.threshold <= friendship.points()) {
                var reward = points.earnLifetime(balance, "NPC_FRIENDSHIP", "npcFriendship",
                        session.getNpcId() + ":" + level.level(), level.reward, session.getMissionDate());
                if (reward != null) {
                    milestones.add(new MilestoneReward(level.level(), reward));
                    milestonePoints += reward.earned();
                }
            }
        }
        session.recordFriendship(friendship.gainedPoints(), episodePoints, milestonePoints);
        return milestones;
    }
}
