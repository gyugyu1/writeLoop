import type { SuggestionDraft, SuggestionReportReason, SuggestionStatus, SuggestionSummary, SuggestionTab } from "./types";

// 시청 앞 마을 건의 게시판의 표시 글과 규칙(화면과 시험이 함께 쓴다).

export const SUGGESTION_TABS: readonly { id: SuggestionTab; label: string }[] = [
  { id: "best", label: "베스트" },
  { id: "latest", label: "최신" },
  { id: "done", label: "반영됨" }
];

export const SUGGESTION_STATUS_LABEL: Record<SuggestionStatus, string> = {
  OPEN: "접수됨",
  REVIEWING: "검토 중",
  PLANNED: "반영 예정",
  DONE: "반영 완료",
  DECLINED: "보류"
};

export const SUGGESTION_REPORT_REASONS: readonly { id: SuggestionReportReason; label: string }[] = [
  { id: "SPAM", label: "스팸·광고" },
  { id: "ABUSE", label: "욕설·비난" },
  { id: "INAPPROPRIATE", label: "부적절한 내용" },
  { id: "OTHER", label: "기타" }
];

/** 게시판 위 안내. 작은 선물이 '찾아갈 수도' 있다고만 하고, 무엇을 주는지·꼭 주는지는 말하지 않는다 */
export const SUGGESTION_BANNER = "개발자가 하나하나 읽고 있어요. 도움이 된 제안에는 특별한 작은 선물이 찾아갈 수도 있어요.";
export const SUGGESTION_ANONYMOUS_NAME = "마을 주민";

export const TITLE_MIN = 2;
export const TITLE_MAX = 80;
export const CONTENT_MIN = 5;
export const CONTENT_MAX = 1000;
export const REPORT_DETAIL_MAX = 1000;
/** 한국 시간 기준 하루에 남길 수 있는 글 수 */
export const DAILY_LIMIT = 5;

/** 양 끝 공백을 뗀 유니코드 코드 포인트 수(서버와 같은 기준) */
export function codePointCount(text: string) {
  let count = 0;
  for (const _ of text.trim()) count += 1;
  return count;
}

export type DraftCheck = { titleCount: number; contentCount: number; titleOk: boolean; contentOk: boolean; valid: boolean };

export function checkSuggestionDraft(draft: Pick<SuggestionDraft, "title" | "content">): DraftCheck {
  const titleCount = codePointCount(draft.title);
  const contentCount = codePointCount(draft.content);
  const titleOk = titleCount >= TITLE_MIN && titleCount <= TITLE_MAX;
  const contentOk = contentCount >= CONTENT_MIN && contentCount <= CONTENT_MAX;
  return { titleCount, contentCount, titleOk, contentOk, valid: titleOk && contentOk };
}

/** 게시판에 새 소식이 있다고 마을 게시판에 알릴지 */
export function suggestionBoardHasActivity(summary: SuggestionSummary | null | undefined) {
  return Boolean(summary && (summary.bestCount > 0 || summary.totalCount > 0));
}

/** 'M월 D일'(한국 시간). 읽을 수 없는 값이면 빈 글 */
export function suggestionDateLabel(iso: string) {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return "";
  const kst = new Date(time + 9 * 60 * 60 * 1000);
  return `${kst.getUTCMonth() + 1}월 ${kst.getUTCDate()}일`;
}

type ErrorLike = { status?: unknown; code?: unknown; message?: unknown };

/**
 * 건의 게시판 요청이 실패했을 때 보일 한국어 안내. 서버 코드·상태를 먼저 보고, 연결 문제처럼 이미 한국어인 오류 글은 그대로 쓴다.
 * 그 밖에는 부른 쪽이 정한 fallback이다.
 */
export function suggestionErrorMessage(error: unknown, fallback: string) {
  const { status, code, message } = (error && typeof error === "object" ? error : {}) as ErrorLike;
  switch (code) {
    case "SUGGESTION_DAILY_LIMIT":
      return `오늘은 건의를 ${DAILY_LIMIT}번 모두 남겼어요. 내일 다시 써 주세요.`;
    case "SUGGESTION_ALREADY_REPORTED":
      return "이미 신고한 글이에요.";
    case "SUGGESTION_SELF_ACTION":
      return "내 글에는 쓸 수 없어요.";
    case "SUGGESTION_NOT_OWNER":
      return "내가 쓴 글만 지울 수 있어요.";
    case "SUGGESTION_NOT_FOUND":
      return "이미 사라진 글이에요. 목록을 새로 불러올게요.";
    case "INVALID_SUGGESTION_REQUEST":
      return "내용을 다시 확인해 주세요.";
    case "ACCOUNT_CHANGED":
      return "로그인한 계정이 바뀌었어요. 게시판을 다시 열어 주세요.";
  }
  if (status === 401) return "로그인이 끝났어요. 다시 로그인해 주세요.";
  if (status === 429) return "요청이 너무 많아요. 잠시 후 다시 시도해 주세요.";
  // 서버에 닿지 못한 오류(연결 끊김·느린 응답)는 http 계층이 이미 한국어로 바꿔 둔다
  if (status === undefined && error instanceof Error && /[가-힣]/.test(message as string)) return message as string;
  return fallback;
}
