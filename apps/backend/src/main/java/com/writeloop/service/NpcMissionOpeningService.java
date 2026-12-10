package com.writeloop.service;

import com.writeloop.dto.NpcMissionDto.Friendship;
import com.writeloop.dto.NpcMissionDto.VisitQuery;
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
    private final NpcSmalltalkCatalogService smalltalkCatalog;

    private final NpcRelationshipMoodRepository moods;

    private record Generation(NpcLearningContext.Material material, NpcVisitContext visit,
                              Friendship friendship, NpcMeeting meeting, NpcVisitGreeting greeting,
                              NpcMissionCatalog.Mission topic) {}
    private record Claim(NpcMissionSessionEntity session, Generation generation) {}

    long open(long userId, NpcMissionCatalog npc, LocalDate date) {
        return open(userId, npc, date, null, null);
    }

    long open(long userId, NpcMissionCatalog npc, LocalDate date, VisitQuery query, String placeTag) {
        return open(userId, npc, date, query, placeTag, null);
    }

    long openForSmalltalk(long userId, NpcMissionCatalog npc, LocalDate date, String choice) {
        return open(userId, npc, date, null, null, java.util.Objects.requireNonNullElse(choice, ""));
    }

    private long open(long userId, NpcMissionCatalog npc, LocalDate date, VisitQuery query,
                      String placeTag, String choice) {
        var visit = scene.resolve(query == null ? VisitQuery.EMPTY : query);
        var existing = sessions.findByUserIdAndNpcIdAndMissionDate(userId, npc.id, date);
        Claim claim;
        if (existing.isPresent()) {
            claim = existingClaim(existing.get(), npc, visit, query, placeTag, choice);
        } else {
            try {
                claim = transaction.execute(tx -> {
                    var mood = moods.lockRelationship(userId, npc.id);
                    var winner = sessions.lockForDate(userId, npc.id, date);
                    return winner.isPresent() ? savedClaim(winner.get(), npc, choice)
                            : prepare(userId, npc, date, visit, query, placeTag, null, mood.getMood(), choice);
                });
            } catch (DataIntegrityViolationException race) {
                var winner = sessions.findByUserIdAndNpcIdAndMissionDate(userId, npc.id, date).orElseThrow(() -> race);
                claim = existingClaim(winner, npc, visit, query, placeTag, choice);
            }
        }
        var session = claim.session();
        if (session.getOpeningReservedUntil() == null) return session.getId();
        var generation = claim.generation();
        if (generation != null) {
            boolean firstMeeting = generation.meeting() == NpcMeeting.FIRST;
            List<String> memories = firstMeeting ? List.of() : memories(userId, npc.id, date);
            List<NpcUserFactService.CallbackFact> candidates = firstMeeting ? List.of() : callbackFacts(userId, npc.id, date);
            var episode = NpcEpisode.metadata(session.getEpisodeKey(), session.getEpisodeDay(), false);
            OpenAiNpcMissionClient.Opening opening = null;
            try {
                opening = LlmRequestDeadline.within(OpenAiNpcMissionClient.OPENING_DEADLINE,
                        () -> client.opening(npc, generation.material(), memories,
                                candidates.stream().map(NpcUserFactService.CallbackFact::factText).toList(), neighborNews(userId, npc, date),
                                scene.load(userId, generation.visit()), generation.visit(), generation.meeting(),
                                generation.friendship(), episode, generation.greeting(), generation.topic(),
                                visit.visiblePlace(npc, placeTag)));
            } catch (RuntimeException failure) {
                log.warn("Using fixed NPC mission for session {} ({})", session.getId(), failure.getClass().getSimpleName());
            }
            finish(userId, npc.id, session.getId(), session.getOpeningReservedUntil(), opening, candidates);
        } else {
            awaitOpening(session);
        }
        return session.getId();
    }

    private Claim savedClaim(NpcMissionSessionEntity session, NpcMissionCatalog npc, String choice) {
        if (choice != null) smalltalkCatalog.resolve(npc, session.getMissionDate(), session.getSmalltalkPromptKey()).choice(choice);
        return new Claim(session, null);
    }

    private Claim existingClaim(NpcMissionSessionEntity existing, NpcMissionCatalog npc,
                                NpcVisitContext visit, VisitQuery query, String placeTag, String choice) {
        if (query == null || VisitQuery.EMPTY.equals(query)) return savedClaim(existing, npc, choice);
        while (true) {
            var claim = transaction.execute(tx -> {
                var mood = moods.lockRelationship(existing.getUserId(), npc.id);
                var session = sessions.lockById(existing.getId()).orElseThrow();
                if (visit.snapshot().equals(session.getVisitScene()) || session.getOpeningReservedUntil() != null) {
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
                return prepare(session.getUserId(), npc, session.getMissionDate(), visit, query, placeTag, session, mood.getMood(), null);
            });
            if (claim.session().getOpeningReservedUntil() == null || claim.generation() != null
                    || visit.snapshot().equals(claim.session().getVisitScene())) return claim;
            awaitOpening(claim.session());
        }
    }

    private Claim prepare(long userId, NpcMissionCatalog npc, LocalDate date, NpcVisitContext visit,
                          VisitQuery query, String placeTag, NpcMissionSessionEntity session, int mood, String choice) {
        var meeting = NpcMeeting.since(neighborActivity.lastSessionDate(userId, npc.id, date), date);
        var friendship = NpcFriendship.state(sessions.friendshipPoints(userId, npc.id), 0);
        var episode = mood != -2 && !npc.isShop() && meeting != NpcMeeting.FIRST && friendship.level() >= 2 ? nextEpisode(userId, npc, date) : null;
        var recent = sessions.findTop8ByUserIdAndNpcIdAndMissionDateBeforeOrderByMissionDateDesc(userId, npc.id, date);
        var context = NpcStoryletContext.of(npc, date, visit, query, placeTag, friendship.level(), mood, recent);
        var topic = episode == null ? npc.dailyTopic(meeting, visit, context)
                : mood == -1 ? episode.story().seed(episode.day()) : episode.story().opening(episode.day(), context);
        var greeting = npc.openingGreeting(date, visit, meeting, friendship.level());
        var mission = topic.greetedBy(greeting);
        var now = Instant.now().truncatedTo(ChronoUnit.MICROS);
        if (session == null) {
            session = new NpcMissionSessionEntity(userId, npc.id, date, mission.key(), mission.titleKo(),
                    mission.guideKo(), mission.openingEn(), mission.openingKo(), mission.phrases(), now);
            var prompt = smalltalkCatalog.assign(npc, date, context);
            if (choice != null) prompt.choice(choice);
            session.assignSmalltalk(prompt.key());
        } else {
            session.replaceOpening(mission.key(), mission.titleKo(), mission.guideKo(), mission.openingEn(),
                    mission.openingKo(), List.of(), mission.phrases());
        }
        session.visit(visit.snapshot());
        if (episode != null) session.assignEpisode(episode.story().key, episode.day());
        if (mood < 0) {
            var line = NpcMood.of(npc).opening(npc, mood, friendship.level());
            if (episode != null) line = new NpcMood.Line(line.en() + " " + topic.openingEn(), line.ko() + " " + topic.openingKo());
            session.replaceOpening(mission.key(), mission.titleKo(), mission.guideKo(), line.en(), line.ko(),
                    mood == -1 ? learning.load(userId).saved() : List.of(), NpcMood.HINTS);
            sessions.saveAndFlush(session);
            saveOpeningTurn(session);
            return new Claim(session, null);
        }
        var material = learning.loadForMission(userId);
        if (!material.isEmpty()) session.reserveOpening(now.plus(OpenAiNpcMissionClient.OPENING_DEADLINE).plusSeconds(1));
        sessions.saveAndFlush(session);
        if (material.isEmpty()) saveOpeningTurn(session);
        return new Claim(session, new Generation(material, visit, friendship, meeting, greeting, topic));
    }

    private record Chapter(NpcEpisode story, int day) {}

    private Chapter nextEpisode(long userId, NpcMissionCatalog npc, LocalDate date) {
        for (var story : NpcEpisode.values()) {
            if (story.npc != npc) continue;
            int last = sessions.lastClearedDay(userId, npc.id, story.key, date);
            if (last < 3) return new Chapter(story, last + 1);
        }
        return null;
    }

    private void awaitOpening(NpcMissionSessionEntity session) {
        long id = session.getId();
        while (session.getOpeningReservedUntil() != null) {
            if (!session.getOpeningReservedUntil().isAfter(Instant.now())) {
                // 생성 서버가 중단됐더라도 다음 요청이 고정 오프닝을 한 번만 확정한다.
                finish(session.getUserId(), session.getNpcId(), id, session.getOpeningReservedUntil(), null, List.of());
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

    private void finish(long userId, String npcId, long id, Instant reservation, OpenAiNpcMissionClient.Opening opening, List<NpcUserFactService.CallbackFact> candidates) {
        transaction.executeWithoutResult(tx -> {
            var mood = moods.lockRelationship(userId, npcId);
            var session = sessions.lockById(id).orElseThrow();
            if (!reservation.equals(session.getOpeningReservedUntil())) return;
            if (mood.getMood() < 0) {
                var npc = NpcMissionCatalog.fromId(npcId);
                var level = NpcFriendship.state(sessions.friendshipPoints(userId, npcId), 0).level();
                var line = NpcMood.of(npc).opening(npc, mood.getMood(), level);
                session.replaceOpening(session.getMissionKey(), session.getMissionTitleKo(), session.getMissionGuideKo(),
                        line.en(), line.ko(), mood.getMood() == -1 ? learning.load(userId).saved() : List.of(), NpcMood.HINTS);
            } else if (opening != null) {
                session.personalize(opening.titleKo(), opening.guideKo(), opening.openingEn(), opening.openingKo(),
                        opening.targets(), opening.nextSuggestions());
                facts.markMentioned(candidates.stream().map(NpcUserFactService.CallbackFact::id).toList(), session.getMissionDate());
            }
            session.reserveOpening(null);
            saveOpeningTurn(session);
        });
    }

    private List<NpcUserFactService.CallbackFact> callbackFacts(long userId, String npcId, LocalDate date) {
        try {
            return facts.pickCallbackFacts(userId, npcId, date, 2);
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

    List<String> memories(long userId, String npcId, LocalDate date) {
        try {
            return sessions.recentMemories(userId, npcId, date, PageRequest.of(0, 6));
        } catch (DataAccessException failure) {
            log.warn("Previous NPC memories unavailable ({})", failure.getClass().getSimpleName());
            return List.of();
        }
    }

    private record News(String npcId, LocalDate day, LocalDateTime time, String text) {
        static final Comparator<News> BY_TIME = Comparator.comparing(News::day).thenComparing(News::time);
    }

    String neighborNews(long userId, NpcMissionCatalog npc, LocalDate date) {
        try {
            var since = date.minusDays(6);
            var candidates = new ArrayList<News>();
            for (var gift : neighborActivity.gifts(userId, npc.id, since, date)) {
                var item = ItemCatalog.DEFAULT.find(gift.itemType());
                if (item == null) continue;
                String reaction = "FAVORITE".equals(gift.reactionTier()) ? "아주 기뻐했대." : "고마워했대.";
                candidates.add(new News(gift.npcId(), gift.giftDate(), gift.createdAt(),
                        "네가 건넨 " + item.name() + " 선물을 받고 " + reaction));
                break;
            }
            neighborActivity.latestFact(userId, npc.id, since, date).ifPresent(fact ->
                    candidates.add(new News(fact.npcId(), fact.sourceDate(), fact.updatedAt(),
                            "너에 관해 이런 얘기를 들려줬어. “" + fact.factText() + "”")));

            var conversations = neighborActivity.conversations(userId, npc.id, since, date);
            var sessionNews = new ArrayList<News>();
            conversations.stream().map(s -> new News(s.npcId(), s.missionDate(), s.createdAt(),
                            NpcEpisode.newsKo(s.episodeKey(), s.episodeDay())))
                    .filter(n -> !n.text().isBlank()).max(News.BY_TIME).ifPresent(sessionNews::add);
            conversations.stream().filter(s -> s.memorySummary() != null)
                    .map(s -> new News(s.npcId(), s.missionDate(), s.updatedAt(), memoryNews(s.memorySummary())))
                    .filter(n -> !n.text().isBlank()).max(News.BY_TIME).ifPresent(sessionNews::add);
            // 다른 출처가 있으면 대화에서는 한 건만, 없으면 예전처럼 장면과 기억을 함께 전한다.
            if (candidates.isEmpty()) candidates.addAll(sessionNews);
            else sessionNews.stream().max(News.BY_TIME).ifPresent(candidates::add);

            return tellNews(candidates);
        } catch (RuntimeException failure) {
            // 이웃 소식은 선택 보조 맥락이다. 어떤 오류든 본 오프닝·대화를 막지 않는다.
            log.warn("Neighbor news unavailable ({})", failure.getClass().getSimpleName());
            return "";
        }
    }

    private static String tellNews(List<News> candidates) {
        var news = new StringBuilder();
        String previous = null;
        for (var story : candidates.stream().sorted(News.BY_TIME.reversed()).limit(2).toList()) {
            if (!news.isEmpty()) news.append(' ');
            if (!story.npcId().equals(previous)) {
                news.append(NpcMissionCatalog.fromId(story.npcId()).nameKo)
                        .append(previous == null ? " 소식이야. " : " 소식도 있어. ");
            }
            news.append(story.text());
            previous = story.npcId();
        }
        return news.toString();
    }

    private static String memoryNews(String summary) {
        String memory = summary.replaceAll("(?U)\\s+", " ").strip();
        int separator = memory.indexOf(" — ");
        String remark = separator < 0 ? memory : memory.substring(separator + " — ".length());
        return remark.isBlank() ? "" : "이런 말도 오갔대. “" + remark + "”";
    }
}
