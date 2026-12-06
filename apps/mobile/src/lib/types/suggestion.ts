/** 시청 앞 마을 건의 게시판(/api/village/suggestions). 계약은 private 명세 '백엔드 API 계약'. */

export type SuggestionStatus = "OPEN" | "REVIEWING" | "PLANNED" | "DONE" | "DECLINED";
export type SuggestionTab = "best" | "latest" | "done";
export type SuggestionReportReason = "SPAM" | "ABUSE" | "INAPPROPRIATE" | "OTHER";

export interface SuggestionPost {
  id: number;
  title: string;
  content: string;
  anonymous: boolean;
  /** 익명 글은 늘 '마을 주민'. 작성자 식별 정보는 오지 않는다 */
  authorDisplayName: string;
  isMine: boolean;
  isBest: boolean;
  upvotedByMe: boolean;
  reportedByMe: boolean;
  upvoteCount: number;
  status: SuggestionStatus;
  adminReply: string | null;
  adminRepliedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SuggestionPage {
  items: SuggestionPost[];
  page: number;
  size: number;
  hasNext: boolean;
}

export interface SuggestionSummary {
  totalCount: number;
  bestCount: number;
  latestPostAt: string | null;
}

export interface SuggestionUpvoteResult {
  upvotedByMe: boolean;
  upvoteCount: number;
}

export interface SuggestionDraft {
  title: string;
  content: string;
  anonymous: boolean;
}
