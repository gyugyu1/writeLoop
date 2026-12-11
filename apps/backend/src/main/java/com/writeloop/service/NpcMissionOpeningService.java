package com.writeloop.service;

import com.writeloop.dto.NpcMissionDto.Friendship;
import com.writeloop.dto.NpcMissionDto.VisitQuery;
import com.writeloop.persistence.NpcRelationshipMood;
import com.writeloop.persistence.NpcRelationshipMoodRepository;
import com.writeloop.persistence.NpcMissionSessionEntity;
import com.writeloop.persistence.NpcMissionSessionRepository;
import com.writeloop.persistence.NpcMissionTurnEntity;
import com.writeloop.persistence.NpcMissionTurnRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

@Slf4j
@Service
@RequiredArgsConstructor
class NpcMissionOpeningService {
    private final NpcMissionSessionRepository sessions;
    private final NpcMissionTurnRepository turns;
    private final NpcLearningContext learning;
    private final NpcSceneContext scene;
    private final OpenAiNpcMissionClient client;
    private final TransactionTemplate transaction;
    private final NpcUserFactService facts;
    private final NpcNeighborActivity neighborActivity;

    private final NpcRelationshipMoodRepository moods;

    /** 첫 생성 뒤 장면이 바뀌어 오프닝을 다시 만들 수 있는 하루 횟수와, 직전 생성 뒤 기다리는 시간. */
    static final int MAX_OPENING_REGENERATIONS = 4;
    static final java.time.Duration OPENING_REGENERATION_COOLDOWN = java.time.Duration.ofMinutes(2);

    private record Generation(NpcLearningContext.Material material, NpcVisitContext visit,
                              Friendship friendship, NpcMeeting meeting, NpcVisitGreeting greeting,
                              NpcMissionCatalog.Mission topic, long moodRevision, List<String> memories,
                              List<NpcUserFactService.CallbackFact> candidates, String news, NpcChatter.Overheard overheard) {}
    private record Claim(NpcMissionSessionEntity session, Generation generation) {}

    long open(long userId, NpcMissionCatalog npc, LocalDate date) {
        return open(userId, npc, date, null, null);
    }

    long open(long userId, NpcMissionCatalog npc, LocalDate date, VisitQuery query, String placeTag) {
        return open(userId, npc, date, query, placeTag, null);
    }

    /** overheard는 방금 엿들은 수다다. 아직 답장하지 않은 오늘 대화면 오프닝을 다시 만들 이유가 된다(하루 횟수·쿨다운 안). */
    long open(long userId, NpcMissionCatalog npc, LocalDate date, VisitQuery query, String placeTag,
              NpcChatter.Overheard overheard) {
        var visit = scene.resolve(query == null ? VisitQuery.EMPTY : query);
        var existing = sessions.findByUserIdAndNpcIdAndMissionDate(userId, npc.id, date);
        Claim claim;
        if (existing.isPresent()) {
            claim = existingClaim(existing.get(), npc, visit, query, placeTag, overheard);
        } else {
            try {
                claim = transaction.execute(tx -> {
                    var mood = moods.lockRelationship(userId, npc.id);
                    var winner = sessions.lockForDate(userId, npc.id, date);
                    return winner.isPresent() ? new Claim(winner.get(), null)
                            : prepare(userId, npc, date, visit, query, placeTag, null, mood, overheard);
                });
            } catch (DataIntegrityViolationException race) {
                var winner = sessions.findByUserIdAndNpcIdAndMissionDate(userId, npc.id, date).orElseThrow(() -> race);
                claim = existingClaim(winner, npc, visit, query, placeTag, overheard);
            }
        }
        var session = claim.session();
        if (session.getOpeningReservedUntil() == null) return session.getId();
        var generation = claim.generation();
        if (generation != null) {
            var candidates = generation.candidates();
            var episode = NpcEpisode.metadata(session.getEpisodeKey(), session.getEpisodeDay(), false);
            OpenAiNpcMissionClient.Opening opening = null;
            try {
                opening = LlmRequestDeadline.within(OpenAiNpcMissionClient.OPENING_DEADLINE,
                        () -> client.opening(npc, generation.material(), generation.memories(),
                                candidates.stream().map(NpcUserFactService.CallbackFact::factText).toList(),
                                generation.news(), generation.overheard(),
                                scene.load(userId, generation.visit()), generation.visit(), generation.meeting(),
                                generation.friendship(), episode, generation.greeting(), generation.topic(),
                                visit.visiblePlace(npc, placeTag)));
            } catch (RuntimeException failure) {
                log.warn("Using fixed NPC mission for session {} ({})", session.getId(), failure.getClass().getSimpleName());
            }
            finish(userId, npc.id, session.getId(), session.getOpeningReservedUntil(), opening, candidates, generation.moodRevision());
        } else {
            awaitOpening(session);
        }
        return session.getId();
    }

    private Claim existingClaim(NpcMissionSessionEntity existing, NpcMissionCatalog npc,
                                NpcVisitContext visit, VisitQuery query, String placeTag, NpcChatter.Overheard overheard) {
        if (overheard == null && (query == null || VisitQuery.EMPTY.equals(query))) return new Claim(existing, null);
        while (true) {
            var pending = overheard;
            var claim = transaction.execute(tx -> {
                var mood = moods.lockRelationship(existing.getUserId(), npc.id);
                var session = sessions.lockById(existing.getId()).orElseThrow();
                // 첫 만남은 정해진 자기소개를 지키므로 엿들은 수다로 오프닝을 다시 만들지 않는다.
                var chatter = pending != null && !firstMeeting(session.getUserId(), npc.id, session.getMissionDate(),
                        session.getMissionKey()) ? pending : null;
                boolean sameScene = visit.snapshot().equals(session.getVisitScene());
                // 장면 없이 수다 키만 왔는데 쓸 수 없으면(첫 만남) 예전처럼 저장된 장면을 건드리지 않는다.
                boolean noScene = query == null || VisitQuery.EMPTY.equals(query);
                if ((sameScene || noScene) && chatter == null || session.getOpeningReservedUntil() != null) {
                    return new Claim(session, null);
                }
                if (session.getReplyReservedUntil() != null && session.getReplyReservedUntil().isAfter(Instant.now())) {
                    return new Claim(session, null);
                }
                // 이미 귀띔을 받은 첫 질문은 다시 방문해도 같은 대사로 유지한다.
                if (session.getLaroopChanceTurn() != null || turns.existsBySessionIdAndSpeaker(session.getId(), "USER")) {
                    session.visit(visit.snapshot());
                    return new Claim(session, null);
                }
                // 장면이 바뀔 때마다 LLM을 다시 부르지 않는다. 쿨다운 중에는 지금 오프닝을 그대로 두고 장면도 남겨 두어
                // 쿨다운이 끝난 뒤 다시 맞춘다. 하루 횟수를 다 쓰면 장면만 기록한다.
                if (!session.mayRegenerateOpening(Instant.now(), MAX_OPENING_REGENERATIONS, OPENING_REGENERATION_COOLDOWN)) {
                    if (session.getOpeningRegenerations() >= MAX_OPENING_REGENERATIONS) session.visit(visit.snapshot());
                    return new Claim(session, null);
                }
                return prepare(session.getUserId(), npc, session.getMissionDate(), visit, query, placeTag, session, mood, chatter);
            });
            if (claim.session().getOpeningReservedUntil() == null || claim.generation() != null
                    || visit.snapshot().equals(claim.session().getVisitScene())) return claim;
            overheard = null; // 다른 요청이 만드는 오프닝을 기다린 뒤에는 같은 수다로 다시 만들지 않는다.
            awaitOpening(claim.session());
        }
    }

    private Claim prepare(long userId, NpcMissionCatalog npc, LocalDate date, NpcVisitContext visit,
                          VisitQuery query, String placeTag, NpcMissionSessionEntity session,
                          NpcRelationshipMood relationship, NpcChatter.Overheard overheard) {
        int mood = relationship.getMood();
        var meeting = NpcMeeting.since(neighborActivity.lastSessionDate(userId, npc.id, date), date);
        var friendship = NpcFriendship.state(sessions.friendshipPoints(userId, npc.id), 0);
        var episode = mood != -2 && meeting != NpcMeeting.FIRST && friendship.level() >= 2 ? nextEpisode(userId, npc, date) : null;
        var recent = sessions.findTop8ByUserIdAndNpcIdAndMissionDateBeforeOrderByMissionDateDesc(userId, npc.id, date);
        var context = NpcStoryletContext.of(npc, date, visit, query, placeTag, friendship.level(), mood, recent);
        var topic = episode == null ? npc.dailyTopic(meeting, visit, context)
                : mood == -1 ? episode.story().seed(episode.day()) : episode.story().opening(episode.day(), context);
        var greeting = npc.openingGreeting(date, visit, meeting, friendship.level());
        var mission = topic.greetedBy(greeting);
        var now = Instant.now().truncatedTo(ChronoUnit.MICROS);
        boolean regeneration = session != null;
        if (session == null) {
            session = new NpcMissionSessionEntity(userId, npc.id, date, mission.key(), mission.titleKo(),
                    mission.guideKo(), mission.openingEn(), mission.openingKo(), mission.phrases(), now);
        } else {
            session.replaceOpening(mission.key(), mission.titleKo(), mission.guideKo(), mission.openingEn(),
                    mission.openingKo(), List.of(), mission.phrases());
        }
        session.visit(visit.snapshot());
        if (episode != null) session.assignEpisode(episode.story().key, episode.day());
        if (mood < 0) {
            var line = NpcMood.of(npc).opening(npc, mood, friendship.level()).since(NpcMood.sameDay(relationship, date));
            if (episode != null) line = new NpcMood.Line(line.en() + " " + topic.openingEn(), line.ko() + " " + topic.openingKo());
            session.replaceOpening(mission.key(), mission.titleKo(), mission.guideKo(), line.en(), line.ko(),
                    mood == -1 ? reservedTargets(userId) : List.of(), NpcMood.HINTS);
            sessions.saveAndFlush(session);
            saveOpeningTurn(session);
            return new Claim(session, null);
        }
        var material = learning.loadForMission(userId);
        boolean firstMeeting = meeting == NpcMeeting.FIRST;
        List<String> memories = firstMeeting ? List.of() : memories(userId, npc.id, date);
        var memoryContext = NpcMemoryContext.of(npc, session.getMissionKey(), session.getEpisodeKey(), session.getEpisodeDay(),
                visit, query, placeTag);
        var candidates = firstMeeting ? List.<NpcUserFactService.CallbackFact>of() : callbackFacts(userId, npc.id, date, memoryContext);
        String news = firstMeeting ? "" : neighborNews(userId, npc, date, memoryContext);
        // 작문·일기·표현함이 비어 있어도 나눌 기억·소식·바깥 장면이 있으면 개인화 오프닝을 만든다(목표 표현 없이).
        // 첫 만남은 정해진 자기소개와 첫 질문을 그대로 쓴다.
        var chatter = firstMeeting ? null : overheard;
        boolean generate = !material.isEmpty() || !firstMeeting && (!memories.isEmpty() || !candidates.isEmpty()
                || !news.isEmpty() || chatter != null || visit.location() == NpcVisitContext.Location.VILLAGE
                && (visit.activity() != null || visit.visiblePlace(npc, placeTag) != null));
        if (generate) {
            session.reserveOpening(now.plus(OpenAiNpcMissionClient.OPENING_DEADLINE).plusSeconds(1));
            session.recordOpeningGeneration(now, regeneration);
        }
        sessions.saveAndFlush(session);
        if (!generate) saveOpeningTurn(session);
        return new Claim(session, new Generation(material, visit, friendship, meeting, greeting, topic,
                relationship.getRevision(), memories, candidates, news, chatter));
    }

    /** 사이가 서먹할 때 보여 줄 목표 표현. 복습 순서로 정제한 저장 표현 1~2개만 쓴다. */
    List<String> reservedTargets(long userId) {
        return learning.loadForMission(userId).saved().stream().limit(2).toList();
    }

    private record Chapter(NpcEpisode story, int day) {}

    private Chapter nextEpisode(long userId, NpcMissionCatalog npc, LocalDate date) {
        for (var story : NpcEpisode.values()) {
            if (story.npc != npc) continue;
            int last = sessions.lastClearedDay(userId, npc.id, story.key, date);
            if (last < story.dayCount()) return new Chapter(story, last + 1);
        }
        return null;
    }

    private void awaitOpening(NpcMissionSessionEntity session) {
        long id = session.getId();
        while (session.getOpeningReservedUntil() != null) {
            if (!session.getOpeningReservedUntil().isAfter(Instant.now())) {
                // 생성 서버가 중단됐더라도 다음 요청이 고정 오프닝을 한 번만 확정한다.
                finish(session.getUserId(), session.getNpcId(), id, session.getOpeningReservedUntil(), null, List.of(), 0);
                return;
            }
            try {
                Thread.sleep(100);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "미션 조회가 중단됐어요.", e);
            }
            session = sessions.findById(id).orElseThrow();
        }
    }

    private void finish(long userId, String npcId, long id, Instant reservation, OpenAiNpcMissionClient.Opening opening,
                        List<NpcUserFactService.CallbackFact> candidates, long moodRevision) {
        transaction.executeWithoutResult(tx -> {
            var mood = moods.lockRelationship(userId, npcId);
            var session = sessions.lockById(id).orElseThrow();
            if (!reservation.equals(session.getOpeningReservedUntil())) return;
            if (mood.getMood() < 0) {
                var npc = NpcMissionCatalog.fromId(npcId);
                var level = NpcFriendship.state(sessions.friendshipPoints(userId, npcId), 0).level();
                var line = NpcMood.of(npc).opening(npc, mood.getMood(), level)
                        .since(NpcMood.sameDay(mood, session.getMissionDate()));
                session.replaceOpening(session.getMissionKey(), session.getMissionTitleKo(), session.getMissionGuideKo(),
                        line.en(), line.ko(), mood.getMood() == -1 ? reservedTargets(userId) : List.of(), NpcMood.HINTS);
            } else if (opening != null && reservation.isAfter(Instant.now()) && mood.getRevision() == moodRevision) {
                session.personalize(opening.titleKo(), opening.guideKo(), opening.openingEn(), opening.openingKo(),
                        opening.targets(), opening.nextSuggestions());
                if (opening.generatedDialogue()) facts.markMentioned(candidates, session.getMissionDate());
            }
            session.reserveOpening(null);
            saveOpeningTurn(session);
        });
    }

    private List<NpcUserFactService.CallbackFact> callbackFacts(long userId, String npcId, LocalDate date, NpcMemoryContext context) {
        try {
            // 오늘 이미 꺼낸 기억이 있으면 다시 만든 오프닝에서도 그 기억을 쓴다. 새 기억을 또 소모하지 않는다.
            var mentioned = facts.mentionedOn(userId, npcId, date);
            if (!mentioned.isEmpty()) return mentioned;
            return facts.pickCallbackFacts(userId, npcId, date, 2, context);
        } catch (DataAccessException failure) {
            log.warn("NPC callback facts unavailable ({})", failure.getClass().getSimpleName());
            return List.of();
        }
    }

    private void saveOpeningTurn(NpcMissionSessionEntity session) {
        if (turns.updateDialogue(session.getId(), 1, session.getOpeningEn(), session.getOpeningKo()) == 1) return;
        turns.save(new NpcMissionTurnEntity(session.getId(), 1, "NPC", session.getOpeningEn(),
                session.getOpeningKo(), null, session.getCreatedAt()));
    }

    boolean firstMeeting(long userId, String npcId, LocalDate date, String missionKey) {
        if ("first-meeting".equals(missionKey)) return true;
        try {
            return neighborActivity.lastSessionDate(userId, npcId, date).isEmpty();
        } catch (DataAccessException failure) {
            log.warn("NPC visit history unavailable ({})", failure.getClass().getSimpleName());
            return true;
        }
    }

    /** 본 대화 답장에 함께 넘길 장기 기억 1~2개. 오늘 꺼낸 기억을 먼저 쓰고, 읽기만 한다. */
    List<String> conversationFacts(long userId, String npcId, LocalDate date) {
        try {
            var mentioned = facts.mentionedOn(userId, npcId, date);
            var chosen = mentioned.isEmpty() ? facts.pickCallbackFacts(userId, npcId, date, 2) : mentioned;
            return chosen.stream().map(NpcUserFactService.CallbackFact::factText).toList();
        } catch (DataAccessException failure) {
            log.warn("NPC conversation facts unavailable ({})", failure.getClass().getSimpleName());
            return List.of();
        }
    }

    private static final java.util.regex.Pattern LATIN_WORD = java.util.regex.Pattern.compile("[A-Za-z]+");

    /** 영어 낱말이 둘 이상이면 사용자 원문 문장으로 본다. 한국어 기억 메모에는 영어 낱말이 거의 없다. */
    static boolean looksLikeRawEnglish(String text) {
        return LATIN_WORD.matcher(text).results().limit(2).count() >= 2;
    }

    /**
     * 예전 기억 요약에는 사용자 원문 문장이 들어 있다. 영어 원문으로 보이는 뒷부분은 떼고 주제만 넘긴다
     * (원문 속 지시문이 다음 대화의 프롬프트로 들어가지 않게 한다).
     */
    static String safeMemory(String summary) {
        int split = summary.indexOf(" — ");
        if (split < 0) return summary;
        String detail = summary.substring(split + 3);
        return looksLikeRawEnglish(detail) ? summary.substring(0, split) : summary;
    }

    List<String> memories(long userId, String npcId, LocalDate date) {
        try {
            return sessions.recentMemories(userId, npcId, date, PageRequest.of(0, 6)).stream()
                    .map(NpcMissionOpeningService::safeMemory).toList();
        } catch (DataAccessException failure) {
            log.warn("Previous NPC memories unavailable ({})", failure.getClass().getSimpleName());
            return List.of();
        }
    }

    private record News(String npcId, LocalDate day, LocalDateTime time, long eventId, List<String> tags, String text) {
        double score(NpcMissionCatalog listener, NpcMemoryContext context, LocalDate today) {
            double recency = Math.pow(2, -ChronoUnit.DAYS.between(day, today) / 3.0);
            return 0.40 * affinity(listener.id, npcId) + 0.40 * context.match(tags) + 0.20 * recency;
        }
    }

    static double affinity(String left, String right) {
        String pair = left.compareTo(right) < 0 ? left + "/" + right : right + "/" + left;
        return switch (pair) {
            case "hazel/milo", "kyle/milo" -> 1.0;
            case "kyle/oliver", "hazel/kyle", "kyle/luna" -> 0.85;
            case "hazel/oliver", "luna/oliver", "hazel/luna" -> 0.75;
            case "milo/oliver", "luna/milo" -> 0.65;
            default -> 0;
        };
    }

    String neighborNews(long userId, NpcMissionCatalog npc, LocalDate date, NpcMemoryContext context) {
        if (npc.isShop()) return "";
        try {
            var since = date.minusDays(6);
            var candidates = new ArrayList<News>();
            for (var gift : neighborActivity.gifts(userId, npc.id, since, date)) {
                var item = ItemCatalog.DEFAULT.find(gift.itemType());
                if (item == null || !item.kind().equals(gift.itemKind())) continue;
                String reaction = switch (gift.reactionTier()) {
                    case "FAVORITE" -> "아주 기뻐했대.";
                    case "LIKED", "NORMAL" -> "고마워했대.";
                    default -> "";
                };
                if (!reaction.isEmpty()) candidates.add(new News(gift.npcId(), gift.giftDate(), gift.createdAt(), gift.id(),
                        item.isFurniture() ? List.of("social", "home") : List.of("social"),
                        "네가 건넨 " + item.name() + " 선물을 받고 " + reaction));
            }
            for (var row : neighborActivity.facts(userId, npc.id, since, date)) {
                var source = NpcMissionCatalog.fromId(row.npcId());
                var fact = NpcUserFactService.Fact.normalized(row.category(), row.factKey(), row.factText(), null,
                        NpcMemoryContext.tags(row.contextTags()));
                NpcGossip.publicNews(source, row.gossipKey(), fact).ifPresent(news ->
                        candidates.add(new News(source.id, row.sourceDate(), row.updatedAt(), row.id(),
                                news.fact().contextTags(), news.newsKo())));
            }
            for (var row : neighborActivity.conversations(userId, npc.id, since, date)) {
                var episode = NpcEpisode.forDay(row.episodeKey(), row.episodeDay());
                if (episode == null || !episode.npc.id.equals(row.npcId())) continue;
                candidates.add(new News(row.npcId(), row.missionDate(), row.clearedAt(), row.id(),
                        NpcMemoryContext.episodeTags(episode, row.episodeDay()), NpcEpisode.newsKo(episode.key, row.episodeDay())));
            }
            var order = Comparator.comparingDouble((News n) -> n.score(npc, context, date)).reversed()
                    .thenComparing(News::day, Comparator.reverseOrder()).thenComparing(News::time, Comparator.reverseOrder())
                    .thenComparing(News::npcId).thenComparing(News::eventId, Comparator.reverseOrder());
            var sources = new java.util.HashSet<String>();
            var result = new StringBuilder();
            for (var story : candidates.stream().filter(n -> affinity(npc.id, n.npcId()) > 0)
                    .sorted(order).toList()) {
                if (!sources.add(story.npcId())) continue;
                if (!result.isEmpty()) result.append(' ');
                result.append(NpcMissionCatalog.fromId(story.npcId()).nameKo)
                        .append(sources.size() == 1 ? " 소식이야. " : " 소식도 있어. ").append(story.text());
                if (sources.size() == 2) break;
            }
            return result.toString();
        } catch (RuntimeException failure) {
            log.warn("Neighbor news unavailable ({})", failure.getClass().getSimpleName());
            return "";
        }
    }
}
