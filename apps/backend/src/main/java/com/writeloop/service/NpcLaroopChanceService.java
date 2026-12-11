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
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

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

    /**
     * token은 이 요청이 만들거나 기다리는 예약의 고유 토큰이다. 사과 시도처럼 턴 번호가 그대로인 채
     * 다시 예약되거나, 멈춘 예약을 풀고 새로 예약하면 토큰이 바뀌므로 늦게 끝난 요청은 새 예약을 건드리지 못한다.
     */
    private record Claim(long sessionId, int turn, String token, boolean owner, String line, String translation,
                         LaroopChanceResponse saved, LaroopChanceResponse fallback, boolean revisit, boolean apology) {}

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public LaroopChanceResponse request(long userId, String npcId, String koreanIdea,
                                        NpcMissionDto.RevisitLine revisit) {
        if (koreanIdea != null && koreanIdea.codePointCount(0, koreanIdea.length()) > 200) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "하고 싶은 말은 200자 이내로 적어 줘.");
        }
        var npc = NpcMissionCatalog.fromId(npcId);
        var date = points.seoulToday();
        String idea = koreanIdea == null ? "" : koreanIdea.strip();
        Claim claim = reserve(userId, npc, date, revisit);
        var result = resolve(claim, idea);
        // 만들던 중인 평소 귀띔을 기다려 받았으면, 이제 저장됐으니 재방문용으로 한 번만 다시 요청한다.
        if (claim.revisit() && !Boolean.TRUE.equals(result.revisit())) {
            result = resolve(reserve(userId, npc, date, revisit), idea);
        }
        return result;
    }

    private Claim reserve(long userId, NpcMissionCatalog npc, LocalDate date, NpcMissionDto.RevisitLine revisit) {
        Claim claim;
        do {
            long id = openings.open(userId, npc, date);
            claim = transaction.execute(tx -> claim(id, userId, npc, revisit));
        } while (claim == null);
        return claim;
    }

    private LaroopChanceResponse resolve(Claim claim, String idea) {
        if (claim.saved() != null) return claim.saved();
        return claim.owner() ? generate(claim, idea) : await(claim);
    }

    private Claim claim(long id, long userId, NpcMissionCatalog npc, NpcMissionDto.RevisitLine revisit) {
        var mood = moods.lockRelationship(userId, npc.id);
        var session = lock(id);
        if (session.getOpeningReservedUntil() != null) return null;
        var history = turns.findBySessionIdOrderByTurnNo(id);
        int turn = NpcMissionService.userTurnCount(history);
        // 일반 대화를 마친 뒤라도 사이가 틀어져 사과만 남은 방문이면 사과 문장 귀띔을 준다.
        boolean repair = turn >= NpcMissionService.turnLimit(session, history) && mood.getMood() < 0;
        if (turn >= NpcMissionService.turnLimit(session, history) && !repair) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "오늘 이 이웃과의 대화는 끝났어.");
        }
        if (repair && NpcMissionService.repairCount(history) >= NpcMissionService.MAX_REPAIRS_PER_DAY) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "오늘은 마음을 충분히 전했어. 내일 다시 말을 걸어 보자.");
        }
        // 서버가 확인한 인사만 재방문 요청으로 친다. 아니면 평소 요청과 똑같이 다룬다.
        var greeting = !repair && turn > 0 && revisit != null
                ? greetings.verify(npc, mood.getMood(), friendshipLevel(userId, npc), revisit).orElse(null) : null;
        boolean revisiting = greeting != null;
        var cached = session.getLaroopChance();
        // 평소 대사로 받은 귀띔은 재방문 인사에 맞지 않는다. 같은 턴에서 재방문용으로 한 번만 다시 만든다.
        boolean owner = !Integer.valueOf(turn).equals(session.getLaroopChanceTurn())
                || revisiting && cached != null && !Boolean.TRUE.equals(cached.revisit());
        if (owner) session.reserveLaroopChance(turn, UUID.randomUUID().toString());
        var line = history.getLast();
        var prompt = mood.getMood() < 0 && (turn == 0 || repair && !answeredRepair(history))
                ? NpcMood.of(npc).opening(npc, mood.getMood(), friendshipLevel(userId, npc))
                        .since(NpcMood.sameDay(mood, session.getMissionDate()))
                : new NpcMood.Line(line.getMessageEn(), line.getTranslationKo());
        if (greeting != null) prompt = greeting;
        boolean apology = mood.getMood() < 0;
        // 저장된 추천 표현은 지난 대사의 것이라 재방문 인사의 대체 귀띔에는 쓰지 않는다.
        var fallback = apology ? NpcLaroopHints.apologyFallback(turn)
                : NpcLaroopHints.fallback(turn, revisiting ? List.of() : session.getSuggestedPhrases());
        return new Claim(id, turn, session.getLaroopChanceToken(), owner, prompt.en(), prompt.ko(), session.getLaroopChance(),
                revisiting ? fallback.forRevisit() : fallback, revisiting, apology);
    }

    /** 마지막 내 말이 사과 시도였으면 이웃은 그 사과에 이미 답했다. 다음 귀띔은 그 답을 보고 만든다. */
    private static boolean answeredRepair(List<com.writeloop.persistence.NpcMissionTurnEntity> history) {
        return history.reversed().stream().filter(t -> "USER".equals(t.getSpeaker())).findFirst()
                .map(t -> "REPAIR".equals(t.getInteractionKind())).orElse(false);
    }

    private int friendshipLevel(long userId, NpcMissionCatalog npc) {
        return NpcFriendship.state(sessions.friendshipPoints(userId, npc.id), 0).level();
    }

    private LaroopChanceResponse generate(Claim claim, String idea) {
        LaroopChanceResponse result;
        try {
            result = LlmRequestDeadline.within(DEADLINE,
                    () -> client.laroopChance(claim.turn(), claim.line(), claim.translation(), idea, claim.apology()));
            if (claim.revisit()) result = result.forRevisit();
        } catch (RuntimeException failure) {
            // 일반 대체 귀띔은 저장하지 않는다. 이 턴의 찬스는 남겨 두어 다시 누르면 새로 만든다.
            log.warn("Using unsaved Laroop fallback for session {} ({})", claim.sessionId(), failure.getClass().getSimpleName());
            return release(claim);
        }
        return finish(claim, result);
    }

    private LaroopChanceResponse await(Claim claim) {
        long until = System.nanoTime() + DEADLINE.plusSeconds(1).toNanos();
        while (System.nanoTime() < until) {
            try {
                Thread.sleep(200);
            } catch (InterruptedException e) {
                // 기다리기만 하던 요청이므로 만들고 있는 요청의 예약은 건드리지 않는다.
                Thread.currentThread().interrupt();
                throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "라룹이 귀띔을 기다리다 중단됐어.", e);
            }
            var session = sessions.findById(claim.sessionId()).orElseThrow(NpcLaroopChanceService::turnChanged);
            // 먼저 만들던 요청이 실패해 예약을 풀었으면 같은 대체 귀띔을 저장 없이 돌려준다.
            if (session.getLaroopChanceTurn() == null) return claim.fallback();
            requireSameTurn(session, claim);
            // 기다리던 예약이 다른 예약으로 바뀌었으면 그 결과는 이 요청의 대사에 맞는다는 보장이 없다.
            if (!ownsReservation(session, claim)) return claim.fallback();
            if (session.getLaroopChance() != null) return session.getLaroopChance();
        }
        // 생성 프로세스가 중단된 예약은 풀어 두고, 다음 요청이 다시 만들 수 있게 한다.
        return release(claim);
    }

    private LaroopChanceResponse finish(Claim claim, LaroopChanceResponse result) {
        return transaction.execute(tx -> {
            var session = lock(claim.sessionId());
            requireSameTurn(session, claim);
            // 그사이 같은 턴이 다시 예약됐으면(사과 재시도, 멈춘 예약을 푼 뒤 재요청) 새 예약을 덮어쓰지 않고 이 요청의 결과만 돌려준다.
            if (!ownsReservation(session, claim)) return result;
            if (session.getLaroopChance() == null) session.completeLaroopChance(result);
            return session.getLaroopChance();
        });
    }

    private LaroopChanceResponse release(Claim claim) {
        return transaction.execute(tx -> {
            var session = lock(claim.sessionId());
            // 이 요청이 만들거나 기다리던 예약이 아니면 풀지 않는다(뒤에 생긴 예약을 지우지 않는다).
            if (!Integer.valueOf(claim.turn()).equals(session.getLaroopChanceTurn()) || !ownsReservation(session, claim)) {
                return claim.fallback();
            }
            if (session.getLaroopChance() != null) return session.getLaroopChance();
            session.releaseLaroopChance();
            return claim.fallback();
        });
    }

    private NpcMissionSessionEntity lock(long id) {
        return sessions.lockById(id).orElseThrow(NpcLaroopChanceService::turnChanged);
    }

    private static boolean ownsReservation(NpcMissionSessionEntity session, Claim claim) {
        return Objects.equals(claim.token(), session.getLaroopChanceToken());
    }

    private static void requireSameTurn(NpcMissionSessionEntity session, Claim claim) {
        if (!Integer.valueOf(claim.turn()).equals(session.getLaroopChanceTurn())) throw turnChanged();
    }

    private static ResponseStatusException turnChanged() {
        return new ResponseStatusException(HttpStatus.CONFLICT, "대화가 바뀌었어. 최신 대사를 확인해 줘.");
    }
}
