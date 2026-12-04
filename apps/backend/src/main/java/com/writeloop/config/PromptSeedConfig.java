package com.writeloop.config;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.PromptHintItemDto;
import com.writeloop.persistence.PromptCoachProfileEntity;
import com.writeloop.persistence.PromptEntity;
import com.writeloop.persistence.PromptHintEntity;
import com.writeloop.persistence.PromptHintRepository;
import com.writeloop.persistence.PromptRepository;
import com.writeloop.service.PromptCoachProfileSupport;
import com.writeloop.service.PromptHintItemSupport;
import com.writeloop.service.PromptTaskMetaSupport;
import com.writeloop.service.PromptTopicSupport;
import jakarta.persistence.EntityManager;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.IOException;
import java.io.InputStream;
import java.util.List;

@Configuration
public class PromptSeedConfig {

    static final String PROMPT_SEED_RESOURCE = "seed/prompts.json";
    static final String PROMPT_HINT_SEED_RESOURCE = "seed/prompt-hints.json";

    @Bean
    ApplicationRunner promptSeeder(
            PromptRepository promptRepository,
            PromptHintRepository promptHintRepository,
            JdbcTemplate jdbcTemplate,
            PromptCoachProfileSupport promptCoachProfileSupport,
            PromptHintItemSupport promptHintItemSupport,
            PromptTaskMetaSupport promptTaskMetaSupport,
            PromptTopicSupport promptTopicSupport,
            TransactionTemplate transactionTemplate,
            EntityManager entityManager,
            ObjectMapper objectMapper
    ) {
        return args -> transactionTemplate.executeWithoutResult(status -> {
            normalizeLegacyPrompts(jdbcTemplate);
            promptTopicSupport.ensureCatalogSeeded();
            promptTaskMetaSupport.ensureCatalogSeeded();
            backfillNormalizedPromptTopicRefs(jdbcTemplate, promptTopicSupport);

            loadSeededPrompts(objectMapper).forEach(prompt -> {
                upsertSeedPrompt(promptRepository, entityManager, promptTopicSupport, prompt);
            });
            loadSeededHints(objectMapper).forEach(hint -> upsertSeedHint(promptHintRepository, promptHintItemSupport, entityManager, hint));

            promptTaskMetaSupport.backfillMissingProfiles(promptRepository.findAllByOrderByDisplayOrderAsc());

            promptRepository.findAllByOrderByDisplayOrderAsc().forEach(prompt -> {
                if (!promptCoachProfileSupport.shouldRefreshSeededProfile(prompt)) {
                    return;
                }

                PromptCoachProfileEntity profile = prompt.getCoachProfile();
                if (profile == null) {
                    PromptCoachProfileEntity seededProfile = promptCoachProfileSupport.toEntity(
                            prompt,
                            promptCoachProfileSupport.defaultProfileForPrompt(prompt)
                    );
                    prompt.upsertCoachProfile(seededProfile);
                    entityManager.persist(seededProfile);
                    return;
                }

                promptCoachProfileSupport.upsertProfile(
                        prompt,
                        promptCoachProfileSupport.defaultProfileForPrompt(prompt)
                );
            });

            backfillLegacyHintItemsFromRawContent(jdbcTemplate, promptHintItemSupport);

            entityManager.flush();
            promptTaskMetaSupport.validateCompleteSlotContracts(
                    promptRepository.findAllByOrderByDisplayOrderAsc()
            );
        });
    }

    static List<PromptEntity> loadSeededPrompts(ObjectMapper objectMapper) {
        return readSeedResource(objectMapper, PROMPT_SEED_RESOURCE, new TypeReference<List<SeedPrompt>>() { })
                .stream()
                .map(seed -> new PromptEntity(
                        seed.id(),
                        seed.topic(),
                        seed.difficulty(),
                        seed.questionEn(),
                        seed.questionKo(),
                        seed.tip(),
                        seed.displayOrder(),
                        true
                ))
                .toList();
    }

    static List<PromptHintEntity> loadSeededHints(ObjectMapper objectMapper) {
        return readSeedResource(objectMapper, PROMPT_HINT_SEED_RESOURCE, new TypeReference<List<SeedHint>>() { })
                .stream()
                .map(seed -> new PromptHintEntity(
                        seed.id(),
                        seed.promptId(),
                        seed.hintType(),
                        null,
                        seed.content(),
                        seed.displayOrder(),
                        true
                ))
                .toList();
    }

    private static <T> List<T> readSeedResource(
            ObjectMapper objectMapper,
            String resourcePath,
            TypeReference<List<T>> type
    ) {
        try (InputStream in = new ClassPathResource(resourcePath).getInputStream()) {
            return objectMapper.readValue(in, type);
        } catch (IOException e) {
            throw new IllegalStateException("시드 리소스를 읽지 못했습니다: " + resourcePath, e);
        }
    }

    record SeedPrompt(
            String id,
            String topic,
            String difficulty,
            String questionEn,
            String questionKo,
            String tip,
            int displayOrder
    ) {
    }

    record SeedHint(
            String id,
            String promptId,
            String hintType,
            String content,
            int displayOrder
    ) {
    }

    private PromptEntity upsertSeedPrompt(
            PromptRepository promptRepository,
            EntityManager entityManager,
            PromptTopicSupport promptTopicSupport,
            PromptEntity seededPrompt
    ) {
        seededPrompt.assignTopicDetail(
                promptTopicSupport.requireTopicDetail(seededPrompt.getTopicCategory(), seededPrompt.getTopicDetail())
        );
        PromptEntity existing = promptRepository.findById(seededPrompt.getId()).orElse(null);
        if (existing == null) {
            entityManager.persist(seededPrompt);
            return seededPrompt;
        }

        existing.update(
                seededPrompt.getTopic(),
                seededPrompt.getDifficulty(),
                seededPrompt.getQuestionEn(),
                seededPrompt.getQuestionKo(),
                seededPrompt.getTip(),
                seededPrompt.getDisplayOrder(),
                seededPrompt.getActive()
        );
        existing.assignTopicDetail(
                promptTopicSupport.requireTopicDetail(seededPrompt.getTopicCategory(), seededPrompt.getTopicDetail())
        );
        return existing;
    }

    private void upsertSeedHint(
            PromptHintRepository promptHintRepository,
            PromptHintItemSupport promptHintItemSupport,
            EntityManager entityManager,
            PromptHintEntity seededHint
    ) {
        String resolvedTitle = promptHintItemSupport.resolveTitle(
                seededHint.getTitle(),
                seededHint.getHintType(),
                seededHint.getContent()
        );
        List<String> itemContents = promptHintItemSupport.deriveDtos(seededHint).stream()
                .map(PromptHintItemDto::content)
                .toList();
        String normalizedHintType = promptHintItemSupport.normalizeHintType(
                seededHint.getHintType(),
                resolvedTitle,
                itemContents
        );
        PromptHintEntity existing = promptHintRepository.findById(seededHint.getId()).orElse(null);
        if (existing == null) {
            PromptHintEntity normalizedHint = new PromptHintEntity(
                    seededHint.getId(),
                    seededHint.getPromptId(),
                    normalizedHintType,
                    resolvedTitle,
                    null,
                    seededHint.getDisplayOrder(),
                    seededHint.getActive()
            );
            entityManager.persist(normalizedHint);
            promptHintItemSupport.syncHintItems(normalizedHint, itemContents);
            return;
        }

        existing.update(
                normalizedHintType,
                resolvedTitle,
                null,
                seededHint.getDisplayOrder(),
                seededHint.getActive()
        );
        promptHintItemSupport.syncHintItems(existing, itemContents);
    }

    private void backfillLegacyHintItemsFromRawContent(
            JdbcTemplate jdbcTemplate,
            PromptHintItemSupport promptHintItemSupport
    ) {
        Integer contentColumnExists = jdbcTemplate.queryForObject(
                """
                SELECT COUNT(*)
                FROM information_schema.COLUMNS
                WHERE TABLE_SCHEMA = DATABASE()
                  AND TABLE_NAME = 'prompt_hints'
                  AND COLUMN_NAME = 'content'
                """,
                Integer.class
        );

        if (contentColumnExists == null || contentColumnExists == 0) {
            return;
        }

        List<PromptHintEntity> legacyHints = jdbcTemplate.query(
                """
                SELECT id, prompt_id, hint_type, title, content, display_order, is_active
                FROM prompt_hints
                ORDER BY prompt_id, display_order, id
                """,
                (rs, rowNum) -> new PromptHintEntity(
                        rs.getString("id"),
                        rs.getString("prompt_id"),
                        rs.getString("hint_type"),
                        rs.getString("title"),
                        rs.getString("content"),
                        rs.getInt("display_order"),
                        rs.getBoolean("is_active")
                )
        );
        promptHintItemSupport.backfillMissingItems(legacyHints);
    }

    private void normalizeLegacyPrompts(JdbcTemplate jdbcTemplate) {
        jdbcTemplate.update("UPDATE prompts SET difficulty = 'A' WHERE difficulty IN ('A1', 'A2')");
        jdbcTemplate.update("UPDATE prompts SET difficulty = 'B' WHERE difficulty IN ('B1', 'B2')");
        jdbcTemplate.update("UPDATE prompts SET difficulty = 'C' WHERE difficulty IN ('C1', 'C2')");

        migrateLegacyPrompt(jdbcTemplate, "prompt-1", "prompt-a-4", "I", 10);
        migrateLegacyPrompt(jdbcTemplate, "prompt-2", "prompt-b-4", "B", 11);
        migrateLegacyPrompt(jdbcTemplate, "prompt-3", "prompt-b-5", "B", 12);
    }

    private void backfillNormalizedPromptTopicRefs(
            JdbcTemplate jdbcTemplate,
            PromptTopicSupport promptTopicSupport
    ) {
        if (!columnExists(jdbcTemplate, "prompts", "topic_detail_id")) {
            return;
        }

        boolean hasLegacyTopic = columnExists(jdbcTemplate, "prompts", "topic");
        boolean hasSplitTopicCategory = columnExists(jdbcTemplate, "prompts", "topic_category");
        boolean hasSplitTopicDetail = columnExists(jdbcTemplate, "prompts", "topic_detail");

        if (!hasLegacyTopic && !(hasSplitTopicCategory && hasSplitTopicDetail)) {
            return;
        }

        StringBuilder sql = new StringBuilder("""
                SELECT id, topic_detail_id
                """);
        if (hasLegacyTopic) {
            sql.append(", topic");
        }
        if (hasSplitTopicCategory) {
            sql.append(", topic_category");
        }
        if (hasSplitTopicDetail) {
            sql.append(", topic_detail");
        }
        sql.append("""
                
                FROM prompts
                WHERE topic_detail_id IS NULL
                ORDER BY display_order, id
                """);

        jdbcTemplate.query(
                sql.toString(),
                rs -> {
                    if (rs.getObject("topic_detail_id") != null) {
                        return;
                    }

                    String topicCategory = hasSplitTopicCategory ? rs.getString("topic_category") : "";
                    String topicDetail = hasSplitTopicDetail ? rs.getString("topic_detail") : "";
                    if (!hasText(topicCategory) || !hasText(topicDetail)) {
                        PromptEntity.TopicParts topicParts = PromptEntity.splitTopic(hasLegacyTopic ? rs.getString("topic") : "");
                        topicCategory = topicParts.category();
                        topicDetail = topicParts.detail();
                    }

                    String promptId = rs.getString("id");
                    promptTopicSupport.findTopicDetail(topicCategory, topicDetail)
                            .ifPresent(detail -> jdbcTemplate.update(
                                    "UPDATE prompts SET topic_detail_id = ? WHERE id = ?",
                                    detail.getId(),
                                    promptId
                            ));
                }
        );
    }

    private boolean columnExists(JdbcTemplate jdbcTemplate, String tableName, String columnName) {
        Integer count = jdbcTemplate.queryForObject(
                """
                SELECT COUNT(*)
                FROM information_schema.COLUMNS
                WHERE TABLE_SCHEMA = DATABASE()
                  AND TABLE_NAME = ?
                  AND COLUMN_NAME = ?
                """,
                Integer.class,
                tableName,
                columnName
        );
        return count != null && count > 0;
    }

    private boolean hasText(String value) {
        return value != null && !value.trim().isBlank();
    }

    private void migrateLegacyPrompt(
            JdbcTemplate jdbcTemplate,
            String oldId,
            String newId,
            String difficulty,
            int displayOrder
    ) {
        Integer oldCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM prompts WHERE id = ?",
                Integer.class,
                oldId
        );
        if (oldCount == null || oldCount == 0) {
            return;
        }

        Integer newCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM prompts WHERE id = ?",
                Integer.class,
                newId
        );

        jdbcTemplate.update("UPDATE answer_sessions SET prompt_id = ? WHERE prompt_id = ?", newId, oldId);
        jdbcTemplate.update("UPDATE coach_interactions SET prompt_id = ? WHERE prompt_id = ?", newId, oldId);

        if (newCount != null && newCount > 0) {
            jdbcTemplate.update("DELETE FROM prompts WHERE id = ?", oldId);
            return;
        }

        jdbcTemplate.update(
                "UPDATE prompts SET id = ?, difficulty = ?, display_order = ? WHERE id = ?",
                newId,
                difficulty,
                displayOrder,
                oldId
        );
    }
}
