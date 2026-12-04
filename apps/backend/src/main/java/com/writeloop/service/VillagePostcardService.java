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
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.ZoneId;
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
        points.ensureAccount(userId);
        return transaction.execute(tx -> {
            var balance = points.lockAccount(userId);
            var card = findOrCreate(userId, date);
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
        var cards = jdbc.query(SELECT_CARD, VillagePostcardService::read, userId, date);
        if (!cards.isEmpty()) return cards.getFirst();

        var card = compose(userId, date);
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
        var saved = jdbc.query("""
                select expression, meaning_ko, example_en from saved_expressions
                where user_id = ? and expression regexp '[A-Za-z]' order by last_saved_at desc, id desc limit 1
                """, (rs, row) -> expression(rs), userId);
        var weekStart = Timestamp.from(date.minusDays(6).atStartOfDay(ZoneId.of("Asia/Seoul")).toInstant());
        boolean wrote = Boolean.TRUE.equals(jdbc.queryForObject("""
                select exists(select 1 from diary_entries where user_id = ? and is_draft = 0 and updated_at >= ?)
                    or exists(select 1 from answer_attempts a join answer_sessions s on s.id = a.session_id
                              where s.user_id = ? and a.created_at >= ?)
                """, Boolean.class, userId, weekStart, userId, weekStart));
        int pointsWithClosestNeighbor = jdbc.queryForObject("""
                select coalesce(max(f.points), 0) from (select sum(friendship_points) as points
                    from npc_mission_sessions where user_id = ? group by npc_id) f
                """, Integer.class, userId);
        var friendship = NpcFriendship.state(pointsWithClosestNeighbor, 0);
        return VillagePostcardSender.on(date).write(date, saved.isEmpty() ? null : saved.getFirst(), wrote, friendship.level());
    }

    private static SuggestedExpression expression(ResultSet rs) throws SQLException {
        return new SuggestedExpression(rs.getString("expression"), rs.getString("meaning_ko"), rs.getString("example_en"));
    }

    private static VillagePostcardDto read(ResultSet rs, int row) throws SQLException {
        return new VillagePostcardDto(rs.getObject("postcard_date", LocalDate.class), rs.getString("sender_id"),
                rs.getString("message_en"), rs.getString("message_ko"), expression(rs), rs.getBoolean("opened"));
    }
}
