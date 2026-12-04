package com.writeloop.service;

import com.writeloop.dto.LoopPointsRewardDto;
import com.writeloop.dto.VillageNotebookDto.ClaimResponse;
import com.writeloop.persistence.LoopPointBalanceEntity;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class VillageStampService {
    private final JdbcTemplate jdbc;
    private final LoopPointService points;
    private final TransactionTemplate transaction;

    record Opened(int count, LocalDate firstDate) {
        static final Opened NONE = new Opened(0, null);
    }

    Map<String, Opened> openedBySender(long userId) {
        var opened = new HashMap<String, Opened>();
        jdbc.query("""
                select sender_id, count(*) as opened_count, min(postcard_date) as first_date
                from village_postcards where user_id = ? and opened = true group by sender_id
                """, rs -> {
            opened.put(rs.getString("sender_id"), new Opened(rs.getInt("opened_count"), rs.getObject("first_date", LocalDate.class)));
        }, userId);
        return opened;
    }

    private boolean complete(long userId) {
        var opened = openedBySender(userId);
        return Arrays.stream(VillagePostcardSender.values()).allMatch(sender -> opened.containsKey(sender.id()));
    }

    LoopPointsRewardDto awardIfComplete(LoopPointBalanceEntity lockedBalance, LocalDate date) {
        return complete(lockedBalance.getUserId()) ? points.earnStampCollection(lockedBalance, date) : null;
    }

    public ClaimResponse claim(long userId) {
        points.ensureAccount(userId);
        return transaction.execute(tx -> {
            var balance = points.lockAccount(userId);
            if (!complete(userId)) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "이웃 여섯 명의 엽서를 모두 개봉해야 해요.");
            }
            return new ClaimResponse(points.earnStampCollection(balance, points.seoulToday()));
        });
    }
}
