package com.writeloop.dto;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

// 목록에서 본문 검색과 태그 필터를 지원하되 시도 내역은 상세에서만 읽는다.
public record DiaryEntrySummaryDto(
        String entryId,
        String title,
        String content,
        String language,
        LocalDate entryDate,
        String mood,
        List<String> tags,
        boolean draft,
        Instant createdAt,
        Instant updatedAt
) {
}
