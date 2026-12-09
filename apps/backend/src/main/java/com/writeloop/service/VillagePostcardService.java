package com.writeloop.service;

import com.writeloop.dto.LoopPointsRewardDto;
import com.writeloop.dto.NpcMissionDto.SuggestedExpression;
import com.writeloop.dto.VillageNotebookDto.Postcard;
import com.writeloop.dto.VillagePostcardDto;
import com.writeloop.dto.VillagePostcardDto.OpenResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.util.List;

@Service
@RequiredArgsConstructor
public class VillagePostcardService {
    private static final String SELECT_CARD = """
            select postcard_date, sender_id, message_en, message_ko, expression, meaning_ko, example_en, opened
            from village_postcards where user_id = ? and postcard_date = ?
            """;
    private final JdbcTemplate jdbc;
    private final LoopPointService points;
    private final VillageStampService stamps;
    private final TransactionTemplate transaction;

    @Transactional
    public VillagePostcardDto today(long userId) {
        return findOrCreate(userId, points.seoulToday());
    }

    public OpenResponse open(long userId) {
        LocalDate date = points.seoulToday();
        var available = transaction.execute(tx -> findOrCreate(userId, date));
        if (available.emptyMailbox()) return new OpenResponse(available, null, null);
        points.ensureAccount(userId);
        return transaction.execute(tx -> {
            var balance = points.lockAccount(userId);
            var card = jdbc.queryForObject(SELECT_CARD + " for update", VillagePostcardService::read, userId, date);
            LoopPointsRewardDto daily = null;
            if (!card.opened()) {
                daily = points.earnPostcard(balance, date);
                jdbc.update("update village_postcards set opened = true where user_id = ? and postcard_date = ?", userId, date);
                card = new VillagePostcardDto(date, card.senderId(), card.messageEn(), card.messageKo(),
                        card.suggestedExpression(), true);
            }
            var collection = stamps.awardIfComplete(balance, date);
            return new OpenResponse(card, LoopPointsRewardDto.finalBalance(daily, balance.getBalance()), collection);
        });
    }

    List<Postcard> archive(long userId, int limit) {
        return jdbc.query("""
                select postcard_date, sender_id, message_en, message_ko, expression, meaning_ko, example_en
                from village_postcards where user_id = ? and opened = true order by postcard_date desc limit ?
                """, (rs, row) -> new Postcard(rs.getObject("postcard_date", LocalDate.class), rs.getString("sender_id"),
                rs.getString("message_en"), rs.getString("message_ko"), expression(rs)), userId, limit);
    }

    private VillagePostcardDto findOrCreate(long userId, LocalDate date) {
        // Serialize creation across dates, including a GET racing an open at midnight.
        jdbc.queryForObject("select id from users where id = ? for update", Long.class, userId);
        var cards = jdbc.query(SELECT_CARD, VillagePostcardService::read, userId, date);
        if (!cards.isEmpty()) return cards.getFirst();

        var card = compose(userId, date);
        if (card.emptyMailbox()) return card;
        var phrase = card.suggestedExpression();
        jdbc.update("""
                insert into village_postcards (user_id, postcard_date, sender_id, message_en, message_ko,
                    expression, meaning_ko, example_en) values (?, ?, ?, ?, ?, ?, ?, ?)
                on duplicate key update opened = village_postcards.opened
                """, userId, date, card.senderId(), card.messageEn(), card.messageKo(),
                phrase.expression(), phrase.meaningKo(), phrase.exampleEn());
        // 다른 요청이 먼저 만든 경우에도 REPEATABLE READ의 이전 스냅샷이 아닌 실제 엽서를 반환한다.
        return jdbc.queryForObject(SELECT_CARD + " for update", VillagePostcardService::read, userId, date);
    }

    private VillagePostcardDto compose(long userId, LocalDate date) {
        LocalDate previous = jdbc.queryForObject("select max(postcard_date) from village_postcards where user_id = ?",
                LocalDate.class, userId);
        if (previous != null && date.isBefore(previous.plusDays(intervalDays(userId, previous)))) {
            return VillagePostcardDto.empty(date);
        }
        // Rotate through eligible senders, including newly unlocked ones, before repeating.
        var eligible = jdbc.query("""
                select s.npc_id, sum(s.friendship_points) as points, coalesce(max(m.mood),0) as mood
                from npc_mission_sessions s left join npc_relationship_moods m
                    on m.user_id = s.user_id and m.npc_id = s.npc_id
                where s.user_id = ? and coalesce(m.mood,0) > -2 group by s.user_id, s.npc_id having sum(s.friendship_points) >= ?
                order by (select max(p.postcard_date) from village_postcards p
                          where p.user_id = s.user_id and p.sender_id = s.npc_id), s.npc_id limit 1
                """, (rs, row) -> VillagePostcardSender.valueOf(rs.getString("npc_id").toUpperCase(java.util.Locale.ROOT))
                .write(date, NpcFriendship.from(NpcFriendship.state(rs.getInt("points"), 0)), rs.getInt("mood") == -1),
                userId, NpcFriendship.CONFIDANT.threshold);
        return eligible.isEmpty() ? VillagePostcardDto.empty(date) : eligible.getFirst();
    }

    static int intervalDays(long userId, LocalDate previous) {
        return 2 + new java.util.SplittableRandom(userId ^ (previous.toEpochDay() * 31)).nextInt(2);
    }

    private static SuggestedExpression expression(ResultSet rs) throws SQLException {
        return new SuggestedExpression(rs.getString("expression"), rs.getString("meaning_ko"), rs.getString("example_en"));
    }

    private static VillagePostcardDto read(ResultSet rs, int row) throws SQLException {
        return new VillagePostcardDto(rs.getObject("postcard_date", LocalDate.class), rs.getString("sender_id"),
                rs.getString("message_en"), rs.getString("message_ko"), expression(rs), rs.getBoolean("opened"));
    }
}
