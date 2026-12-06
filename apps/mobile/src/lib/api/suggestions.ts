import type {
  SuggestionDraft, SuggestionPage, SuggestionPost, SuggestionReportReason, SuggestionStatus, SuggestionSummary, SuggestionTab,
  SuggestionUpvoteResult
} from "../types";
import { apiFetch, parseApiError } from "./http";

// 시청 앞 마을 건의 게시판. 기준 경로와 응답 모양은 private 명세 '백엔드 API 계약'을 따른다.
const BASE = "/api/village/suggestions";
const STATUSES: readonly SuggestionStatus[] = ["OPEN", "REVIEWING", "PLANNED", "DONE", "DECLINED"];

const isText = (value: unknown): value is string => typeof value === "string";
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** 글 하나를 읽는다. 필수 값이 없거나 모양이 다르면 null(목록은 그 글만 건너뛴다). 모르는 상태 값은 접수됨으로 본다 */
export function readSuggestionPost(value: unknown): SuggestionPost | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (!Number.isSafeInteger(record.id) || !isText(record.title) || !isText(record.content) || !isText(record.createdAt)) return null;
  const status = STATUSES.find((candidate) => candidate === record.status) ?? "OPEN";
  const anonymous = record.anonymous === true;
  return {
    id: record.id as number,
    title: record.title,
    content: record.content,
    anonymous,
    authorDisplayName: anonymous || !isText(record.authorDisplayName) || !record.authorDisplayName.trim() ? "마을 주민" : record.authorDisplayName,
    isMine: record.isMine === true,
    isBest: record.isBest === true,
    upvotedByMe: record.upvotedByMe === true,
    reportedByMe: record.reportedByMe === true,
    upvoteCount: isCount(record.upvoteCount) ? Math.max(0, Math.trunc(record.upvoteCount)) : 0,
    status,
    adminReply: isText(record.adminReply) && record.adminReply.trim() ? record.adminReply : null,
    adminRepliedAt: isText(record.adminRepliedAt) ? record.adminRepliedAt : null,
    createdAt: record.createdAt,
    updatedAt: isText(record.updatedAt) ? record.updatedAt : record.createdAt
  };
}

function readPage(value: unknown): SuggestionPage {
  const record = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  if (!record || !Array.isArray(record.items)) throw new Error("건의 목록을 읽을 수 없어요.");
  return {
    items: record.items.map(readSuggestionPost).filter((post): post is SuggestionPost => post !== null),
    page: isCount(record.page) ? record.page : 0,
    size: isCount(record.size) ? record.size : 20,
    hasNext: record.hasNext === true
  };
}

export function readSuggestionSummary(value: unknown): SuggestionSummary | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (!isCount(record.totalCount) || !isCount(record.bestCount)) return null;
  return {
    totalCount: record.totalCount,
    bestCount: record.bestCount,
    latestPostAt: isText(record.latestPostAt) ? record.latestPostAt : null
  };
}

function json(body: unknown): RequestInit {
  return { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
}

/** 건의 목록(탭: best 베스트, latest 최신, done 반영됨). 페이지는 0부터 */
export async function getSuggestions(tab: SuggestionTab, page = 0, size = 20): Promise<SuggestionPage> {
  const response = await apiFetch(`${BASE}?tab=${tab}&page=${page}&size=${size}`);
  if (!response.ok) throw await parseApiError(response, "건의 글을 불러오지 못했어요.");
  return readPage(await response.json());
}

/** 게시판 요약(마을의 게시판 표시용). 개인 숨김·차단을 반영한 글 수 */
export async function getSuggestionSummary(): Promise<SuggestionSummary> {
  const response = await apiFetch(`${BASE}/summary`);
  if (!response.ok) throw await parseApiError(response, "게시판 소식을 불러오지 못했어요.");
  const summary = readSuggestionSummary(await response.json());
  if (!summary) throw new Error("게시판 소식을 읽을 수 없어요.");
  return summary;
}

/** 건의 글을 쓴다. 제목·본문은 양 끝 공백을 뗀 글자로 보낸다 */
export async function createSuggestion(draft: SuggestionDraft): Promise<SuggestionPost> {
  const response = await apiFetch(BASE, json({ title: draft.title.trim(), content: draft.content.trim(), anonymous: draft.anonymous }));
  if (!response.ok) throw await parseApiError(response, "건의를 남기지 못했어요.");
  const post = readSuggestionPost(await response.json());
  if (!post) throw new Error("남긴 건의를 읽을 수 없어요.");
  return post;
}

/** 내 글을 지운다 */
export async function deleteSuggestion(id: number): Promise<void> {
  const response = await apiFetch(`${BASE}/${id}`, { method: "DELETE" });
  if (!response.ok) throw await parseApiError(response, "글을 지우지 못했어요.");
}

/** 추천을 켜고 끈다(한 번 더 부르면 취소). 비추천은 없다 */
export async function toggleSuggestionUpvote(id: number): Promise<SuggestionUpvoteResult> {
  const response = await apiFetch(`${BASE}/${id}/upvote`, { method: "POST" });
  if (!response.ok) throw await parseApiError(response, "추천하지 못했어요.");
  const value = (await response.json()) as Record<string, unknown> | null;
  if (!value || typeof value.upvotedByMe !== "boolean" || !isCount(value.upvoteCount)) throw new Error("추천 결과를 읽을 수 없어요.");
  return { upvotedByMe: value.upvotedByMe, upvoteCount: Math.max(0, Math.trunc(value.upvoteCount)) };
}

/** 글을 신고한다. detail은 비우면 보내지 않는다(최대 1,000자) */
export async function reportSuggestion(id: number, reason: SuggestionReportReason, detail?: string): Promise<void> {
  const memo = detail?.trim();
  const response = await apiFetch(`${BASE}/${id}/report`, json(memo ? { reason, detail: memo } : { reason }));
  if (!response.ok) throw await parseApiError(response, "신고하지 못했어요.");
}

/** 이 글을 내 화면에서만 숨긴다 */
export async function hideSuggestion(id: number): Promise<void> {
  const response = await apiFetch(`${BASE}/${id}/hide`, { method: "POST" });
  if (!response.ok) throw await parseApiError(response, "글을 숨기지 못했어요.");
}

/** 이 글을 쓴 사람의 글을 내 화면에서 모두 숨긴다(작성자는 서버가 글 번호로 찾는다) */
export async function blockSuggestionAuthor(id: number): Promise<void> {
  const response = await apiFetch(`${BASE}/${id}/block-author`, { method: "POST" });
  if (!response.ok) throw await parseApiError(response, "작성자를 차단하지 못했어요.");
}
