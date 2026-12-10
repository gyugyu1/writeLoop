package com.writeloop.service;

import com.writeloop.persistence.ExpressionPracticeSource;
import com.writeloop.dto.LoopPointsRewardDto;
import com.writeloop.dto.NowInEnglishEntryCreateResponseDto;
import com.writeloop.dto.NowInEnglishEntryDto;
import com.writeloop.dto.NowInEnglishEntryRequestDto;
import com.writeloop.dto.NowInEnglishEntrySyncRequestDto;
import com.writeloop.persistence.NowInEnglishEntryEntity;
import com.writeloop.persistence.NowInEnglishEntryRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
public class NowInEnglishEntryService {

    private static final int MAX_ENTRY_LENGTH = 500;
    private static final int MAX_SYNC_ENTRIES = 120;
    private static final ZoneId SEOUL_ZONE_ID = ZoneId.of("Asia/Seoul");
    private static final Pattern ENTRY_ID_PATTERN = Pattern.compile("[A-Za-z0-9._:-]{1,80}");

    private final NowInEnglishEntryRepository nowInEnglishEntryRepository;
    private final LoopPointService loopPointService;
    private final TransactionTemplate transaction;
    private final SavedExpressionPracticeService expressionPractice;

    @Transactional(readOnly = true)
    public List<NowInEnglishEntryDto> listEntries(Long userId) {
        return nowInEnglishEntryRepository.findTop120ByUserIdOrderByCreatedAtDesc(userId).stream()
                .map(this::toDto)
                .toList();
    }

    public NowInEnglishEntryDto createEntry(Long userId, NowInEnglishEntryRequestDto request) {
        return createEntryWithPoints(userId, request).entry();
    }

    /**
     * 조각을 저장하고, 그 계정에 없던 조각을 새로 저장했으면 룹을 적립한다(조각마다 한 번, 하루 한도 안에서).
     * 이미 있던 조각을 다시 저장했거나 다듬은 조각(polishedFromEntryId가 있음)이면 적립하지 않고 loopPoints가 null이다.
     */
    public NowInEnglishEntryCreateResponseDto createEntryWithPoints(Long userId, NowInEnglishEntryRequestDto request) {
        if (request == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Request body is required");
        }
        String entryId = normalizeEntryId(request.id());
        Submission submission;
        try {
            submission = storeSubmission(userId, request, entryId);
        } catch (DataIntegrityViolationException collision) {
            if (!nowInEnglishEntryRepository.existsByUserIdAndEntryId(userId, entryId)) throw collision;
            submission = storeSubmission(userId, request, entryId);
        }
        var loopPoints = submission.newOriginal()
                ? loopPointService.earnQuietly(userId, LoopPointService.Activity.NOW_IN_ENGLISH, entryId) : null;
        var entry = submission.entry();
        String previousText = submission.previousText();
        var practice = submission.textChanged()
                ? expressionPractice.record(userId, ExpressionPracticeSource.NOW_IN_ENGLISH, entry.text(),
                    () -> {
                        String original = entry.polishedFromEntryId() == null ? entry.polishedFromText()
                                : nowInEnglishEntryRepository.findByUserIdAndEntryId(userId, entry.polishedFromEntryId())
                                        .map(NowInEnglishEntryEntity::getText).orElse(entry.polishedFromText());
                        return ExpressionReviewEvidence.now(entryId, entry.text(), previousText, original, request.reviewContext());
                    }) : null;
        if (practice != null && practice.reward() != null) {
            loopPoints = LoopPointsRewardDto.finalBalance(loopPoints, practice.reward().balance());
        }
        return new NowInEnglishEntryCreateResponseDto(submission.entry(), loopPoints, practice);
    }

    private Submission storeSubmission(Long userId, NowInEnglishEntryRequestDto request, String entryId) {
        return transaction.execute(tx -> {
            var existing = nowInEnglishEntryRepository.existsByUserIdAndEntryId(userId, entryId)
                    ? nowInEnglishEntryRepository.findForUpdate(userId, entryId).orElse(null) : null;
            String previousText = existing == null ? null : existing.getText();
            var saved = upsertEntry(userId, request, entryId, existing);
            return new Submission(toDto(saved), existing == null && saved.getPolishedFromEntryId() == null,
                    !saved.getText().equals(previousText), previousText);
        });
    }

    private record Submission(NowInEnglishEntryDto entry, boolean newOriginal, boolean textChanged, String previousText) {}

    @Transactional
    public List<NowInEnglishEntryDto> syncEntries(Long userId, NowInEnglishEntrySyncRequestDto request) {
        if (request == null || request.entries() == null || request.entries().isEmpty()) {
            return listEntries(userId);
        }

        Map<String, NowInEnglishEntryRequestDto> uniqueRequests = new LinkedHashMap<>();
        for (NowInEnglishEntryRequestDto entry : request.entries()) {
            if (entry == null) {
                continue;
            }
            String entryId = normalizeEntryId(entry.id());
            uniqueRequests.putIfAbsent(entryId, entry);
            if (uniqueRequests.size() >= MAX_SYNC_ENTRIES) {
                break;
            }
        }

        uniqueRequests.forEach((id, entry) -> upsertEntry(userId, entry, id,
                nowInEnglishEntryRepository.findByUserIdAndEntryId(userId, id).orElse(null)));
        return listEntries(userId);
    }

    private NowInEnglishEntryEntity upsertEntry(Long userId, NowInEnglishEntryRequestDto request, String entryId,
                                                NowInEnglishEntryEntity existing) {
        String text = normalizeText(request.text());
        String polishedFromEntryId = normalizeOptionalEntryId(request.polishedFromEntryId());
        String polishedFromText = normalizeOptionalText(request.polishedFromText());
        Instant createdAt = request.createdAt() == null ? Instant.now() : request.createdAt();
        LocalDate entryDate = resolveEntryDate(request.dateKey(), createdAt);

        NowInEnglishEntryEntity entry = existing == null
                ? new NowInEnglishEntryEntity(entryId, userId, text, entryDate, createdAt) : existing;

        entry.setText(text);
        entry.setPolishedFromEntryId(polishedFromEntryId);
        entry.setPolishedFromText(polishedFromText);
        entry.setEntryDate(entryDate);
        return nowInEnglishEntryRepository.save(entry);
    }

    private String normalizeEntryId(String value) {
        String normalized = value == null || value.isBlank()
                ? "now-" + UUID.randomUUID()
                : value.trim();
        if (!ENTRY_ID_PATTERN.matcher(normalized).matches()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid entry id");
        }
        return normalized;
    }

    private String normalizeOptionalEntryId(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return normalizeEntryId(value);
    }

    private String normalizeText(String value) {
        String normalized = value == null ? "" : value.replaceAll("\\s+", " ").trim();
        if (normalized.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Entry text is required");
        }
        if (normalized.length() > MAX_ENTRY_LENGTH) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Entry text is too long");
        }
        return normalized;
    }

    private String normalizeOptionalText(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return normalizeText(value);
    }

    private LocalDate resolveEntryDate(String dateKey, Instant createdAt) {
        if (dateKey != null && !dateKey.isBlank()) {
            try {
                return LocalDate.parse(dateKey.trim());
            } catch (Exception ignored) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid date key");
            }
        }
        return LocalDate.ofInstant(createdAt, SEOUL_ZONE_ID);
    }

    private NowInEnglishEntryDto toDto(NowInEnglishEntryEntity entry) {
        return new NowInEnglishEntryDto(
                entry.getEntryId(),
                entry.getText(),
                entry.getPolishedFromEntryId(),
                entry.getPolishedFromText(),
                entry.getEntryDate().toString(),
                entry.getCreatedAt()
        );
    }
}
