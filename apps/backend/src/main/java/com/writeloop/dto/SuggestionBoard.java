package com.writeloop.dto;

import java.time.Instant;
import java.util.List;

public final class SuggestionBoard {
    private SuggestionBoard() {}

    public enum Status { OPEN, REVIEWING, PLANNED, DONE, DECLINED }
    public enum Reason { SPAM, ABUSE, INAPPROPRIATE, OTHER }

    public record Create(String title, String content, Boolean anonymous) {}
    public record ReportRequest(Reason reason, String detail) {}
    public record Edit(Status status, String adminReply, Boolean hidden) {}
    public record Post(long id, String title, String content, boolean anonymous, String authorDisplayName,
                       boolean isMine, boolean isBest, boolean upvotedByMe, boolean reportedByMe,
                       long upvoteCount, Status status, String adminReply, Instant adminRepliedAt,
                       Instant createdAt, Instant updatedAt) {}
    public record Summary(long totalCount, int bestCount, Instant latestPostAt) {}
    public record Vote(boolean upvotedByMe, long upvoteCount) {}
    public record Moderated(Post post, boolean hidden, String hiddenReason, long reportCount) {}
    public record Report(Reason reason, String detail, Instant createdAt) {}
    public record Page<T>(List<T> items, int page, int size, boolean hasNext) {}
}
