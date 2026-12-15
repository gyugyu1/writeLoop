package com.writeloop.service;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

class AdminMetricsExclusionServiceTest {
    @Test
    void skipsLookupForBlankListsAndBindsOnlyTheSentinel() {
        var jdbc = mock(NamedParameterJdbcTemplate.class);
        var exclusions = new AdminMetricsExclusionService(jdbc, " , ", "");

        assertThat(exclusions.findExcludedUserIds()).isEmpty();
        assertThat(exclusions.idsForNotIn()).containsExactly(-1L);
        verifyNoInteractions(jdbc);
    }
}
