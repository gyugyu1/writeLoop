package com.writeloop.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;

@Service
public class AdminMetricsExclusionService {
    private final NamedParameterJdbcTemplate jdbc;
    private final Set<String> emails;

    public AdminMetricsExclusionService(NamedParameterJdbcTemplate jdbc,
            @Value("${app.admin.emails:}") String admins,
            @Value("${app.admin.metrics-excluded-emails:}") String additional) {
        this.jdbc = jdbc;
        emails = Stream.of(admins, additional)
                .flatMap(value -> Stream.of(value.split(",")))
                .map(email -> email.trim().toLowerCase(Locale.ROOT))
                .filter(email -> !email.isEmpty())
                .collect(Collectors.toUnmodifiableSet());
    }

    public List<Long> findExcludedUserIds() {
        if (emails.isEmpty()) return List.of();
        return jdbc.queryForList("SELECT id FROM users WHERE LOWER(TRIM(email)) IN (:emails)",
                Map.of("emails", emails), Long.class);
    }

    // 자동 증가 ID는 양수다. 빈 NOT IN 절을 피하기 위해 SQL 바인딩에만 -1을 사용한다.
    List<Long> idsForNotIn() {
        var ids = findExcludedUserIds();
        return ids.isEmpty() ? List.of(-1L) : ids;
    }
}
