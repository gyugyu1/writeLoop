package com.writeloop.service;

import com.writeloop.dto.NowInEnglishEntryCreateResponseDto;
import com.writeloop.dto.NowInEnglishEntryRequestDto;
import com.writeloop.persistence.UserEntity;
import com.writeloop.persistence.UserRepository;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

class NowInEnglishEntryPointsIntegrationTest extends IntegrationTestSupport {

    @Autowired private NowInEnglishEntryService entries;
    @Autowired private UserRepository users;

    @Test
    void concurrentCreationRewardsOnlyOnceAndPolishingDoesNotEarnPoints() throws Exception {
        String name = UUID.randomUUID().toString();
        Long id = users.save(new UserEntity(name + "@example.com", "encoded", name)).getId();
        var request = new NowInEnglishEntryRequestDto("original", "I walked.", null, null, null, null);
        var barrier = new CyclicBarrier(2);
        Callable<NowInEnglishEntryCreateResponseDto> submit = () -> {
            barrier.await(5, TimeUnit.SECONDS);
            return entries.createEntryWithPoints(id, request);
        };
        try (var executor = Executors.newFixedThreadPool(2)) {
            var first = executor.submit(submit);
            var second = executor.submit(submit);
            assertThat(first.get(10, TimeUnit.SECONDS).loopPoints() == null)
                    .isNotEqualTo(second.get(10, TimeUnit.SECONDS).loopPoints() == null);
        }

        var polished = new NowInEnglishEntryRequestDto("rewrite", "I walked home.", "original", "I walked.", null, null);
        assertThat(entries.createEntryWithPoints(id, polished).loopPoints()).isNull();
        assertThat(entries.createEntryWithPoints(id, request).loopPoints()).isNull();
        assertThat(jdbc.queryForList("""
                select source_key from loop_point_entries where user_id = ? and reason = 'NOW_IN_ENGLISH'
                """, String.class, id)).containsExactly("original");
    }
}
