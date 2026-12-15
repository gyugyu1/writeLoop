package com.writeloop.service;

import com.writeloop.util.ClientPlatform;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.dto.LoopPointsRewardDto;
import com.writeloop.dto.NowInEnglishCoachFeedbackResponseDto;
import com.writeloop.dto.NowInEnglishEntryCreateResponseDto;
import com.writeloop.dto.NowInEnglishEntryDto;
import com.writeloop.dto.NowInEnglishEntryRequestDto;
import com.writeloop.dto.NowInEnglishEntrySyncRequestDto;
import com.writeloop.persistence.NowInEnglishEntryEntity;
import com.writeloop.persistence.NowInEnglishEntryRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import java.util.regex.Pattern;

@Service
public class NowInEnglishEntryService {
    @Autowired
    private ExpressionReviewService reviews;


    private static final int MAX_ENTRY_LENGTH = 500;
    private static final int MAX_SYNC_ENTRIES = 120;
    private static final ZoneId SEOUL_ZONE_ID = ZoneId.of("Asia/Seoul");
    private static final Pattern ENTRY_ID_PATTERN = Pattern.compile("[A-Za-z0-9._:-]{1,80}");

    private final NowInEnglishEntryRepository nowInEnglishEntryRepository;
    private final TransactionTemplate transactions;
    private final ObjectMapper mapper;
    @Autowired(required = false)
    private LoopPointService loopPointService;

    public NowInEnglishEntryService(NowInEnglishEntryRepository repository, PlatformTransactionManager manager,
                                    ObjectMapper mapper) {
        this.nowInEnglishEntryRepository = repository;
        this.mapper = mapper;
        // 기존 행은 코치 저장과 직렬화하되, 새 ID끼리 같은 빈 구간을 잠그지 않게 한다.
        this.transactions = new TransactionTemplate(manager);
        this.transactions.setIsolationLevel(Isolation.READ_COMMITTED.value());
    }

    @Transactional(readOnly = true)
    public List<NowInEnglishEntryDto> listEntries(Long userId, Integer limit, Instant before) {
        Pageable page = Pageable.ofSize(limit == null ? MAX_SYNC_ENTRIES : Math.clamp(limit, 1, MAX_SYNC_ENTRIES));
        var entries = before == null
                ? nowInEnglishEntryRepository.findByUserIdOrderByCreatedAtDesc(userId, page)
                : nowInEnglishEntryRepository.findByUserIdAndCreatedAtBeforeOrderByCreatedAtDesc(userId, before, page);
        return entries.stream()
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
        return createEntryWithPoints(userId, request, ClientPlatform.UNKNOWN);
    }

    public NowInEnglishEntryCreateResponseDto createEntryWithPoints(Long userId, NowInEnglishEntryRequestDto request, ClientPlatform platform) {
        if (request == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Request body is required");
        }
        String entryId = normalizeEntryId(request.id());
        SavedEntry saved = saveEntry(userId, request, entryId, platform);
        LoopPointsRewardDto loopPoints = saved.isNew() && saved.entry().getPolishedFromEntryId() == null && loopPointService != null
                ? loopPointService.earnQuietly(userId, LoopPointService.Activity.NOW_IN_ENGLISH, entryId)
                : null;
        var practice = reviews == null || !saved.changed() ? null : reviews.practice(userId,
                new ExpressionReviewService.Submission("NOW_IN_ENGLISH", saved.entry().getEntryId(),
                        saved.entry().getText(), request.reviewContext(),
                        java.util.Arrays.asList(saved.previous(), saved.entry().getPolishedFromText())));
        return new NowInEnglishEntryCreateResponseDto(toDto(saved.entry()), loopPoints, practice);
    }

    private SavedEntry saveEntry(Long userId, NowInEnglishEntryRequestDto request, String entryId, ClientPlatform platform) {
        try {
            return transactions.execute(tx -> upsertEntry(userId, request, entryId, platform,
                    nowInEnglishEntryRepository.lockForUpdate(userId, entryId).orElse(null)));
        } catch (DataIntegrityViolationException conflict) {
            // 새 ID를 동시에 저장하면 한쪽만 INSERT에 성공한다. 다른 쪽은 기존 행으로 갱신해 재적립을 막는다.
            return transactions.execute(tx -> upsertEntry(userId, request, entryId, platform,
                    nowInEnglishEntryRepository.lockForUpdate(userId, entryId).orElseThrow(() -> conflict)));
        }
    }

    private record SavedEntry(NowInEnglishEntryEntity entry, boolean isNew, String previous) {
        boolean changed() { return !entry.getText().equals(previous); }
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public List<NowInEnglishEntryDto> syncEntries(Long userId, NowInEnglishEntrySyncRequestDto request) {
        return syncEntries(userId, request, ClientPlatform.UNKNOWN);
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public List<NowInEnglishEntryDto> syncEntries(Long userId, NowInEnglishEntrySyncRequestDto request, ClientPlatform platform) {
        if (request == null || request.entries() == null || request.entries().isEmpty()) {
            return listEntries(userId, null, null);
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

        // entry_id는 ASCII만 허용하며 DB의 고유 키는 대소문자를 구분하지 않는다.
        Map<String, NowInEnglishEntryEntity> existing = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
        if (!uniqueRequests.isEmpty()) {
            nowInEnglishEntryRepository.findAllByUserIdAndEntryIdIn(userId, uniqueRequests.keySet())
                    .forEach(entry -> existing.put(entry.getEntryId(), entry));
        }
        uniqueRequests.forEach((id, requestEntry) -> {
            var saved = upsertEntry(userId, requestEntry, id, platform, existing.get(id));
            existing.put(id, saved.entry());
        });
        return listEntries(userId, null, null);
    }

    private SavedEntry upsertEntry(Long userId, NowInEnglishEntryRequestDto request,
                                   String entryId, ClientPlatform platform, NowInEnglishEntryEntity existing) {
        String text = normalizeText(request.text());
        String polishedFromEntryId = normalizeOptionalEntryId(request.polishedFromEntryId());
        String polishedFromText = normalizeOptionalText(request.polishedFromText());
        Instant createdAt = request.createdAt() == null ? Instant.now() : request.createdAt();
        LocalDate entryDate = resolveEntryDate(request.dateKey(), createdAt);

        NowInEnglishEntryEntity entry = existing != null ? existing
                : new NowInEnglishEntryEntity(entryId, userId, text, entryDate, createdAt);
        if (existing == null) entry.recordClientPlatform(platform);
        String previous = existing == null ? null : existing.getText();
        if (!text.equals(previous)) entry.setCoachFeedbackJson(null);
        entry.setText(text);
        entry.setPolishedFromEntryId(polishedFromEntryId);
        entry.setPolishedFromText(polishedFromText);
        entry.setEntryDate(entryDate);
        return new SavedEntry(nowInEnglishEntryRepository.save(entry), existing == null, previous);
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
                entry.getCreatedAt(),
                readCoachFeedback(entry)
        );
    }

    private NowInEnglishCoachFeedbackResponseDto readCoachFeedback(NowInEnglishEntryEntity entry) {
        if (entry.getCoachFeedbackJson() == null) return null;
        try {
            return mapper.readValue(entry.getCoachFeedbackJson(), NowInEnglishCoachFeedbackResponseDto.class);
        } catch (JsonProcessingException invalid) {
            return null;
        }
    }
}
