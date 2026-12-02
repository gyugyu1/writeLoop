package com.writeloop.service;

import com.writeloop.dto.LoopPointsRewardDto;
import com.writeloop.dto.NpcMissionDto;
import com.writeloop.dto.NpcMissionDto.ReplyResponse;
import com.writeloop.dto.NpcMissionDto.Turn;
import com.writeloop.persistence.NpcMissionSessionEntity;
import com.writeloop.persistence.NpcMissionSessionRepository;
import com.writeloop.persistence.NpcMissionTurnEntity;
import com.writeloop.persistence.NpcMissionTurnRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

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

    public NpcMissionDto today(Long userId, String npcId) {
        var npc = NpcMissionCatalog.fromId(npcId);
        var date = points.seoulToday();
        try {
            return transaction.execute(tx -> {
                var session = sessions.findByUserIdAndNpcIdAndMissionDate(userId, npc.id, date)
                        .orElseGet(() -> create(userId, npc, date));
                return view(session, turns.findBySessionIdOrderByTurnNo(session.getId()));
            });
        } catch (DataIntegrityViolationException race) {
            // 처음 연 두 요청 중 UNIQUE 키를 먼저 잡은 쪽이 저장한 인사말까지 새 트랜잭션에서 읽는다.
            return transaction.execute(tx -> {
                var session = sessions.findByUserIdAndNpcIdAndMissionDate(userId, npc.id, date).orElseThrow(() -> race);
                return view(session, turns.findBySessionIdOrderByTurnNo(session.getId()));
            });
        }
    }

    private NpcMissionSessionEntity create(Long userId, NpcMissionCatalog npc, LocalDate date) {
        var mission = npc.missionOn(date);
        Instant now = Instant.now();
        var session = sessions.save(new NpcMissionSessionEntity(userId, npc.id, date, mission.key(), mission.titleKo(),
                mission.guideKo(), mission.openingEn(), mission.openingKo(), mission.phrases(), now));
        turns.save(new NpcMissionTurnEntity(session.getId(), 1, "NPC", mission.openingEn(), mission.openingKo(), null, now));
        return session;
    }

    private record Reservation(NpcMissionDto session, Instant until) {}

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public ReplyResponse reply(Long userId, String npcId, String message) {
        if (message == null || message.codePointCount(0, message.length()) > 400
                || BLANK_MESSAGE.matcher(message).matches()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "답장은 1~400자로 적어 주세요.");
        }
        var npc = NpcMissionCatalog.fromId(npcId);
        long sessionId = today(userId, npcId).sessionId();
        var reservation = transaction.execute(tx -> reserve(sessionId));
        String input = message.strip();
        try {
            var answer = LlmRequestDeadline.within(OpenAiNpcMissionClient.DEADLINE,
                    () -> client.reply(npc, reservation.session(), input));
            if (answer.cleared() && reservation.session().clearedAt() == null) {
                points.ensureAccount(userId);
            }
            return transaction.execute(tx -> finish(reservation, input, answer));
        } catch (RuntimeException failure) {
            transaction.executeWithoutResult(tx -> sessions.releaseReply(sessionId, reservation.until()));
            throw failure;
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

    private ReplyResponse finish(Reservation reservation, String input, OpenAiNpcMissionClient.Answer answer) {
        var snapshot = reservation.session();
        var session = lock(snapshot.sessionId());
        if (!reservation.until().equals(session.getReplyReservedUntil())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "새 답장이 시작됐어요. 대화를 다시 열어 주세요.");
        }
        LoopPointsRewardDto reward = null;
        if (answer.cleared() && session.getClearedAt() == null) {
            reward = points.earnNpcMission(session.getUserId(), session.getNpcId(), session.getMissionDate());
        }
        var now = Instant.now().truncatedTo(ChronoUnit.MICROS);
        session.finishReply(answer.clearReasonKo(), answer.cleared(), reward == null ? 0 : reward.earned(), now);
        int next = snapshot.turns().getLast().turnNo() + 1;
        turns.save(new NpcMissionTurnEntity(session.getId(), next, "USER", input, null, answer.tipKo(), now));
        turns.save(new NpcMissionTurnEntity(session.getId(), next + 1, "NPC", answer.replyEn(), answer.replyKo(), null, now));
        return new ReplyResponse(view(session, turns.findBySessionIdOrderByTurnNo(session.getId())), reward);
    }

    public List<NpcMissionDto> records(Long userId, int limit) {
        return transaction.execute(tx -> {
            var recent = sessions.findByUserIdOrderByUpdatedAtDescIdDesc(userId, PageRequest.of(0, Math.clamp(limit, 1, 100)));
            if (recent.isEmpty()) return List.of();
            var ids = recent.stream().map(NpcMissionSessionEntity::getId).toList();
            var history = turns.findBySessionIdInOrderBySessionIdAscTurnNoAsc(ids).stream()
                    .collect(Collectors.groupingBy(NpcMissionTurnEntity::getSessionId));
            return recent.stream().map(s -> view(s, history.getOrDefault(s.getId(), List.of()))).toList();
        });
    }

    private static NpcMissionDto view(NpcMissionSessionEntity session, List<NpcMissionTurnEntity> history) {
        var npc = NpcMissionCatalog.fromId(session.getNpcId());
        var conversation = history.stream().map(t -> new Turn(t.getTurnNo(), t.getSpeaker(), t.getMessageEn(),
                t.getTranslationKo(), t.getTipKo())).toList();
        return new NpcMissionDto(session.getId(), npc.id, npc.nameKo, npc.nameEn, npc.roleKo, session.getMissionDate(),
                session.getMissionKey(), session.getMissionTitleKo(), session.getMissionGuideKo(), session.getOpeningEn(),
                session.getOpeningKo(), session.getSuggestedPhrases(), session.getStatus(), session.getClearReasonKo(),
                session.getRewardPoints(), session.getRewardPoints() > 0, session.getClearedAt(), conversation);
    }
}
