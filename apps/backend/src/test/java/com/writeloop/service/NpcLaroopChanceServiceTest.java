package com.writeloop.service;

import com.writeloop.dto.NpcMissionDto.LaroopChanceResponse;
import com.writeloop.dto.NpcMissionDto.LaroopHint;
import com.writeloop.persistence.NpcMissionSessionEntity;
import com.writeloop.persistence.NpcMissionSessionRepository;
import com.writeloop.persistence.NpcMissionTurnEntity;
import com.writeloop.persistence.NpcMissionTurnRepository;
import com.writeloop.persistence.NpcRelationshipMood;
import com.writeloop.persistence.NpcRelationshipMoodRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

/** 늦게 끝난 귀띔 요청이 같은 턴의 다른 예약을 덮어쓰거나 풀지 않는지 본다. */
class NpcLaroopChanceServiceTest {
    private static final long USER = 1L;
    private static final long ID = 7L;
    private static final LocalDate DATE = LocalDate.of(2026, 12, 11);
    private static final LaroopChanceResponse HINT = new LaroopChanceResponse(0, "떠오른 걸 넣어 봐!",
            List.of(new LaroopHint("I love sipping ___", "___ 마시길 좋아해")),
            List.of(new LaroopHint("warm coffee", "따뜻한 커피"), new LaroopHint("on rainy days", "비 오는 날에")));

    private final NpcRelationshipMoodRepository moods = mock(NpcRelationshipMoodRepository.class);
    private final NpcMissionSessionRepository sessions = mock(NpcMissionSessionRepository.class);
    private final NpcMissionTurnRepository turns = mock(NpcMissionTurnRepository.class);
    private final NpcMissionOpeningService openings = mock(NpcMissionOpeningService.class);
    private final LoopPointService points = mock(LoopPointService.class);
    private final OpenAiNpcMissionClient client = mock(OpenAiNpcMissionClient.class);
    private final TransactionTemplate transaction = mock(TransactionTemplate.class);
    private final NpcLaroopChanceService service = new NpcLaroopChanceService(moods, sessions, turns, openings, points,
            client, transaction, mock(NpcRevisitGreetings.class));
    private final NpcMissionSessionEntity session = new NpcMissionSessionEntity(USER, "oliver", DATE, "key", "제목", "안내",
            "Hello there.", "안녕.", List.of(), Instant.now());

    @BeforeEach
    void setUp() {
        when(points.seoulToday()).thenReturn(DATE);
        when(openings.open(USER, NpcMissionCatalog.OLIVER, DATE)).thenReturn(ID);
        when(transaction.execute(any())).thenAnswer(call -> call.<TransactionCallback<?>>getArgument(0).doInTransaction(null));
        when(moods.lockRelationship(USER, "oliver")).thenReturn(new NpcRelationshipMood(USER, "oliver"));
        when(sessions.lockById(ID)).thenReturn(Optional.of(session));
        when(sessions.findById(ID)).thenReturn(Optional.of(session));
        when(turns.findBySessionIdOrderByTurnNo(ID)).thenReturn(List.of(
                new NpcMissionTurnEntity(ID, 1, "NPC", "Hello there.", "안녕.", null, Instant.now())));
    }

    @Test
    void lateOwnerDoesNotOverwriteANewerReservationOfTheSameTurn() {
        // 사과 시도는 턴 번호를 올리지 않는다. 1차 요청이 도는 사이 사과가 끝나고 2차 요청이 같은 턴을 다시 예약한 경우다.
        when(client.laroopChance(anyInt(), anyString(), anyString(), anyString(), anyBoolean())).thenAnswer(call -> {
            session.finishRepair(Instant.now());
            session.reserveLaroopChance(0, "newer");
            return HINT;
        });

        assertThat(service.request(USER, "oliver", "커피", null)).isEqualTo(HINT);

        assertThat(session.getLaroopChanceTurn()).isZero();
        assertThat(session.getLaroopChanceToken()).isEqualTo("newer");
        assertThat(session.getLaroopChance()).isNull();
    }

    @Test
    void failedLateOwnerDoesNotReleaseANewerReservationOfTheSameTurn() {
        // 기다리던 요청이 시간 초과로 예약을 풀고, 다른 재시도가 같은 턴을 다시 예약한 경우다.
        when(client.laroopChance(anyInt(), anyString(), anyString(), anyString(), anyBoolean())).thenAnswer(call -> {
            session.releaseLaroopChance();
            session.reserveLaroopChance(0, "retry");
            throw new IllegalStateException("upstream failed");
        });

        var fallback = service.request(USER, "oliver", "커피", null);

        assertThat(fallback.frames()).isNotEmpty();
        assertThat(session.getLaroopChanceTurn()).isZero();
        assertThat(session.getLaroopChanceToken()).isEqualTo("retry");
    }

    @Test
    void ownerKeepsItsOwnReservationAndSavesTheResult() {
        when(client.laroopChance(anyInt(), anyString(), anyString(), anyString(), anyBoolean())).thenReturn(HINT);

        assertThat(service.request(USER, "oliver", "커피", null)).isEqualTo(HINT);

        assertThat(session.getLaroopChance()).isEqualTo(HINT);
        assertThat(session.getLaroopChanceToken()).isNotBlank();
    }

    @Test
    void interruptedWaiterStopsWithoutReleasingTheOwnersReservation() {
        session.reserveLaroopChance(0, "owner");
        Thread.currentThread().interrupt();
        try {
            assertThatThrownBy(() -> service.request(USER, "oliver", "커피", null))
                    .isInstanceOfSatisfying(ResponseStatusException.class,
                            e -> assertThat(e.getStatusCode().value()).isEqualTo(503));
        } finally {
            assertThat(Thread.interrupted()).isTrue();
        }

        assertThat(session.getLaroopChanceTurn()).isZero();
        assertThat(session.getLaroopChanceToken()).isEqualTo("owner");
        verifyNoInteractions(client);
    }

    @Test
    void waiterDoesNotTakeOrReleaseAReservationThatReplacedTheOneItWaitedFor() {
        session.reserveLaroopChance(0, "owner");
        when(sessions.findById(ID)).thenAnswer(call -> {
            session.reserveLaroopChance(0, "retry");
            session.completeLaroopChance(HINT);
            return Optional.of(session);
        });

        var answer = service.request(USER, "oliver", "커피", null);

        assertThat(answer).isNotEqualTo(HINT);
        assertThat(session.getLaroopChanceToken()).isEqualTo("retry");
        assertThat(session.getLaroopChance()).isEqualTo(HINT);
        verifyNoInteractions(client);
    }
}
