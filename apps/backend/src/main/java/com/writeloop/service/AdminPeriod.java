package com.writeloop.service;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;

public record AdminPeriod(LocalDate from, LocalDate to) {
    public AdminPeriod {
        if (to == null) to = LocalDate.now(ZoneId.of("Asia/Seoul"));
        if (from == null) from = to.minusDays(13);
        if (from.isAfter(to) || ChronoUnit.DAYS.between(from, to) >= 92) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "조회 기간은 1~92일이어야 합니다.");
        }
    }

    LocalDate until() {
        return to.plusDays(1);
    }
}
