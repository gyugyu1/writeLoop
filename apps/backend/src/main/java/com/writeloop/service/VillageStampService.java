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

    LoopPointsRewardDto awardIfComplete(LoopPointBalanceEntity lockedBalance, LocalDate date) {
        return awardNext(lockedBalance, date, false);
    }

    private LoopPointsRewardDto awardNext(LoopPointBalanceEntity balance, LocalDate date, boolean manualClaim) {
        var opened = openedBySender(balance.getUserId());
        long count = Arrays.stream(VillagePostcardSender.values()).filter(sender -> opened.containsKey(sender.id())).count();
        for (var tier : VillageStampTier.values()) {
            if (points.stampCollectionClaimed(balance.getUserId(), tier)) continue;
            if (count >= tier.count) return points.earnStampCollection(balance, tier, date);
            if (manualClaim) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "서로 다른 이웃 %d명의 엽서를 개봉해야 해요.".formatted(tier.count));
            }
            break;
        }
        return null;
    }

    public ClaimResponse claim(long userId) {
        points.ensureAccount(userId);
        return transaction.execute(tx -> {
            var balance = points.lockAccount(userId);
            return new ClaimResponse(awardNext(balance, points.seoulToday(), true));
        });
    }
}
