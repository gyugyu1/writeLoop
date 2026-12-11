package com.writeloop.service;

import com.writeloop.exception.NpcGiftDeclined;
import com.writeloop.persistence.ExpressionPracticeSource;
import com.writeloop.dto.LobbyLayoutDto;
import com.writeloop.dto.NpcMissionDto;
import com.writeloop.dto.WardrobeDto;
import com.writeloop.dto.NpcMissionDto.ReplyResponse;
import com.writeloop.dto.NpcMissionDto.Turn;
import com.writeloop.dto.NpcMissionDto.SuggestedPhraseHint;
import com.writeloop.exception.ApiException;
import com.writeloop.persistence.LoopPointBalanceEntity;
import com.writeloop.persistence.NpcMissionSessionEntity;
import com.writeloop.persistence.NpcMissionSessionRepository;
import com.writeloop.persistence.NpcMissionTurnEntity;
import com.writeloop.persistence.NpcRelationshipMood;
import com.writeloop.persistence.NpcRelationshipMoodRepository;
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
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class NpcMissionService {
    private static final int MAX_USER_TURNS = NpcMissionDto.DEFAULT_MAX_USER_TURNS;
    /** 사과(repair) 시도는 이웃마다 하루 이만큼만 LLM으로 판단한다. */
    static final int MAX_REPAIRS_PER_DAY = 5;
    private static final Pattern BLANK_MESSAGE = Pattern.compile("[\\p{IsWhite_Space}\\p{javaWhitespace}]*");
    private final NpcRelationshipMoodRepository moods;
    private final NpcMissionSessionRepository sessions;
    private final NpcMissionTurnRepository turns;
    private final LoopPointService points;
    private final OpenAiNpcMissionClient client;
    private final TransactionTemplate transaction;
    private final NpcMissionOpeningService openings;
    private final NpcSceneContext scene;
    private final NpcMissionRewards rewards;
    private final SavedExpressionPracticeService expressionPractice;
    private final NpcUserFactService facts;
    private final NpcGiftService gifts;
    private final NpcNeighborGiftService neighborGifts;
    private final NpcKeepsakeService keepsakes;
    private final NpcSmalltalkCatalogService smalltalkCatalog;
    private final NpcRevisitGreetings greetings;
    private final NpcLearningContext learning;

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public NpcMissionDto today(Long userId, String npcId, NpcMissionDto.VisitQuery visit, String placeTag, boolean moodUx) {
        var npc = NpcMissionCatalog.fromId(npcId);
        var date = points.seoulToday();
        while (true) {
            long id = openings.open(userId, npc, date, visit, placeTag);
            var ready = transaction.execute(tx -> {
                var mood = moods.lockRelationship(userId, npc.id);
                var session = lock(id);
                return session.getOpeningReservedUntil() == null
                        ? visitOpening(interactionView(session, currentFriendship(userId, npc.id)), moodUx,
                                NpcMood.sameDay(mood, date)) : null;
            });
            if (ready != null) return ready;
        }
    }

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public NpcMissionDto.GiftReplyResponse gift(long userId, String npcId, NpcMissionDto.GiftRequest request) {
        var npc = NpcMissionCatalog.fromId(npcId, HttpStatus.BAD_REQUEST);
        var date = points.seoulToday();
        transaction.executeWithoutResult(tx -> {
            var mood = moods.lockRelationship(userId, npc.id);
            requireGiftLevel(userId, npc);
            if (mood.getMood() < 0) validateGift(userId, npc, date, request, true, NpcMood.sameDay(mood, date));
        });
        points.ensureAccount(userId);
        var result = transaction.execute(tx -> giveIfSessionReady(userId, npc, date, request));
        if (result != null) return result;
        // 오프닝의 외부 호출·대기는 잠금 밖에서 한다. 돌아오면 소유와 일일 횟수를 다시 확인한다.
        openings.open(userId, npc, date);
        var opened = transaction.execute(tx -> giveIfSessionReady(userId, npc, date, request));
        if (opened == null) throw new ResponseStatusException(HttpStatus.CONFLICT, "대화를 다시 열어 주세요.");
        return opened;
    }

    private NpcMissionDto.GiftReplyResponse giveIfSessionReady(long userId, NpcMissionCatalog npc,
                                                               LocalDate date, NpcMissionDto.GiftRequest request) {
        var mood = moods.lockRelationship(userId, npc.id);
        var balance = points.lockAccount(userId);
        var session = sessions.lockForDate(userId, npc.id, date).orElse(null);
        requireGiftLevel(userId, npc);
        boolean negative = mood.getMood() < 0;
        var gift = validateGift(userId, npc, date, request, negative, NpcMood.sameDay(mood, date));
        if (session == null || session.getOpeningReservedUntil() != null) return null;
        var reaction = NpcGiftCatalog.valueOf(npc.name()).reaction(gift.itemType());
        gifts.record(userId, npc, date, gift, reaction.tier());
        var friendship = rewards.awardGift(session, balance, reaction.tier().points);
        var updated = interactionView(session, friendship);
        WardrobeDto wardrobe = null;
        LobbyLayoutDto layout = null;
        if (gift.kind().equals("wearable")) {
            wardrobe = gifts.consumeWearable(userId, gift.itemType());
        } else {
            layout = gifts.consumeFurniture(userId, gift.itemId());
        }
        return new NpcMissionDto.GiftReplyResponse(reaction.en(), reaction.ko(), reaction.tier().name(), updated,
                balance.getBalance(), friendship.leveledUp(), updated.grantedKeepsake(), wardrobe, layout);
    }

    private NpcMissionDto.GiftCandidate validateGift(long userId, NpcMissionCatalog npc, LocalDate date,
                                                     NpcMissionDto.GiftRequest request, boolean negative, boolean sameDay) {
        var gift = gifts.requireGift(userId, npc, date, request, negative);
        if (negative) {
            var refusal = NpcMood.of(npc).decline.since(sameDay);
            throw new NpcGiftDeclined(refusal.en(), refusal.ko());
        }
        return gift;
    }

    private void requireGiftLevel(long userId, NpcMissionCatalog npc) {
        if (currentFriendship(userId, npc.id).level() < NpcFriendship.ACQUAINTANCE.level()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "NPC_GIFT_FRIENDSHIP_LOCKED",
                    "이 이웃과 조금 더 가까워지면 선물을 건넬 수 있어요.");
        }
    }

    private record Reservation(NpcMissionDto session, Instant until, boolean finalTurn, NpcMissionDto.VisitQuery visit,
                               int mood, long revision, boolean repair, ReplyResponse replay, Turn greeting) {}

    private record SmalltalkResult(NpcMissionDto.SmalltalkReplyResponse response, NpcUserFactService.Fact fact, String gossipKey) {}

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public NpcMissionDto.SmalltalkReplyResponse smalltalk(Long userId, String npcId, String choiceKey) {
        var npc = NpcMissionCatalog.fromId(npcId, HttpStatus.BAD_REQUEST);
        var date = points.seoulToday();
        long id = openings.openForSmalltalk(userId, npc, date, choiceKey);
        if (moodOf(userId, npc.id) == -2) {
            var declined = transaction.execute(tx -> {
                var mood = moods.lockRelationship(userId, npc.id);
                return mood.getMood() == -2 ? distantSmalltalk(lock(id), npc, NpcMood.sameDay(mood, date)) : null;
            });
            if (declined != null) return declined.response();
        }
        points.ensureAccount(userId);
        var result = transaction.execute(tx -> {
            var mood = moods.lockRelationship(userId, npc.id);
            var balance = points.lockAccount(userId);
            return finishSmalltalk(lock(id), npc, choiceKey, balance, mood.getMood(), NpcMood.sameDay(mood, date));
        });
        recordFact(userId, result.response().session(), result.fact(), result.gossipKey());
        return result.response();
    }

    private SmalltalkResult finishSmalltalk(NpcMissionSessionEntity session, NpcMissionCatalog npc, String choiceKey,
                                           LoopPointBalanceEntity balance, int mood, boolean sameDay) {
        var prompt = smalltalkCatalog.resolve(npc, session.getMissionDate(), session.getSmalltalkPromptKey());
        boolean first = session.getSmalltalkDoneAt() == null;
        var choice = prompt.choice(first ? choiceKey : session.getSmalltalkChoiceKey());
        if (mood == -2) return distantSmalltalk(session, npc, sameDay);
        var award = rewards.awardSmalltalk(session, balance);
        if (first) session.completeSmalltalk(prompt.key(), choice.key(), award.earned(), Instant.now());
        var updated = interactionView(session, award.friendship());
        var line = mood == -1 ? NpcMood.of(npc).reserved.since(sameDay) : new NpcMood.Line(choice.replyEn(), choice.replyKo());
        var response = new NpcMissionDto.SmalltalkReplyResponse(line.en(), line.ko(), updated,
                award.balance(), award.earned() > 0, award.friendship().leveledUp(), award.furnitureBuffBonus());
        if (!first || choice.fact() == null) return new SmalltalkResult(response, null, null);
        var fact = choice.fact();
        var reviewed = NpcSmalltalkCatalog.publicChoice(npc, prompt.key() + "/" + choice.key(), fact);
        boolean share = mood == 0 && !openings.firstMeeting(session.getUserId(), npc.id, session.getMissionDate(), session.getMissionKey());
        return reviewed.map(entry -> new SmalltalkResult(response, entry.fact(), share ? entry.gossipKey() : null))
                .orElseGet(() -> new SmalltalkResult(response,
                        NpcUserFactService.Fact.normalized(fact.category(), fact.factKey(), fact.factText()), null));
    }

    private SmalltalkResult distantSmalltalk(NpcMissionSessionEntity session, NpcMissionCatalog npc, boolean sameDay) {
        session.finishConversation(true);
        var view = view(session, turns.findBySessionIdOrderByTurnNo(session.getId()));
        // 서먹해진 날이 지났으면 "아까"를 "지난번"으로 바꿔 말한다.
        var line = NpcMood.of(npc).boundary(npc, -2, view.friendship().level()).since(sameDay);
        return new SmalltalkResult(new NpcMissionDto.SmalltalkReplyResponse(line.en(), line.ko(), view,
                null, false, false, null), null, null);
    }

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public ReplyResponse reply(Long userId, String npcId, NpcMissionDto.ReplyRequest request, boolean moodUx) {
        String message = request == null ? null : request.message();
        if (message == null || message.codePointCount(0, message.length()) > 400
                || BLANK_MESSAGE.matcher(message).matches()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "답장은 1~400자로 적어 주세요.");
        }
        var npc = NpcMissionCatalog.fromId(npcId);
        if (request.mode() != null && !"repair".equals(request.mode())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "대화 방식을 확인해 주세요.");
        }
        var reservation = reserveReady(userId, npc, request, moodUx);
        if (reservation.replay() != null) return reservation.replay();
        long sessionId = reservation.session().sessionId();
        String input = message.strip();
        return LlmRequestDeadline.within(OpenAiNpcMissionClient.DEADLINE, () -> {
            try {
                boolean limited = reservation.repair() || reservation.mood() == -2;
                boolean firstMeeting = !limited && openings.firstMeeting(userId, npc.id,
                        reservation.session().missionDate(), reservation.session().missionKey());
                var date = reservation.session().missionDate();
                var memories = limited || firstMeeting ? List.<String>of() : openings.memories(userId, npc.id, date);
                boolean warm = !limited && !firstMeeting && reservation.mood() == 0;
                var remembered = warm ? openings.conversationFacts(userId, npc.id, date) : List.<String>of();
                String gift = warm ? gifts.todayGiftKo(userId, npc, date) : "";
                var answer = client.reply(npc, reservation.session(), input, memories, remembered, gift,
                        limited || firstMeeting || reservation.mood() < 0 ? "" : replyNews(userId, npc, reservation), reservation.finalTurn(),
                        reservation.visit(), scene.resolve(NpcMissionDto.VisitQuery.EMPTY).timeOfDay());
                String practiced = NpcPracticeMatch.verified(reservation.session().targetExpressions(), answer.usedTarget(), input);
                var transition = NpcMood.of(npc).apply(reservation.mood(), answer.learnerTone(), reservation.repair());
                if (!transition.protectedTurn()) points.ensureAccount(userId);
                var response = transaction.execute(tx -> finish(userId, reservation, request, answer, practiced, transition, moodUx));
                if (!transition.protectedTurn()) {
                    expressionPractice.record(userId, ExpressionPracticeSource.NPC_MISSION, input,
                            () -> ExpressionReviewEvidence.npc(response.userTurnId(), reservation.session(), request.reviewContext()));
                    recordFact(userId, reservation.session(), answer.rememberedFact(), null);
                }
                return personalizeGift(npc, response.reply(), answer);
            } catch (RuntimeException failure) {
                transaction.executeWithoutResult(tx -> sessions.releaseReply(sessionId, reservation.until()));
                throw failure;
            }
        });
    }

    // 지급과 기본 대사는 이미 같은 트랜잭션으로 저장됐다. 표현을 다듬는 동안 계정 잠금을 잡지 않는다.
    private ReplyResponse personalizeGift(NpcMissionCatalog npc, ReplyResponse response, OpenAiNpcMissionClient.Answer answer) {
        if (response.neighborGift() == null) return response;
        try {
            var line = LlmRequestDeadline.within(OpenAiNpcMissionClient.OPENING_DEADLINE,
                    () -> client.giftLine(npc, response.neighborGift(), answer));
            var session = response.session();
            var history = new ArrayList<>(session.turns());
            var turn = history.getLast();
            var changed = transaction.execute(tx -> neighborGifts.updateLine(session.sessionId(), turn.turnNo(), line.en(), line.ko()));
            if (!Boolean.TRUE.equals(changed)) return response;
            var gift = response.neighborGift().withMessage(line.en(), line.ko());
            history.set(history.size() - 1, turn.withNeighborGift(gift));
            return response.withNeighborGift(gift).withSession(session.withTurns(List.copyOf(history)));
        } catch (RuntimeException failure) {
            log.warn("Using saved gift dialogue for session {} ({})", response.session().sessionId(), failure.getClass().getSimpleName());
            return response;
        }
    }

    private String replyNews(long userId, NpcMissionCatalog npc, Reservation reservation) {
        var visit = reservation.visit();
        // Stored snapshots also contain renderer defaults. Only VILLAGE can prove an explicit location.
        var confirmed = new NpcMissionDto.VisitQuery(visit.weather(), null,
                "VILLAGE".equals(visit.location()) ? "VILLAGE" : null, visit.activity());
        var session = reservation.session();
        var episode = session.episode();
        var context = NpcMemoryContext.of(npc, session.missionKey(), episode == null ? null : episode.key(),
                episode == null ? null : episode.day(), scene.resolve(visit), confirmed, null);
        return openings.neighborNews(userId, npc, session.missionDate(), context);
    }

    private void recordFact(long userId, NpcMissionDto session, NpcUserFactService.Fact fact, String gossipKey) {
        if (fact == null) return;
        try {
            facts.recordFact(userId, session.npcId(), fact, gossipKey, session.missionDate());
        } catch (RuntimeException failure) {
            log.warn("NPC fact not saved for session {} ({})", session.sessionId(), failure.getClass().getSimpleName());
        }
    }

    private Reservation reserveReady(long userId, NpcMissionCatalog npc, NpcMissionDto.ReplyRequest request, boolean moodUx) {
        while (true) {
            long id = request.sessionId() == null ? openings.open(userId, npc, points.seoulToday()) : request.sessionId();
            var reserved = transaction.execute(tx -> reserve(userId, npc, id, request, moodUx));
            if (reserved != null) return reserved;
            openings.open(userId, npc, points.seoulToday());
        }
    }

    private Reservation reserve(long userId, NpcMissionCatalog npc, long id, NpcMissionDto.ReplyRequest request, boolean moodUx) {
        var mood = moods.lockRelationship(userId, npc.id);
        var session = sessions.lockOwned(id, userId, npc.id).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "대화를 찾을 수 없어요."));
        var history = turns.findBySessionIdOrderByTurnNo(id);
        String key = request.requestId() == null ? null : request.requestId().toString();
        var previous = key != null
                ? history.stream().filter(t -> key.equals(t.getClientRequestId())).findFirst().orElse(null)
                : history.reversed().stream().filter(t -> "USER".equals(t.getSpeaker())).findFirst()
                    .filter(t -> t.getInteractionKind() != null && t.getTipKo() == null
                            && t.getMessageEn().equals(request.message().strip())).orElse(null);
        if (previous != null) {
            if (!previous.getMessageEn().equals(request.message().strip())) throw changed();
            var view = view(session, history);
            var exchange = view.turns().stream().filter(t -> t.turnNo() <= previous.getTurnNo() + 1).toList();
            view = view.withTurns(exchange);
            if ("REPAIR".equals(previous.getInteractionKind())) view = repairResponse(view, moodUx);
            return new Reservation(view, null, false, null, mood.getMood(), mood.getRevision(), false,
                    new ReplyResponse(view, null, null, null, List.of()), null);
        }
        if (!session.getMissionDate().equals(points.seoulToday())) throw changed();
        if (session.getOpeningReservedUntil() != null) return null;
        Instant now = Instant.now().truncatedTo(ChronoUnit.MICROS);
        if (session.getReplyReservedUntil() != null && session.getReplyReservedUntil().isAfter(now)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "이전 답장을 기다려 주세요.");
        }
        int used = userTurnCount(history);
        int limit = turnLimit(session, history);
        boolean repair = used >= limit && mood.getMood() < 0;
        if ("repair".equals(request.mode()) && !repair) throw changed();
        if (used >= limit && !repair) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "오늘 이 이웃과 나눌 수 있는 대화를 모두 마쳤어요.");
        }
        if (repair && repairCount(history) >= MAX_REPAIRS_PER_DAY) {
            throw new ApiException(HttpStatus.CONFLICT, "NPC_REPAIR_DAILY_LIMIT",
                    "오늘은 이 이웃에게 마음을 충분히 전했어요. 내일 다시 말을 걸어 보세요.");
        }
        var until = now.plus(OpenAiNpcMissionClient.DEADLINE).plusSeconds(20);
        session.reserveReplyUntil(until);
        var snapshot = view(session, history);
        // Suppress the original sensitive text in later model input while preserving turn numbering.
        var context = new ArrayList<>(snapshot.turns());
        for (int i = 0; i < history.size(); i++) {
            var stored = history.get(i);
            if (stored.getInteractionKind() != null && stored.getTipKo() == null) {
                context.set(i, new Turn(stored.getTurnNo(), "USER", "", null, null, null, null, null));
            }
        }
        // 이미 대화한 뒤의 재방문 인사에 답한 것이면, 그 인사를 마지막 이웃 대사로 두고 답장과 함께 저장한다.
        Turn greeting = null;
        if (!repair && used > 0) {
            var line = greetings.verify(npc, mood.getMood(), snapshot.friendship().level(), request.revisit());
            if (line.isPresent()) {
                greeting = new Turn(context.getLast().turnNo() + 1, "NPC", line.get().en(), line.get().ko(),
                        null, null, null, null);
                context.add(greeting);
            }
        }
        snapshot = snapshot.withTurns(context);
        return new Reservation(snapshot, until, repair || used + 1 >= limit,
                session.getVisitScene() == null ? NpcMissionDto.VisitQuery.EMPTY : session.getVisitScene(),
                mood.getMood(), mood.getRevision(), repair, null, greeting);
    }

    private static ResponseStatusException changed() {
        return new ResponseStatusException(HttpStatus.CONFLICT, "대화가 바뀌었어요. 대화를 다시 열어 주세요.");
    }

    static int userTurnCount(List<NpcMissionTurnEntity> history) {
        return (int) history.stream().filter(NpcMissionTurnEntity::isNormalUserTurn).count();
    }

    static int repairCount(List<NpcMissionTurnEntity> history) {
        return (int) history.stream().filter(t -> "USER".equals(t.getSpeaker()) && "REPAIR".equals(t.getInteractionKind())).count();
    }

    static int turnLimit(NpcMissionSessionEntity session, List<NpcMissionTurnEntity> history) {
        if (Boolean.FALSE.equals(session.getConversationEnded())) return MAX_USER_TURNS;
        int used = 0;
        for (var turn : history) {
            if (!turn.isNormalUserTurn()) continue;
            used++;
            if (session.getConversationEnded() == null && OpenAiNpcMissionClient.isFarewell(turn.getMessageEn())) return used;
        }
        // Before V134 the third reply always closed the conversation.
        return Boolean.TRUE.equals(session.getConversationEnded()) ? used : 3;
    }

    private NpcMissionSessionEntity lock(long id) {
        return sessions.lockById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "대화를 찾을 수 없어요."));
    }

    private record FinishedReply(ReplyResponse reply, Long userTurnId) {}

    private FinishedReply finish(long userId, Reservation reservation, NpcMissionDto.ReplyRequest request,
                                 OpenAiNpcMissionClient.Answer answer, String practiced, NpcMood.Transition transition,
                                 boolean moodUx) {
        String input = request.message().strip();
        var snapshot = reservation.session();
        var mood = moods.lockRelationship(userId, snapshot.npcId());
        var balance = transition.protectedTurn() ? null : points.lockAccount(userId);
        var session = lock(snapshot.sessionId());
        if (!reservation.until().equals(session.getReplyReservedUntil())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "새 답장이 시작됐어요. 대화를 다시 열어 주세요.");
        }
        var friendship = currentFriendship(userId, session.getNpcId());
        var history = turns.findBySessionIdOrderByTurnNo(session.getId());
        boolean closed = userTurnCount(history) >= turnLimit(session, history);
        if (closed != snapshot.conversationEnded() || (request.requestId() != null && history.stream()
                .anyMatch(t -> request.requestId().toString().equals(t.getClientRequestId())))) throw changed();
        if (mood.getRevision() != reservation.revision() || friendship.level() != snapshot.friendship().level()
                || !reservation.until().isAfter(Instant.now())) throw changed();
        var greeting = reservation.greeting();
        if (greeting != null) {
            turns.save(new NpcMissionTurnEntity(session.getId(), greeting.turnNo(), "NPC", greeting.messageEn(),
                    greeting.translationKo(), null, Instant.now().truncatedTo(ChronoUnit.MICROS)));
        }
        if (transition.protectedTurn()) {
            return new FinishedReply(finishRelationship(session, mood, reservation, request, answer, transition, friendship, moodUx), null);
        }
        boolean episodeVisit = session.getEpisodeKey() != null;
        boolean chapter = episodeVisit && answer.cleared() && answer.episodeRelevant();
        var awarded = rewards.award(session, balance, answer.cleared() && session.getClearedAt() == null,
                practiced != null && session.getPracticeBonusPoints() == 0, chapter && !session.hasAdvancedEpisode());
        if (chapter) session.advanceEpisode();
        var now = Instant.now().truncatedTo(ChronoUnit.MICROS);
        session.finishReply(answer.clearReasonKo(), answer.cleared(), awarded.base() == null ? 0 : awarded.base().earned(),
                answer.nextSuggestions(), now);
        if (chapter || (!episodeVisit && (answer.cleared() || practiced != null))) {
            remember(session, answer.memoryNoteKo());
        }
        int next = snapshot.turns().getLast().turnNo() + 1;
        var userTurn = new NpcMissionTurnEntity(session.getId(), next, "USER", input, null, answer.tipKo(), now);
        userTurn.identify(false, request.requestId() == null ? null : request.requestId().toString());
        userTurn.recordPractice(practiced);
        turns.save(userTurn);
        var npc = NpcMissionCatalog.fromId(session.getNpcId());
        var npcTurn = new NpcMissionTurnEntity(session.getId(), next + 1, "NPC",
                answer.replyEn(), answer.replyKo(), null, now);
        npcTurn.recordSuggestion(answer.suggestion());
        turns.save(npcTurn);
        session.finishConversation(reservation.finalTurn() || answer.conversationEnded());
        var grant = mood.getMood() == 0 ? neighborGifts.grant(userId, npc, awarded.friendship().level(), npcTurn.getId())
                : NpcNeighborGiftService.Grant.NONE;
        var reply = new ReplyResponse(interactionView(session, awarded.friendship()),
                awarded.base(), awarded.practice(), awarded.episode(), awarded.milestones(),
                grant.item(), grant.wardrobe(), grant.layout());
        return new FinishedReply(reply, userTurn.getId());
    }

    private ReplyResponse finishRelationship(NpcMissionSessionEntity session, NpcRelationshipMood mood,
            Reservation reservation, NpcMissionDto.ReplyRequest request, OpenAiNpcMissionClient.Answer answer,
            NpcMood.Transition transition, NpcMissionDto.Friendship friendship, boolean moodUx) {
        var now = Instant.now();
        boolean sameDay = NpcMood.sameDay(mood, session.getMissionDate());
        boolean ended = !reservation.repair() && (transition.close() || reservation.finalTurn()
                || (answer.learnerTone() == NpcMood.Tone.APOLOGY && answer.conversationEnded()));
        if (transition.next() != mood.getMood() || transition.penalize()) {
            mood.change(transition.next(), now);
            moods.save(mood);
        }
        if (transition.penalize() && friendship.points() > 0) session.recordFriendship(-1, 0, 0);
        var npc = NpcMissionCatalog.fromId(session.getNpcId());
        var profile = NpcMood.of(npc);
        // 일반 대화 중에 화해했고 대화가 이어지면 하던 이야기로 돌아가는 한마디를 붙인다.
        var line = answer.learnerTone() == NpcMood.Tone.APOLOGY
                ? profile.apology(transition.next(), sameDay, !reservation.repair() && !ended)
                : profile.boundary(npc, transition.next(), friendship.level())
                        .since(NpcMood.sameDay(mood, session.getMissionDate()));
        int next = reservation.session().turns().getLast().turnNo() + 1;
        var userTurn = new NpcMissionTurnEntity(session.getId(), next, "USER", request.message().strip(), null, null, now);
        userTurn.identify(reservation.repair(), request.requestId() == null ? null : request.requestId().toString());
        turns.save(userTurn);
        turns.save(new NpcMissionTurnEntity(session.getId(), next + 1, "NPC", line.en(), line.ko(), null, now));
        if (reservation.repair()) {
            session.finishRepair(now);
        } else {
            session.finishReply(null, false, 0, transition.next() < 0 ? NpcMood.HINTS : List.of(), now);
            session.finishConversation(ended);
        }
        var result = view(session, turns.findBySessionIdOrderByTurnNo(session.getId()));
        if (reservation.repair()) result = repairResponse(result, moodUx);
        return new ReplyResponse(result, null, null, null, List.of());
    }

    private static NpcMissionDto repairResponse(NpcMissionDto view, boolean moodUx) {
        var history = view.turns();
        return view.visit(view.openingEn(), view.openingKo(), NpcMood.HINTS,
                moodUx ? history : history.subList(history.size() - 2, history.size()), 1, true);
    }

    private static NpcMissionDto visitOpening(NpcMissionDto view, boolean moodUx, boolean sameDay) {
        var repair = view.reconciliation();
        if (repair == null) return view;
        var line = new NpcMood.Line(repair.openingEn(), repair.openingKo());
        if (!repair.only() && view.turns().size() == 1 && view.episode() != null && "reserved".equals(view.relationshipTone())) {
            line = new NpcMood.Line(view.openingEn(), view.openingKo());
        }
        if (!moodUx) {
            var decline = NpcMood.of(NpcMissionCatalog.fromId(view.npcId())).decline.since(sameDay);
            line = new NpcMood.Line(line.en() + " " + decline.en(), line.ko() + " " + decline.ko());
        }
        var opening = new Turn(1, "NPC", line.en(), line.ko(), null, null, null, null);
        if (repair.only() && !moodUx) {
            return view.visit(line.en(), line.ko(), repair.hints(), List.of(opening), 1, false);
        }
        return view.visit(line.en(), line.ko(), repair.hints(),
                view.turns().size() == 1 ? List.of(opening) : view.turns(), view.maxUserTurns(), view.conversationEnded());
    }

    static void remember(NpcMissionSessionEntity session, String note) {
        // 사용자 원문은 저장하지 않는다(다음 대화 프롬프트에 그대로 들어가는 것을 막는다). LLM이 쓴 짧은 주제 메모만
        // 남기고, 메모가 없으면 주제 제목만 남긴다. 짧은 후속 메모가 앞의 더 구체적인 기억을 덮지 않는다.
        String title = session.getMissionTitleKo().replaceAll("(?U)\\s+", " ").strip();
        String summary = note == null ? title + " —" : title + " — " + note;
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
            var granted = neighborGifts.bySessionIds(ids);
            var friendships = new HashMap<String, NpcMissionDto.Friendship>();
            var given = gifts.givenOn(userId, points.seoulToday());
            var meanings = recent.stream().anyMatch(s -> s.getTargetExpressions() != null && !s.getTargetExpressions().isEmpty())
                    ? learning.meaningIndex(userId) : Map.<String, String>of();
            return recent.stream().map(s -> view(s, history.getOrDefault(s.getId(), List.of()),
                    friendships.computeIfAbsent(s.getNpcId(), npc -> currentFriendship(userId, npc)),
                    given.contains(s.getNpcId()), null, granted, meanings)).toList();
        });
    }

    private NpcMissionDto.Friendship currentFriendship(long userId, String npc) {
        return NpcFriendship.state(sessions.friendshipPoints(userId, npc), 0);
    }

    private NpcMissionDto view(NpcMissionSessionEntity session, List<NpcMissionTurnEntity> history) {
        return view(session, history, currentFriendship(session.getUserId(), session.getNpcId()),
                gifts.givenOn(session.getUserId(), session.getMissionDate()).contains(session.getNpcId()), null,
                neighborGifts.bySessionIds(List.of(session.getId())), null);
    }

    private NpcMissionDto interactionView(NpcMissionSessionEntity session, NpcMissionDto.Friendship friendship) {
        long user = session.getUserId();
        var date = session.getMissionDate();
        var npc = NpcMissionCatalog.fromId(session.getNpcId());
        var keepsake = moodOf(user, npc.id) == 0 ? keepsakes.grant(user, npc, date, friendship.points()) : null;
        return view(session, turns.findBySessionIdOrderByTurnNo(session.getId()), friendship,
                gifts.givenOn(user, date).contains(npc.id), keepsake, neighborGifts.bySessionIds(List.of(session.getId())), null);
    }

    private int moodOf(long user, String npc) {
        return moods.findById(new NpcRelationshipMood.Key(user, npc)).map(m -> (int) m.getMood()).orElse(0);
    }

    private NpcMissionDto view(NpcMissionSessionEntity session, List<NpcMissionTurnEntity> history,
                               NpcMissionDto.Friendship friendship, boolean giftGivenToday,
                               NpcMissionDto.Keepsake grantedKeepsake, Map<Long, NpcMissionDto.NeighborGift> granted,
                               Map<String, String> meaningIndex) {
        var npc = NpcMissionCatalog.fromId(session.getNpcId());
        var conversation = history.stream().map(t -> new Turn(t.getTurnNo(), t.getSpeaker(), t.getMessageEn(),
                t.getTranslationKo(), t.getTipKo(), t.getSuggestedExpression(), t.getPracticedExpression(), granted.get(t.getId()))).toList();
        int limit = turnLimit(session, history);
        int used = userTurnCount(history);
        var targets = session.getTargetExpressions() == null ? List.<String>of() : session.getTargetExpressions();
        var meanings = targets.isEmpty() ? Map.<String, String>of() : NpcLearningContext.meanings(targets,
                meaningIndex != null ? meaningIndex : learning.meaningIndex(session.getUserId()));
        var phrases = session.getSuggestedPhrases();
        var relation = moods.findById(new NpcRelationshipMood.Key(session.getUserId(), npc.id)).orElse(null);
        int mood = relation == null ? 0 : relation.getMood();
        var profile = NpcMood.of(npc);
        var opening = profile.opening(npc, mood, friendship.level()).since(NpcMood.sameDay(relation, points.seoulToday()));
        return new NpcMissionDto(session.getId(), npc.id, npc.nameKo, npc.nameEn, npc.roleKo, session.getMissionDate(),
                session.getMissionKey(), session.getMissionTitleKo(), session.getMissionGuideKo(), session.getOpeningEn(),
                session.getOpeningKo(), phrases.stream().map(SuggestedPhraseHint::phraseEn).toList(),
                session.getStatus(), session.getClearReasonKo(),
                session.getRewardPoints(), session.getRewardPoints() > 0, session.getClearedAt(), conversation, Math.max(1, limit),
                !targets.isEmpty(), targets, session.getPracticeBonusPoints() > 0, session.getPracticeBonusPoints(),
                friendship, NpcEpisode.metadata(session.getEpisodeKey(), session.getEpisodeDay(), session.getEpisodeRewardPoints() > 0),
                new NpcMissionDto.RewardSummary(session.getRewardPoints(), session.getPracticeBonusPoints(),
                        session.getEpisodeRewardPoints(), session.getMilestoneRewardPoints()),
                mood == -2 ? null : smalltalkCatalog.resolve(npc, session.getMissionDate(), session.getSmalltalkPromptKey())
                        .view(session.getSmalltalkDoneAt() != null), giftGivenToday, grantedKeepsake,
                phrases.stream().filter(p -> p.meaningKo() != null && !p.meaningKo().isBlank()).toList(),
                used >= limit, Integer.valueOf(used).equals(session.getLaroopChanceTurn()) ? session.getLaroopChance() : null,
                NpcMood.tone(mood), profile.impression(mood, friendship.level()),
                mood == 0 ? null : new NpcMissionDto.Reconciliation(used >= limit, opening.en(), opening.ko(), NpcMood.HINTS),
                meanings);
    }
}
