package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.NowInEnglishEntryRequestDto;
import com.writeloop.dto.NowInEnglishEntrySyncRequestDto;
import com.writeloop.persistence.NowInEnglishEntryEntity;
import com.writeloop.persistence.NowInEnglishEntryRepository;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;

import java.util.LinkedHashSet;
import java.util.stream.IntStream;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class NowInEnglishEntryServiceTest {
    @Test
    void syncLoadsExistingEntriesWithOneUserScopedQueryForAll120Ids() {
        var repository = mock(NowInEnglishEntryRepository.class);
        var service = new NowInEnglishEntryService(repository, mock(PlatformTransactionManager.class), new ObjectMapper());
        when(repository.save(any(NowInEnglishEntryEntity.class))).thenAnswer(call -> call.getArgument(0));
        var entries = IntStream.range(0, 120).mapToObj(i -> new NowInEnglishEntryRequestDto(
                "id-" + i, "text", null, null, null, null)).toList();

        service.syncEntries(11L, new NowInEnglishEntrySyncRequestDto(entries));

        verify(repository).findAllByUserIdAndEntryIdIn(11L,
                new LinkedHashSet<>(entries.stream().map(NowInEnglishEntryRequestDto::id).toList()));
        verify(repository, never()).lockForUpdate(anyLong(), any());
        verify(repository, times(120)).save(any(NowInEnglishEntryEntity.class));
    }
}
