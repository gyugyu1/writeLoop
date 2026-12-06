package com.writeloop.service;

import com.writeloop.dto.SuggestionBoard.*;
import com.writeloop.exception.ApiException;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;

@Repository
@RequiredArgsConstructor
public class SuggestionBoardQueries {
    private final NamedParameterJdbcTemplate jdbc;

    static final String VISIBLE = """
            p.hidden = false
            and not exists (select 1 from suggestion_post_hides h where h.post_id=p.id and h.user_id=:viewer)
            and not exists (select 1 from suggestion_user_blocks b where b.blocked_user_id=p.user_id and b.user_id=:viewer)
            """;
    private static final String VOTE_COUNT = "(select count(*) from suggestion_upvotes v where v.post_id=p.id)";
    private static final String REPORT_COUNT = "(select count(*) from suggestion_reports r where r.post_id=p.id)";
    private static final String BEST = """
            with best as (
                select p.id, %s as votes from suggestion_posts p
                where %s and p.status in ('OPEN','REVIEWING','PLANNED')
                    and p.created_at >= utc_timestamp(6) - interval 30 day
                having votes >= 1
                order by votes desc, p.created_at desc, p.id desc limit 20
            )
            """.formatted(VOTE_COUNT, VISIBLE);
    private static final String POSTS = BEST + """
            select p.id, p.title, p.content, p.anonymous,
                case when p.anonymous then '마을 주민' else u.display_name end as author_name,
                p.user_id=:viewer as mine, best.id is not null as is_best,
                exists(select 1 from suggestion_upvotes v where v.post_id=p.id and v.user_id=:viewer) as voted,
                exists(select 1 from suggestion_reports r where r.post_id=p.id and r.user_id=:viewer) as reported,
                %s as votes, p.status, p.admin_reply, p.admin_replied_at, p.created_at, p.updated_at,
                p.hidden, p.hidden_reason
            """.formatted(VOTE_COUNT);
    private static final String FROM = """
             from suggestion_posts p join users u on u.id=p.user_id left join best on best.id=p.id
            """;
    private static final String LATEST = " order by p.created_at desc, p.id desc";

    public Page<Post> list(long viewer, String tab, int page, int size) {
        String filter = switch (tab) {
            case "best" -> "best.id is not null order by best.votes desc, p.created_at desc, p.id desc";
            case "latest" -> VISIBLE + LATEST;
            case "done" -> VISIBLE + """
                     and p.status='DONE'
                     order by greatest(p.updated_at, coalesce(p.admin_replied_at,p.created_at)) desc, p.id desc
                    """;
            default -> throw invalid("tab 값이 올바르지 않아요.");
        };
        return page(POSTS + FROM + " where " + filter, viewer(viewer), page, size, (rs, i) -> post(rs));
    }

    public Summary summary(long viewer) {
        return jdbc.queryForObject(BEST + """
                select count(*) as total, max(p.created_at) as latest, (select count(*) from best) as best_count
                from suggestion_posts p where
                """ + VISIBLE, viewer(viewer), (rs, i) ->
                new Summary(rs.getLong("total"), rs.getInt("best_count"), instant(rs, "latest")));
    }

    Post created(long viewer, long id) {
        return jdbc.queryForObject(POSTS + FROM + " where p.id=:id", viewer(viewer).addValue("id", id),
                (rs, i) -> post(rs));
    }

    public Page<Moderated> moderation(long viewer, Boolean hidden, Boolean reported, int page, int size) {
        var params = viewer(viewer);
        String query = POSTS + ", " + REPORT_COUNT + " as reports " + FROM + " where 1=1";
        if (hidden != null) {
            query += " and p.hidden=:hidden";
            params.addValue("hidden", hidden);
        }
        if (reported != null) {
            query += reported ? " and exists " : " and not exists ";
            query += "(select 1 from suggestion_reports r where r.post_id=p.id)";
        }
        return page(query + LATEST, params, page, size, (rs, i) ->
                new Moderated(post(rs), rs.getBoolean("hidden"), rs.getString("hidden_reason"), rs.getLong("reports")));
    }

    @Transactional(readOnly = true)
    public Page<Report> reports(long id, int page, int size) {
        var params = new MapSqlParameterSource("id", id);
        if (jdbc.queryForObject("select count(*) from suggestion_posts where id=:id", params, Integer.class) == 0) {
            throw missing();
        }
        return page("""
                select reason, detail, created_at from suggestion_reports where post_id=:id
                order by created_at desc, user_id desc
                """, params, page, size, (rs, i) -> new Report(Reason.valueOf(rs.getString("reason")),
                rs.getString("detail"), instant(rs, "created_at")));
    }

    private <T> Page<T> page(String sql, MapSqlParameterSource params, int page, int size, RowMapper<T> mapper) {
        if (page < 0 || size < 1 || size > 100) throw invalid("page는 0 이상, size는 1~100이어야 해요.");
        params.addValue("rows", size + 1).addValue("offset", (long) page * size);
        List<T> rows = jdbc.query(sql + " limit :rows offset :offset", params, mapper);
        boolean hasNext = rows.size() > size;
        return new Page<>(hasNext ? rows.subList(0, size) : rows, page, size, hasNext);
    }

    private Post post(ResultSet rs) throws SQLException {
        return new Post(rs.getLong("id"), rs.getString("title"), rs.getString("content"),
                rs.getBoolean("anonymous"), rs.getString("author_name"), rs.getBoolean("mine"),
                rs.getBoolean("is_best"), rs.getBoolean("voted"), rs.getBoolean("reported"), rs.getLong("votes"),
                Status.valueOf(rs.getString("status")), rs.getString("admin_reply"), instant(rs, "admin_replied_at"),
                instant(rs, "created_at"), instant(rs, "updated_at"));
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        LocalDateTime utc = rs.getObject(column, LocalDateTime.class);
        return utc == null ? null : utc.toInstant(ZoneOffset.UTC);
    }

    private static MapSqlParameterSource viewer(long viewer) {
        return new MapSqlParameterSource("viewer", viewer);
    }

    static ApiException invalid(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, "INVALID_SUGGESTION_REQUEST", message);
    }

    static ApiException missing() {
        return new ApiException(HttpStatus.NOT_FOUND, "SUGGESTION_NOT_FOUND", "건의 글을 찾을 수 없어요.");
    }
}
