package com.writeloop.service;

import com.writeloop.dto.NpcMissionDto;
import com.writeloop.dto.NpcMissionDto.ReplyResponse;
import com.writeloop.dto.NpcMissionDto.Turn;
import com.writeloop.persistence.NpcMissionSessionEntity;
import com.writeloop.persistence.NpcMissionSessionRepository;
import com.writeloop.persistence.NpcMissionTurnEntity;
import com.writeloop.persistence.NpcMissionTurnRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class NpcMissionService {
    private static final int MAX_USER_TURNS = 10;
    private static final Pattern BLANK_MESSAGE = Pattern.compile("[\\p{IsWhite_Space}\\p{javaWhitespace}]*");
    private final NpcMissionSessionRepository sessions;
    private final NpcMissionTurnRepository turns;
    private final LoopPointService points;
    private final OpenAiNpcMissionClient client;
    private final TransactionTemplate transaction;
    private final NpcMissionOpeningService openings;
    private final NpcMissionRewards rewards;
    private final NpcUserFactService facts;

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public NpcMissionDto today(Long userId, String npcId) {
        var npc = NpcMissionCatalog.fromId(npcId);
        long id = openings.open(userId, npc, points.seoulToday());
        return transaction.execute(tx -> view(sessions.findById(id).orElseThrow(), turns.findBySessionIdOrderByTurnNo(id)));
    }

    private record Reservation(NpcMissionDto session, Instant until) {}

    private record SmalltalkResult(NpcMissionDto.SmalltalkReplyResponse response, NpcUserFactService.Fact fact) {}

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public NpcMissionDto.SmalltalkReplyResponse smalltalk(Long userId, String npcId, String choiceKey) {
        var npc = NpcMissionCatalog.fromId(npcId, HttpStatus.BAD_REQUEST);
        var date = points.seoulToday();
        var existing = sessions.findByUserIdAndNpcIdAndMissionDate(userId, npc.id, date);
        // 잘못된 요청으로 오프닝을 생성하거나 시작 선물을 지급하지 않는다.
        NpcSmalltalkCatalog.resolve(npc, date, existing.map(NpcMissionSessionEntity::getSmalltalkPromptKey).orElse(null))
                .choice(choiceKey);
        long id = existing.filter(s -> s.getOpeningReservedUntil() == null).map(NpcMissionSessionEntity::getId)
                .orElseGet(() -> openings.open(userId, npc, date));
        points.ensureAccount(userId);
        var result = transaction.execute(tx -> finishSmalltalk(lock(id), npc, choiceKey));
        recordFact(userId, result.response().session(), result.fact());
        return result.response();
    }

    private SmalltalkResult finishSmalltalk(NpcMissionSessionEntity session, NpcMissionCatalog npc, String choiceKey) {
        var prompt = NpcSmalltalkCatalog.resolve(npc, session.getMissionDate(), session.getSmalltalkPromptKey());
        boolean first = session.getSmalltalkDoneAt() == null;
        var choice = prompt.choice(first ? choiceKey : session.getSmalltalkChoiceKey());
        var award = rewards.awardSmalltalk(session);
        if (first) session.completeSmalltalk(prompt.key(), choice.key(), award.earned(), Instant.now());
        var updated = view(session, turns.findBySessionIdOrderByTurnNo(session.getId()), award.friendship());
        var response = new NpcMissionDto.SmalltalkReplyResponse(choice.replyEn(), choice.replyKo(), updated,
                award.balance(), award.earned() > 0, award.friendship().leveledUp());
        return new SmalltalkResult(response, first ? choice.fact() : null);
    }

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public ReplyResponse reply(Long userId, String npcId, String message) {
        if (message == null || message.codePointCount(0, message.length()) > 400
                || BLANK_MESSAGE.matcher(message).matches()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "답장은 1~400자로 적어 주세요.");
        }
        var npc = NpcMissionCatalog.fromId(npcId);
        long sessionId = openings.open(userId, npc, points.seoulToday());
        var reservation = transaction.execute(tx -> reserve(sessionId));
        String input = message.strip();
        try {
            var memories = openings.memories(userId, npc.id, reservation.session().missionDate());
            var answer = LlmRequestDeadline.within(OpenAiNpcMissionClient.DEADLINE,
                    () -> client.reply(npc, reservation.session(), input, memories,
                            openings.neighborNews(userId, npc, reservation.session().missionDate())));
            String practiced = NpcPracticeMatch.verified(reservation.session().targetExpressions(), answer.usedTarget(), input);
            if ((answer.cleared() && reservation.session().clearedAt() == null)
                    || (practiced != null && !reservation.session().practiceSucceeded())) {
                points.ensureAccount(userId);
            }
            var response = transaction.execute(tx -> finish(reservation, input, answer, practiced));
            recordFact(userId, reservation.session(), answer.rememberedFact());
            return response;
        } catch (RuntimeException failure) {
            transaction.executeWithoutResult(tx -> sessions.releaseReply(sessionId, reservation.until()));
            throw failure;
        }
    }

    private void recordFact(long userId, NpcMissionDto session, NpcUserFactService.Fact fact) {
        if (fact == null) return;
        try {
            facts.recordFact(userId, session.npcId(), fact.category(), fact.factKey(), fact.factText(), session.missionDate());
        } catch (RuntimeException failure) {
            log.warn("NPC fact not saved for session {} ({})", session.sessionId(), failure.getClass().getSimpleName());
        }
    }

    private Reservation reserve(long id) {
        var session = lock(id);
        Instant now = Instant.now().truncatedTo(ChronoUnit.MICROS);
        if (session.getReplyReservedUntil() != null && session.getReplyReservedUntil().isAfter(now)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "이전 답장을 기다려 주세요.");
        }
        var history = turns.findBySessionIdOrderByTurnNo(id);
        if (history.stream().filter(t -> "USER".equals(t.getSpeaker())).count() >= MAX_USER_TURNS) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "오늘 이 이웃과 나눌 수 있는 대화를 모두 마쳤어요.");
        }
        var until = now.plus(OpenAiNpcMissionClient.DEADLINE).plusSeconds(20);
        session.reserveReplyUntil(until);
        return new Reservation(view(session, history), until);
    }

    private NpcMissionSessionEntity lock(long id) {
        return sessions.lockById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "대화를 찾을 수 없어요."));
    }

    private ReplyResponse finish(Reservation reservation, String input, OpenAiNpcMissionClient.Answer answer, String practiced) {
        var snapshot = reservation.session();
        var session = lock(snapshot.sessionId());
        if (!reservation.until().equals(session.getReplyReservedUntil())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "새 답장이 시작됐어요. 대화를 다시 열어 주세요.");
        }
        var awarded = rewards.award(session, answer.cleared() && session.getClearedAt() == null,
                practiced != null && session.getPracticeBonusPoints() == 0);
        var now = Instant.now().truncatedTo(ChronoUnit.MICROS);
        session.finishReply(answer.clearReasonKo(), answer.cleared(), awarded.base() == null ? 0 : awarded.base().earned(), now);
        if (answer.cleared() || practiced != null) {
            remember(session, input);
        }
        int next = snapshot.turns().getLast().turnNo() + 1;
        var userTurn = new NpcMissionTurnEntity(session.getId(), next, "USER", input, null, answer.tipKo(), now);
        userTurn.recordPractice(practiced);
        turns.save(userTurn);
        var npcTurn = new NpcMissionTurnEntity(session.getId(), next + 1, "NPC", answer.replyEn(), answer.replyKo(), null, now);
        npcTurn.recordSuggestion(answer.suggestion());
        turns.save(npcTurn);
        return new ReplyResponse(view(session, turns.findBySessionIdOrderByTurnNo(session.getId()), awarded.friendship()),
                awarded.base(), awarded.practice(), awarded.episode(), awarded.milestones());
    }

    private static void remember(NpcMissionSessionEntity session, String input) {
        // 가장 구체적인 사용자 문장을 한 줄로 발췌한다. 짧은 후속 인사가 앞의 기억을 덮지 않는다.
        String line = input.replaceAll("(?U)\\s+", " ").strip();
        String detail = Arrays.stream(line.split("(?<=[.!?])\\s+"))
                .max(Comparator.comparingInt(String::length)).orElse(line);
        String title = session.getMissionTitleKo().replaceAll("(?U)\\s+", " ").strip();
        String summary = title + " — " + detail;
        if (session.getMemorySummary() == null || summary.length() >= session.getMemorySummary().length()) {
            int length = Math.min(400, summary.codePointCount(0, summary.length()));
            session.remember(summary.substring(0, summary.offsetByCodePoints(0, length)));
        }
    }

    public List<NpcMissionDto> records(Long userId, int limit) {
        return transaction.execute(tx -> {
            var recent = sessions.findByUserIdAndOpeningReservedUntilIsNullOrderByUpdatedAtDescIdDesc(userId, PageRequest.of(0, Math.clamp(limit, 1, 100)));
            if (recent.isEmpty()) return List.of();
            var ids = recent.stream().map(NpcMissionSessionEntity::getId).toList();
            var history = turns.findBySessionIdInOrderBySessionIdAscTurnNoAsc(ids).stream()
                    .collect(Collectors.groupingBy(NpcMissionTurnEntity::getSessionId));
            var friendships = new HashMap<String, NpcMissionDto.Friendship>();
            return recent.stream().map(s -> view(s, history.getOrDefault(s.getId(), List.of()),
                    friendships.computeIfAbsent(s.getNpcId(), npc -> currentFriendship(userId, npc)))).toList();
        });
    }

    private NpcMissionDto.Friendship currentFriendship(long userId, String npc) {
        return NpcFriendship.state(sessions.friendshipPoints(userId, npc), 0);
    }

    private NpcMissionDto view(NpcMissionSessionEntity session, List<NpcMissionTurnEntity> history) {
        return view(session, history, currentFriendship(session.getUserId(), session.getNpcId()));
    }

    private static NpcMissionDto view(NpcMissionSessionEntity session, List<NpcMissionTurnEntity> history,
                                      NpcMissionDto.Friendship friendship) {
        var npc = NpcMissionCatalog.fromId(session.getNpcId());
        var conversation = history.stream().map(t -> new Turn(t.getTurnNo(), t.getSpeaker(), t.getMessageEn(),
                t.getTranslationKo(), t.getTipKo(), t.getSuggestedExpression(), t.getPracticedExpression())).toList();
        var targets = session.getTargetExpressions() == null ? List.<String>of() : session.getTargetExpressions();
        return new NpcMissionDto(session.getId(), npc.id, npc.nameKo, npc.nameEn, npc.roleKo, session.getMissionDate(),
                session.getMissionKey(), session.getMissionTitleKo(), session.getMissionGuideKo(), session.getOpeningEn(),
                session.getOpeningKo(), session.getSuggestedPhrases(), session.getStatus(), session.getClearReasonKo(),
                session.getRewardPoints(), session.getRewardPoints() > 0, session.getClearedAt(), conversation,
                !targets.isEmpty(), targets, session.getPracticeBonusPoints() > 0, session.getPracticeBonusPoints(),
                friendship, NpcEpisode.metadata(session.getEpisodeKey(), session.getEpisodeDay(), session.getEpisodeRewardPoints() > 0),
                new NpcMissionDto.RewardSummary(session.getRewardPoints(), session.getPracticeBonusPoints(),
                        session.getEpisodeRewardPoints(), session.getMilestoneRewardPoints()),
                NpcSmalltalkCatalog.resolve(npc, session.getMissionDate(), session.getSmalltalkPromptKey())
                        .view(session.getSmalltalkDoneAt() != null));
    }
}
