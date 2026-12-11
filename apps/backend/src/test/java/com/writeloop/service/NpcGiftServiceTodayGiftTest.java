package com.writeloop.service;

import com.writeloop.persistence.NpcMissionSessionRepository;
import com.writeloop.persistence.WardrobeItemRepository;
import org.junit.jupiter.api.Test;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;

import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

class NpcGiftServiceTodayGiftTest {
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final NpcGiftService service = new NpcGiftService(jdbc, mock(LoopPointService.class),
            mock(NpcMissionSessionRepository.class), mock(WardrobeService.class), mock(WardrobeItemRepository.class),
            mock(LobbyLayoutService.class), mock(FurnitureOwnershipService.class));

    @Test
    void giftContextLookupFailureLeavesTheReplyWithoutGiftContext() {
        when(jdbc.query(anyString(), any(RowMapper.class), any(), any(), any()))
                .thenThrow(new QueryTimeoutException("slow"));

        assertThat(service.todayGiftKo(1, NpcMissionCatalog.OLIVER, LocalDate.of(2026, 12, 11))).isEmpty();
    }
}
