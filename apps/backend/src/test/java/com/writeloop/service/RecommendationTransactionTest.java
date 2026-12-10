package com.writeloop.service;

import com.writeloop.dto.DailyDifficultyDto;
import com.writeloop.dto.PromptRecommendationItemDto;
import com.writeloop.persistence.AnswerAttemptRepository;
import com.writeloop.persistence.AnswerSessionRepository;
import com.writeloop.persistence.PromptEntity;
import com.writeloop.persistence.PromptHintRepository;
import com.writeloop.persistence.PromptRecommendationExposureRepository;
import com.writeloop.persistence.PromptRepository;
import com.writeloop.persistence.SavedExpressionRepository;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@SpringJUnitConfig(RecommendationTransactionTest.Config.class)
@MockitoBean(types = {PromptHintRepository.class, AnswerSessionRepository.class, AnswerAttemptRepository.class,
        SavedExpressionRepository.class, com.writeloop.persistence.PromptHintItemRepository.class, PromptTaskMetaSupport.class,
        PromptRecommendationTimingRecorder.class})
class RecommendationTransactionTest {

    @TestConfiguration
    @EnableTransactionManagement
    @Import({TodayQuestionRecommendationService.class, RecommendationReader.class, RecommendationScorer.class,
            RecommendationExposureService.class})
    static class Config {
        @Bean
        DataSourceTransactionManager transactionManager(DataSource dataSource) {
            return new DataSourceTransactionManager(dataSource);
        }
    }

    @Autowired
    private TodayQuestionRecommendationService recommendations;
    @MockitoBean
    private SavedExpressionReviewPlan reviewPlan;
    @MockitoBean
    private DataSource dataSource;
    @MockitoBean
    private PromptRepository prompts;
    @MockitoBean
    private PromptCoachProfileSupport coachProfile;
    @MockitoBean
    private PromptRecommendationExposureRepository exposures;

    @ParameterizedTest
    @ValueSource(strings = {"FEATURED", "PREPICK_FEATURED"})
    void commitsReadOnlyScoringBeforeWritingTheReturnedItem(String exposureSlot) throws SQLException {
        when(reviewPlan.today(7L)).thenAnswer(call -> {
            assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
            return new SavedExpressionReviewPlan.Plan(java.time.LocalDate.now(), List.of());
        });
        Connection read = mock(Connection.class);
        Connection write = mock(Connection.class);
        when(dataSource.getConnection()).thenReturn(read, write);

        String id = "transaction-prompt";
        var prompt = new PromptEntity(id, "Routine", "Lunch", "A", "What do you eat?", "질문", "", 1, true);
        when(prompts.findAllActiveByDifficultyOrderByDisplayOrderAsc("A")).thenReturn(List.of(prompt));
        when(coachProfile.toDto(prompt)).thenAnswer(invocation -> {
            assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isTrue();
            assertThat(TransactionSynchronizationManager.isCurrentTransactionReadOnly()).isTrue();
            return null;
        });
        when(exposures.insertIfAbsent(any(), any(), any(), any(), any(), any(), any(), any(), any())).thenAnswer(invocation -> {
            verify(read).commit();
            assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isTrue();
            assertThat(TransactionSynchronizationManager.isCurrentTransactionReadOnly()).isFalse();
            return 1;
        });

        PromptRecommendationItemDto featured = exposureSlot.equals("FEATURED")
                ? recommendations.recommend(DailyDifficultyDto.A, 7L, null).featured()
                : recommendations.recommendFeatured(DailyDifficultyDto.A, 7L, null).featured();

        assertThat(featured.prompt().id()).isEqualTo(id);
        assertThat(featured.slot()).isEqualTo("FEATURED");
        assertThat(featured.score()).isEqualTo(70);
        assertThat(featured.reasonCode()).isEqualTo("TOPIC_FRESH");
        assertThat(featured.reasonFacts()).containsExactly("topic-detail-not-used-in-7d");
        verify(coachProfile, atLeastOnce()).toDto(prompt);
        verify(exposures).insertIfAbsent(any(), eq(7L), eq(null), eq("A"), eq(id), eq(exposureSlot),
                eq(featured.reasonCode()), eq(featured.score()), any());
        verify(write).commit();
    }
}
