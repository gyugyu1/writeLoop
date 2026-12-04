package com.writeloop.service;

import com.writeloop.dto.DailyDifficultyDto;
import com.writeloop.dto.PromptRecommendationItemDto;
import com.writeloop.persistence.PromptRecommendationExposureEntity;
import com.writeloop.persistence.PromptRecommendationExposureRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

@Service
@RequiredArgsConstructor
class RecommendationExposureService {

    private static final String EXPOSURE_WRITE_LOCK_PREFIX = "wl-reco-exposure:";
    private static final int EXPOSURE_WRITE_LOCK_TIMEOUT_SECONDS = 5;
    private static final String SLOT_PREPICK_FEATURED = "PREPICK_FEATURED";

    private final PromptRecommendationExposureRepository promptRecommendationExposureRepository;

    @Transactional
    public void saveDaily(
            LocalDate today,
            DailyDifficultyDto difficulty,
            Long currentUserId,
            String guestId,
            List<PromptRecommendationItemDto> items
    ) {
        withExposureWriteLock(currentUserId, guestId, () -> {
            for (PromptRecommendationItemDto item : items) {
                saveExposureLog(today, difficulty, currentUserId, guestId, item, item.slot());
            }
        });
    }

    @Transactional
    public void saveFeatured(
            LocalDate today,
            DailyDifficultyDto difficulty,
            Long currentUserId,
            String guestId,
            PromptRecommendationItemDto featured
    ) {
        withExposureWriteLock(currentUserId, guestId, () ->
                saveExposureLog(today, difficulty, currentUserId, guestId, featured, SLOT_PREPICK_FEATURED));
    }

    @Transactional
    public void recordClick(String promptId, Long currentUserId, String rawGuestId) {
        findExposureForToday(promptId, currentUserId, rawGuestId)
                .ifPresent(exposure -> {
                    exposure.markClicked();
                    promptRecommendationExposureRepository.save(exposure);
                });
    }

    @Transactional
    public void recordStart(String promptId, Long currentUserId, String rawGuestId, String sessionId) {
        findExposureForToday(promptId, currentUserId, rawGuestId)
                .ifPresent(exposure -> {
                    exposure.markStartedSession(sessionId);
                    promptRecommendationExposureRepository.save(exposure);
                });
    }

    @Transactional
    public void recordComplete(String promptId, Long currentUserId, String rawGuestId, String sessionId) {
        findExposureForToday(promptId, currentUserId, rawGuestId)
                .ifPresent(exposure -> {
                    exposure.markCompletedSession(sessionId);
                    promptRecommendationExposureRepository.save(exposure);
                });
    }

    Set<String> loadRecentExposurePromptIds(LocalDate today, Long currentUserId, String guestId) {
        LocalDate recentSince = today.minusDays(3);
        List<PromptRecommendationExposureEntity> exposures = new ArrayList<>();
        if (currentUserId != null) {
            List<PromptRecommendationExposureEntity> userExposures = promptRecommendationExposureRepository
                    .findByUserIdAndRecommendedDateGreaterThanEqualOrderByShownAtDesc(currentUserId, recentSince);
            if (userExposures != null) {
                exposures.addAll(userExposures);
            }
        }
        if (guestId != null) {
            List<PromptRecommendationExposureEntity> guestExposures = promptRecommendationExposureRepository
                    .findByGuestIdAndRecommendedDateGreaterThanEqualOrderByShownAtDesc(guestId, recentSince);
            if (guestExposures != null) {
                exposures.addAll(guestExposures);
            }
        }

        return exposures.stream()
                .filter(exposure ->
                        !SLOT_PREPICK_FEATURED.equalsIgnoreCase(exposure.getSlotType())
                                || !today.equals(exposure.getRecommendedDate()))
                .map(PromptRecommendationExposureEntity::getPromptId)
                .collect(LinkedHashSet::new, Set::add, Set::addAll);
    }

    PromptRecommendationExposureEntity findPinnedFeaturedExposureForToday(
            LocalDate today,
            DailyDifficultyDto difficulty,
            Long currentUserId,
            String guestId
    ) {
        return loadExposuresForToday(today, currentUserId, guestId).stream()
                .filter(exposure -> difficulty.name().equalsIgnoreCase(exposure.getDifficulty()))
                .filter(exposure -> isPinnedFeaturedSlot(exposure.getSlotType()))
                .min(Comparator.comparing(PromptRecommendationExposureEntity::getShownAt))
                .orElse(null);
    }

    private boolean isPinnedFeaturedSlot(String slotType) {
        return RecommendationScorer.SLOT_FEATURED.equalsIgnoreCase(slotType)
                || SLOT_PREPICK_FEATURED.equalsIgnoreCase(slotType);
    }

    private java.util.Optional<PromptRecommendationExposureEntity> findExposureForToday(
            String promptId,
            Long currentUserId,
            String rawGuestId
    ) {
        if (promptId == null || promptId.isBlank()) {
            return java.util.Optional.empty();
        }

        LocalDate today = LocalDate.now(TodayQuestionRecommendationService.KOREA_ZONE);
        String guestId = GuestIdentitySupport.normalizeGuestId(rawGuestId);
        return findOrStabilizePromptExposureForToday(today, promptId, currentUserId, guestId);
    }

    private java.util.Optional<PromptRecommendationExposureEntity> findOrStabilizePromptExposureForToday(
            LocalDate today,
            String promptId,
            Long currentUserId,
            String guestId
    ) {
        return findOrStabilizePromptExposureForToday(today, promptId, currentUserId, guestId, false);
    }

    private java.util.Optional<PromptRecommendationExposureEntity> findOrStabilizePromptExposureForToday(
            LocalDate today,
            String promptId,
            Long currentUserId,
            String guestId,
            boolean alreadyRetried
    ) {
        List<PromptRecommendationExposureEntity> exposures = loadPromptExposuresForToday(
                today,
                promptId,
                currentUserId,
                guestId
        );
        if (exposures.isEmpty()) {
            return java.util.Optional.empty();
        }

        PromptRecommendationExposureEntity canonical = exposures.get(0);
        List<PromptRecommendationExposureEntity> duplicatesToDelete = new ArrayList<>();

        for (int index = 1; index < exposures.size(); index += 1) {
            PromptRecommendationExposureEntity duplicate = exposures.get(index);
            if (isSameExposure(canonical, duplicate)) {
                continue;
            }
            duplicatesToDelete.add(duplicate);
        }

        return saveCanonicalAfterStabilization(
                today,
                promptId,
                currentUserId,
                guestId,
                canonical,
                duplicatesToDelete,
                alreadyRetried
        );
    }

    private java.util.Optional<PromptRecommendationExposureEntity> saveCanonicalAfterStabilization(
            LocalDate today,
            String promptId,
            Long currentUserId,
            String guestId,
            PromptRecommendationExposureEntity canonical,
            List<PromptRecommendationExposureEntity> duplicatesToDelete,
            boolean alreadyRetried
    ) {
        try {
            // 중복 행을 먼저 지워 DB에 반영한 뒤에 남길 행을 바꾼다. 남길 행을 먼저 바꿔 두면 이 flush가 그 UPDATE도
            // 함께 보내는데, Hibernate는 UPDATE를 DELETE보다 먼저 보내므로 게스트 행을 회원 것으로 바꾸는 UPDATE가
            // 아직 남은 회원 행과 유니크 키에서 충돌한다. 지운 행의 값은 메모리에 남아 있어 합칠 수 있다.
            if (!duplicatesToDelete.isEmpty()) {
                promptRecommendationExposureRepository.deleteAll(duplicatesToDelete);
                promptRecommendationExposureRepository.flush();
            }
            boolean changed = canonical.claimAuthenticatedUser(currentUserId);
            for (PromptRecommendationExposureEntity duplicate : duplicatesToDelete) {
                changed |= mergeDuplicateExposure(canonical, duplicate);
            }
            if (changed) {
                promptRecommendationExposureRepository.save(canonical);
            }
            return java.util.Optional.of(canonical);
        } catch (DataIntegrityViolationException exception) {
            if (alreadyRetried) {
                throw exception;
            }
            return findOrStabilizePromptExposureForToday(today, promptId, currentUserId, guestId, true);
        }
    }

    private List<PromptRecommendationExposureEntity> loadExposuresForToday(
            LocalDate today,
            Long currentUserId,
            String guestId
    ) {
        List<PromptRecommendationExposureEntity> exposures = new ArrayList<>();

        if (currentUserId != null) {
            List<PromptRecommendationExposureEntity> userExposures = promptRecommendationExposureRepository
                    .findByUserIdAndRecommendedDateOrderByShownAtAsc(currentUserId, today);
            addDistinctExposures(exposures, userExposures);
        }

        if (guestId != null && !guestId.isBlank()) {
            List<PromptRecommendationExposureEntity> guestExposures = promptRecommendationExposureRepository
                    .findByGuestIdAndRecommendedDateOrderByShownAtAsc(guestId, today);
            addDistinctExposures(exposures, guestExposures);
        }

        exposures.sort(Comparator.comparing(PromptRecommendationExposureEntity::getShownAt));
        return exposures;
    }

    private List<PromptRecommendationExposureEntity> loadPromptExposuresForToday(
            LocalDate today,
            String promptId,
            Long currentUserId,
            String guestId
    ) {
        if (promptId == null || promptId.isBlank()) {
            return List.of();
        }

        List<PromptRecommendationExposureEntity> exposures = new ArrayList<>();

        if (currentUserId != null) {
            List<PromptRecommendationExposureEntity> userExposures = promptRecommendationExposureRepository
                    .findByUserIdAndPromptIdAndRecommendedDateOrderByShownAtAsc(currentUserId, promptId, today);
            addDistinctExposures(exposures, userExposures);
        }

        if (guestId != null && !guestId.isBlank()) {
            List<PromptRecommendationExposureEntity> guestExposures = promptRecommendationExposureRepository
                    .findByGuestIdAndPromptIdAndRecommendedDateOrderByShownAtAsc(guestId, promptId, today);
            addDistinctExposures(exposures, guestExposures);
        }

        exposures.sort(Comparator.comparing(PromptRecommendationExposureEntity::getShownAt));
        return exposures;
    }

    private void addDistinctExposures(
            List<PromptRecommendationExposureEntity> target,
            List<PromptRecommendationExposureEntity> source
    ) {
        if (source == null || source.isEmpty()) {
            return;
        }

        for (PromptRecommendationExposureEntity exposure : source) {
            if (exposure == null) {
                continue;
            }
            boolean alreadyAdded = target.stream()
                    .anyMatch(existing -> isSameExposure(existing, exposure));
            if (!alreadyAdded) {
                target.add(exposure);
            }
        }
    }

    private boolean isSameExposure(
            PromptRecommendationExposureEntity left,
            PromptRecommendationExposureEntity right
    ) {
        if (left == right) {
            return true;
        }
        if (left == null || right == null) {
            return false;
        }
        Long leftId = left.getId();
        Long rightId = right.getId();
        return leftId != null && leftId.equals(rightId);
    }

    private boolean mergeDuplicateExposure(
            PromptRecommendationExposureEntity canonical,
            PromptRecommendationExposureEntity duplicate
    ) {
        boolean changed = false;

        changed |= canonical.updateShownAtIfEarlier(duplicate.getShownAt());
        changed |= canonical.updateClickedAtIfEarlier(duplicate.getClickedAt());
        changed |= canonical.adoptStartedSessionId(duplicate.getStartedSessionId());
        changed |= canonical.adoptCompletedSessionId(duplicate.getCompletedSessionId());
        changed |= mergeRecommendationMetadata(
                canonical,
                duplicate.getDifficulty(),
                duplicate.getSlotType(),
                duplicate.getReasonCode(),
                duplicate.getScore(),
                duplicate.getShownAt()
        );

        return changed;
    }

    private boolean mergeRecommendationMetadata(
            PromptRecommendationExposureEntity exposure,
            String difficulty,
            String slotType,
            String reasonCode,
            Integer score,
            Instant candidateShownAt
    ) {
        if (slotType == null || slotType.isBlank()) {
            return false;
        }

        int currentPriority = slotPriority(exposure.getSlotType());
        int candidatePriority = slotPriority(slotType);
        boolean shouldReplace = candidatePriority > currentPriority
                || (candidatePriority == currentPriority
                && candidateShownAt != null
                && exposure.getShownAt() != null
                && candidateShownAt.isAfter(exposure.getShownAt()));

        if (!shouldReplace) {
            return false;
        }

        return exposure.updateRecommendation(difficulty, slotType, reasonCode, score);
    }

    private int slotPriority(String slotType) {
        if (slotType == null || slotType.isBlank()) {
            return 0;
        }

        if (RecommendationScorer.SLOT_FEATURED.equalsIgnoreCase(slotType)) {
            return 400;
        }
        if (SLOT_PREPICK_FEATURED.equalsIgnoreCase(slotType)) {
            return 350;
        }
        if ("FRESH_ALTERNATIVE".equalsIgnoreCase(slotType)) {
            return 230;
        }
        if ("GROWTH_ALTERNATIVE".equalsIgnoreCase(slotType)) {
            return 220;
        }
        if (slotType.toUpperCase(Locale.ROOT).startsWith("ALTERNATIVE")) {
            return 200;
        }
        return 100;
    }

    private void saveExposureLog(
            LocalDate today,
            DailyDifficultyDto difficulty,
            Long currentUserId,
            String guestId,
            PromptRecommendationItemDto item,
            String slotType
    ) {
        PromptRecommendationExposureEntity exposure = findOrStabilizePromptExposureForToday(
                today,
                item.prompt().id(),
                currentUserId,
                guestId
        ).orElse(null);
        if (exposure == null) {
            insertExposureIfAbsent(
                    today,
                    currentUserId,
                    guestId,
                    difficulty.name(),
                    item.prompt().id(),
                    slotType,
                    item.reasonCode(),
                    item.score()
            );
            return;
        }

        if (mergeRecommendationMetadata(
                exposure,
                difficulty.name(),
                slotType,
                item.reasonCode(),
                item.score(),
                Instant.now()
        )) {
            persistExposure(today, currentUserId, guestId, exposure);
        }
    }

    // 같은 사용자의 추천 요청이 동시에 노출 행을 넣으면, 같은 유니크 키를 기다리던 트랜잭션끼리 잠금을 올리다 교착 상태가 된다.
    // 이름 잠금으로 같은 사용자의 노출 쓰기를 한 번에 하나씩 실행한다. 잠금을 못 얻으면 그냥 진행한다.
    private void withExposureWriteLock(Long currentUserId, String guestId, Runnable writes) {
        if (!hasExposureSubject(currentUserId, guestId)) {
            return;
        }
        String lockName = currentUserId != null
                ? EXPOSURE_WRITE_LOCK_PREFIX + "user:" + currentUserId
                : EXPOSURE_WRITE_LOCK_PREFIX + "guest:" + Integer.toHexString(guestId.hashCode());
        boolean locked = Long.valueOf(1L).equals(
                promptRecommendationExposureRepository.acquireWriteLock(lockName, EXPOSURE_WRITE_LOCK_TIMEOUT_SECONDS)
        );
        try {
            writes.run();
        } finally {
            if (locked) {
                promptRecommendationExposureRepository.releaseWriteLock(lockName);
            }
        }
    }

    // 홈 화면처럼 같은 사용자의 추천 요청이 동시에 들어오면 모두 "행 없음"을 보고 같은 행을 넣으려 한다.
    // 엔티티 save로 넣으면 진 쪽이 유니크 키 위반 뒤 세션이 깨져 500이 되므로, DB에서 원자적으로 넣고 이미 있으면 메타데이터만 합친다.
    // 다른 트랜잭션이 막 커밋한 행은 현재 트랜잭션의 읽기 스냅숏에 안 보일 수 있는데, 그때는 그 요청이 기록한 행을 그대로 둔다.
    private void insertExposureIfAbsent(
            LocalDate today,
            Long currentUserId,
            String guestId,
            String difficulty,
            String promptId,
            String slotType,
            String reasonCode,
            Integer score
    ) {
        Instant shownAt = Instant.now();
        promptRecommendationExposureRepository.insertIfAbsent(
                today,
                currentUserId,
                guestId,
                difficulty,
                promptId,
                slotType,
                reasonCode,
                score,
                shownAt
        );
        findOrStabilizePromptExposureForToday(today, promptId, currentUserId, guestId)
                .filter(exposure -> mergeRecommendationMetadata(
                        exposure,
                        difficulty,
                        slotType,
                        reasonCode,
                        score,
                        shownAt
                ))
                .ifPresent(exposure -> persistExposure(today, currentUserId, guestId, exposure));
    }

    private void persistExposure(
            LocalDate today,
            Long currentUserId,
            String guestId,
            PromptRecommendationExposureEntity exposure
    ) {
        persistExposure(today, currentUserId, guestId, exposure, false);
    }

    private void persistExposure(
            LocalDate today,
            Long currentUserId,
            String guestId,
            PromptRecommendationExposureEntity exposure,
            boolean alreadyRetried
    ) {
        if (!hasExposureSubject(currentUserId, guestId)) {
            return;
        }

        try {
            promptRecommendationExposureRepository.save(exposure);
        } catch (DataIntegrityViolationException exception) {
            if (alreadyRetried) {
                throw exception;
            }

            PromptRecommendationExposureEntity canonical = findOrStabilizePromptExposureForToday(
                    today,
                    exposure.getPromptId(),
                    currentUserId,
                    guestId,
                    true
            ).orElseThrow(() -> exception);

            boolean changed = false;
            changed |= canonical.claimAuthenticatedUser(currentUserId);
            changed |= canonical.updateShownAtIfEarlier(exposure.getShownAt());
            changed |= canonical.updateClickedAtIfEarlier(exposure.getClickedAt());
            changed |= canonical.adoptStartedSessionId(exposure.getStartedSessionId());
            changed |= canonical.adoptCompletedSessionId(exposure.getCompletedSessionId());
            changed |= mergeRecommendationMetadata(
                    canonical,
                    exposure.getDifficulty(),
                    exposure.getSlotType(),
                    exposure.getReasonCode(),
                    exposure.getScore(),
                    exposure.getShownAt()
            );

            if (changed) {
                persistExposure(today, currentUserId, guestId, canonical, true);
            }
        }
    }

    private boolean hasExposureSubject(Long currentUserId, String guestId) {
        return currentUserId != null || (guestId != null && !guestId.isBlank());
    }

}
