package com.writeloop.persistence;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface PromptRepository extends JpaRepository<PromptEntity, String> {

    @Query("""
            select distinct p
            from PromptEntity p
            join fetch p.topicDetailRef detail
            join fetch detail.category
            left join fetch p.coachProfile
            left join fetch p.taskProfile tp
            left join fetch tp.answerMode
            left join fetch tp.slotAssignments tsa
            left join fetch tsa.slot
            where p.active = true
            order by p.displayOrder asc
            """)
    List<PromptEntity> findAllByActiveTrueOrderByDisplayOrderAsc();

    @Query("""
            select distinct p
            from PromptEntity p
            join fetch p.topicDetailRef detail
            join fetch detail.category
            left join fetch p.coachProfile
            left join fetch p.taskProfile tp
            left join fetch tp.answerMode
            left join fetch tp.slotAssignments tsa
            left join fetch tsa.slot
            where p.active = true and p.difficulty = :difficulty
            order by p.displayOrder asc
            """)
    List<PromptEntity> findAllActiveByDifficultyOrderByDisplayOrderAsc(@Param("difficulty") String difficulty);

    @Query("""
            select distinct p
            from PromptEntity p
            join fetch p.topicDetailRef detail
            join fetch detail.category
            left join fetch p.coachProfile
            left join fetch p.taskProfile tp
            left join fetch tp.answerMode
            left join fetch tp.slotAssignments tsa
            left join fetch tsa.slot
            order by p.displayOrder asc
            """)
    List<PromptEntity> findAllByOrderByDisplayOrderAsc();

    @Override
    @EntityGraph(attributePaths = {
            "topicDetailRef.category", "coachProfile", "taskProfile.answerMode", "taskProfile.slotAssignments.slot"
    })
    List<PromptEntity> findAllById(Iterable<String> ids);

    @Query("""
            select distinct p
            from PromptEntity p
            join fetch p.topicDetailRef detail
            join fetch detail.category
            left join fetch p.coachProfile
            left join fetch p.taskProfile tp
            left join fetch tp.answerMode
            left join fetch tp.slotAssignments tsa
            left join fetch tsa.slot
            where p.id = :promptId
            """)
    Optional<PromptEntity> findByIdWithCoachProfile(@Param("promptId") String promptId);
}
