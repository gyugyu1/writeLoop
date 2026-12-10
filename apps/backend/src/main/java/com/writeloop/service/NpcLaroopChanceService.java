package com.writeloop.service;

import com.writeloop.persistence.NpcRelationshipMoodRepository;
import com.writeloop.dto.NpcMissionDto;
import com.writeloop.dto.NpcMissionDto.LaroopChanceResponse;
import com.writeloop.persistence.NpcMissionSessionEntity;
import com.writeloop.persistence.NpcMissionSessionRepository;
import com.writeloop.persistence.NpcMissionTurnRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.util.List;

@Service
@Slf4j
@RequiredArgsConstructor
public class NpcLaroopChanceService {
    private static final Duration DEADLINE = Duration.ofSeconds(15);
    private final NpcRelationshipMoodRepository moods;
    private final NpcMissionSessionRepository sessions;
    private final NpcMissionTurnRepository turns;
    private final NpcMissionOpeningService openings;
    private final LoopPointService points;
    private final OpenAiNpcMissionClient client;
    private final TransactionTemplate transaction;
    private final NpcRevisitGreetings greetings;

    private record Claim(long sessionId, int turn, boolean owner, String line, String translation,
                         LaroopChanceResponse saved, LaroopChanceResponse fallback, boolean revisit) {}

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public LaroopChanceResponse request(long userId, String npcId, String koreanIdea,
                                        NpcMissionDto.RevisitLine revisit) {
        if (koreanIdea != null && koreanIdea.codePointCount(0, koreanIdea.length()) > 200) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "하고 싶은 말은 200자 이내로 적어 줘.");
        }
        var npc = NpcMissionCatalog.fromId(npcId);
        var date = points.seoulToday();
        Claim claim;
        do {
            long id = openings.open(userId, npc, date);
            claim = transaction.execute(tx -> claim(id, userId, npc, revisit));
        } while (claim == null);
        if (claim.saved() != null) return claim.saved();
        if (!claim.owner()) return await(claim);
        return generate(claim, koreanIdea == null ? "" : koreanIdea.strip());
    }

    private Claim claim(long id, long userId, NpcMissionCatalog npc, NpcMissionDto.RevisitLine revisit) {
        var mood = moods.lockRelationship(userId, npc.id);
        var session = lock(id);
        if (session.getOpeningReservedUntil() != null) return null;
        var history = turns.findBySessionIdOrderByTurnNo(id);
        int turn = NpcMissionService.userTurnCount(history);
        if (turn >= NpcMissionService.turnLimit(session, history)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "오늘 이 이웃과의 대화는 끝났어.");
        }
        boolean revisiting = revisit != null && turn > 0;
        var cached = session.getLaroopChance();
        // 평소 대사로 받은 귀띔은 재방문 인사에 맞지 않는다. 같은 턴에서 재방문용으로 한 번만 다시 만든다.
        boolean owner = !Integer.valueOf(turn).equals(session.getLaroopChanceTurn())
                || revisiting && cached != null && !Boolean.TRUE.equals(cached.revisit());
        if (owner) session.reserveLaroopChance(turn);
        var line = history.getLast();
        var prompt = mood.getMood() < 0 && turn == 0 ? NpcMood.of(npc).opening(npc, mood.getMood(),
                friendshipLevel(userId, npc))
                : new NpcMood.Line(line.getMessageEn(), line.getTranslationKo());
        var greeting = revisiting
                ? greetings.verify(npc, mood.getMood(), friendshipLevel(userId, npc), revisit).orElse(null) : null;
        if (greeting != null) prompt = greeting;
        // 저장된 추천 표현은 지난 대사의 것이라 재방문 인사의 대체 귀띔에는 쓰지 않는다.
        var fallback = NpcLaroopHints.fallback(turn, greeting != null ? List.of() : session.getSuggestedPhrases());
        return new Claim(id, turn, owner, prompt.en(), prompt.ko(), session.getLaroopChance(),
                revisiting ? fallback.forRevisit() : fallback, revisiting);
    }

    private int friendshipLevel(long userId, NpcMissionCatalog npc) {
        return NpcFriendship.state(sessions.friendshipPoints(userId, npc.id), 0).level();
    }

    private LaroopChanceResponse generate(Claim claim, String idea) {
        LaroopChanceResponse result;
        try {
            result = LlmRequestDeadline.within(DEADLINE,
                    () -> client.laroopChance(claim.turn(), claim.line(), claim.translation(), idea));
            if (claim.revisit()) result = result.forRevisit();
        } catch (RuntimeException failure) {
            log.warn("Using Laroop fallback for session {} ({})", claim.sessionId(), failure.getClass().getSimpleName());
            result = claim.fallback();
        }
        return finish(claim, result);
    }

    private LaroopChanceResponse await(Claim claim) {
        long until = System.nanoTime() + DEADLINE.plusSeconds(1).toNanos();
        while (System.nanoTime() < until) {
            try {
                Thread.sleep(200);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                break;
            }
            var session = sessions.findById(claim.sessionId()).orElseThrow(NpcLaroopChanceService::turnChanged);
            requireSameTurn(session, claim);
            if (session.getLaroopChance() != null) return session.getLaroopChance();
        }
        // 생성 프로세스가 중단된 예약도 추가 과금 없이 복구한다.
        return finish(claim, claim.fallback());
    }

    private LaroopChanceResponse finish(Claim claim, LaroopChanceResponse result) {
        return transaction.execute(tx -> {
            var session = lock(claim.sessionId());
            requireSameTurn(session, claim);
            if (session.getLaroopChance() == null) session.completeLaroopChance(result);
            return session.getLaroopChance();
        });
    }

    private NpcMissionSessionEntity lock(long id) {
        return sessions.lockById(id).orElseThrow(NpcLaroopChanceService::turnChanged);
    }

    private static void requireSameTurn(NpcMissionSessionEntity session, Claim claim) {
        if (!Integer.valueOf(claim.turn()).equals(session.getLaroopChanceTurn())) throw turnChanged();
    }

    private static ResponseStatusException turnChanged() {
        return new ResponseStatusException(HttpStatus.CONFLICT, "대화가 바뀌었어. 최신 대사를 확인해 줘.");
    }
}
