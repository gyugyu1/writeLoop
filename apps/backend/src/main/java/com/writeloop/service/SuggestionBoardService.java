package com.writeloop.service;

import com.writeloop.dto.SuggestionBoard.*;
import com.writeloop.exception.ApiException;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;

import static com.writeloop.service.SuggestionBoardQueries.invalid;
import static com.writeloop.service.SuggestionBoardQueries.missing;

@Service
@Transactional
@RequiredArgsConstructor
public class SuggestionBoardService {
    private final NamedParameterJdbcTemplate jdbc;
    private final SuggestionBoardQueries queries;

    public Post create(long viewer, Create request) {
        String title = text(request.title(), 2, 80, "제목");
        String content = text(request.content(), 5, 1000, "본문");
        if (request.anonymous() == null) throw invalid("익명 여부가 필요해요.");
        var params = new MapSqlParameterSource("viewer", viewer);
        // The service sets every MySQL session to KST. Both assignments run under the user's row lock.
        int reserved = jdbc.update("""
                update users set suggestion_quota_used = if(suggestion_quota_day=current_date,
                                                           suggestion_quota_used+1, 1),
                                 suggestion_quota_day = current_date, updated_at=updated_at
                where id=:viewer and (suggestion_quota_day is null or suggestion_quota_day<>current_date
                                      or suggestion_quota_used<5)
                """, params);
        if (reserved == 0) {
            if (jdbc.queryForObject("select count(*) from users where id=:viewer", params, Integer.class) == 0) {
                throw new ApiException(HttpStatus.UNAUTHORIZED, "LOGIN_REQUIRED", "로그인이 필요해요.");
            }
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "SUGGESTION_DAILY_LIMIT", "하루에 5건까지 작성할 수 있어요.");
        }
        var keys = new GeneratedKeyHolder();
        params.addValue("title", title).addValue("content", content).addValue("anonymous", request.anonymous());
        jdbc.update("""
                insert into suggestion_posts (user_id,title,content,anonymous,created_at,updated_at)
                values (:viewer,:title,:content,:anonymous,utc_timestamp(6),utc_timestamp(6))
                """, params, keys, new String[]{"id"});
        return queries.created(viewer, keys.getKey().longValue());
    }

    public void deleteOwn(long viewer, long id) {
        var params = params(viewer, id);
        if (ownerForUpdate(params) != viewer) {
            throw new ApiException(HttpStatus.FORBIDDEN, "SUGGESTION_NOT_OWNER", "본인의 글만 삭제할 수 있어요.");
        }
        deletePost(id);
    }

    public void deletePost(long id) {
        if (jdbc.update("delete from suggestion_posts where id=:id", new MapSqlParameterSource("id", id)) == 0) {
            throw missing();
        }
    }

    public Vote upvote(long viewer, long id) {
        var params = params(viewer, id);
        otherAuthor(viewer, visibleOwner(params));
        boolean adding = jdbc.queryForObject(
                "select count(*) from suggestion_upvotes where post_id=:id and user_id=:viewer", params, Integer.class) == 0;
        if (adding) {
            jdbc.update("insert into suggestion_upvotes (post_id,user_id) values (:id,:viewer)", params);
        } else {
            jdbc.update("delete from suggestion_upvotes where post_id=:id and user_id=:viewer", params);
        }
        long count = jdbc.queryForObject("select count(*) from suggestion_upvotes where post_id=:id", params, Long.class);
        return new Vote(adding, count);
    }

    public void report(long viewer, long id, ReportRequest request) {
        if (request.reason() == null) throw invalid("신고 사유가 필요해요.");
        String detail = optionalText(request.detail(), 1000, "신고 메모");
        var params = params(viewer, id);
        otherAuthor(viewer, visibleOwner(params));
        if (jdbc.queryForObject("select count(*) from suggestion_reports where post_id=:id and user_id=:viewer",
                params, Integer.class) > 0) {
            throw new ApiException(HttpStatus.CONFLICT, "SUGGESTION_ALREADY_REPORTED", "이미 신고한 글이에요.");
        }
        params.addValue("reason", request.reason().name()).addValue("detail", detail);
        jdbc.update("""
                insert into suggestion_reports (post_id,user_id,reason,detail,created_at)
                values (:id,:viewer,:reason,:detail,utc_timestamp(6))
                """, params);
        if (jdbc.queryForObject("select count(*) from suggestion_reports where post_id=:id", params, Long.class) >= 5) {
            jdbc.update("""
                    update suggestion_posts set hidden=true, hidden_reason='AUTO_REPORT_THRESHOLD', updated_at=utc_timestamp(6)
                    where id=:id
                    """, params);
        }
    }

    public void hide(long viewer, long id) {
        var params = params(viewer, id);
        visibleOwner(params);
        jdbc.update("insert into suggestion_post_hides (post_id,user_id) values (:id,:viewer)", params);
    }

    public void block(long viewer, long id) {
        var params = params(viewer, id);
        long owner = visibleOwner(params);
        otherAuthor(viewer, owner);
        jdbc.update("""
                insert into suggestion_user_blocks (user_id,blocked_user_id) values (:viewer,:owner)
                on duplicate key update blocked_user_id=:owner
                """, params.addValue("owner", owner));
    }

    public void edit(long id, Edit edit) {
        var params = new MapSqlParameterSource("id", id);
        List<String> changes = new ArrayList<>();
        if (edit.status() != null) {
            changes.add("status=:status");
            params.addValue("status", edit.status().name());
        }
        if (edit.adminReply() != null) {
            String reply = optionalText(edit.adminReply(), 4000, "개발자 답변");
            changes.add("admin_reply=:reply");
            changes.add(reply == null ? "admin_replied_at=null" : "admin_replied_at=utc_timestamp(6)");
            params.addValue("reply", reply);
        }
        if (edit.hidden() != null) {
            changes.add("hidden=:hidden");
            changes.add("hidden_reason=:reason");
            params.addValue("hidden", edit.hidden()).addValue("reason", edit.hidden() ? "ADMIN" : null);
        }
        if (changes.isEmpty()) throw invalid("변경할 항목이 필요해요.");
        ownerForUpdate(params);
        changes.add("updated_at=utc_timestamp(6)");
        jdbc.update("update suggestion_posts set " + String.join(", ", changes) + " where id=:id", params);
    }

    private static MapSqlParameterSource params(long viewer, long id) {
        return new MapSqlParameterSource("viewer", viewer).addValue("id", id);
    }

    private long ownerForUpdate(MapSqlParameterSource params) {
        var owners = jdbc.queryForList("select user_id from suggestion_posts where id=:id for update", params, Long.class);
        if (owners.isEmpty()) throw missing();
        return owners.getFirst();
    }

    private long visibleOwner(MapSqlParameterSource params) {
        // Lock before the first snapshot read so concurrent toggles/reports observe the previous commit.
        long owner = ownerForUpdate(params);
        if (jdbc.queryForObject("select count(*) from suggestion_posts p where p.id=:id and "
                + SuggestionBoardQueries.VISIBLE, params, Integer.class) == 0) throw missing();
        return owner;
    }

    private static void otherAuthor(long viewer, long owner) {
        if (viewer == owner) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "SUGGESTION_SELF_ACTION", "본인 글에는 사용할 수 없어요.");
        }
    }

    static String text(String value, int min, int max, String field) {
        String result = value == null ? "" : value.strip();
        int length = result.codePointCount(0, result.length());
        if (length < min || length > max || result.codePoints().allMatch(c -> Character.isWhitespace(c) || Character.isSpaceChar(c))) {
            throw invalid(field + " 길이는 " + min + "~" + max + "자여야 해요.");
        }
        return result;
    }

    private static String optionalText(String value, int max, String field) {
        return value == null || value.isBlank() ? null : text(value, 1, max, field);
    }
}
