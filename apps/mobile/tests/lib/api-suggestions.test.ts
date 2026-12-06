import { apiFetch } from "@/lib/api/http";
import {
  blockSuggestionAuthor, createSuggestion, deleteSuggestion, getSuggestionSummary, getSuggestions, hideSuggestion, readSuggestionPost,
  reportSuggestion, toggleSuggestionUpvote
} from "@/lib/api/suggestions";

jest.mock("@/lib/api/http", () => ({
  apiFetch: jest.fn(),
  parseApiError: jest.fn(async (response: { status: number }, fallback: string) => Object.assign(new Error(fallback), { status: response.status }))
}));

const wire = {
  id: 123,
  title: "마을 의자",
  content: "광장에 의자를 추가해 주세요.",
  anonymous: true,
  authorDisplayName: "마을 주민",
  isMine: false,
  isBest: true,
  upvotedByMe: true,
  reportedByMe: false,
  upvoteCount: 4,
  status: "OPEN",
  adminReply: null,
  adminRepliedAt: null,
  createdAt: "2026-12-06T02:00:00Z",
  updatedAt: "2026-12-06T02:00:00Z"
};
const ok = (value?: unknown, status = 200) => ({ ok: true, status, json: async () => value }) as Response;
const fail = (status: number) => ({ ok: false, status, json: async () => ({}) }) as Response;

beforeEach(() => jest.mocked(apiFetch).mockReset());

test("목록은 탭·쪽·크기를 쿼리로 보내고 글을 읽는다", async () => {
  jest.mocked(apiFetch).mockResolvedValueOnce(ok({ items: [wire], page: 1, size: 20, hasNext: true }));
  const page = await getSuggestions("best", 1, 20);
  expect(apiFetch).toHaveBeenCalledWith("/api/village/suggestions?tab=best&page=1&size=20");
  expect(page).toMatchObject({ page: 1, size: 20, hasNext: true });
  expect(page.items[0]).toMatchObject({ id: 123, title: "마을 의자", anonymous: true, authorDisplayName: "마을 주민", upvoteCount: 4, status: "OPEN" });
});

test("목록 기본값은 0쪽·20개고, 반영됨 탭은 done이다", async () => {
  jest.mocked(apiFetch).mockResolvedValueOnce(ok({ items: [], page: 0, size: 20, hasNext: false }));
  await getSuggestions("done");
  expect(apiFetch).toHaveBeenCalledWith("/api/village/suggestions?tab=done&page=0&size=20");
});

test("모양이 다른 글은 건너뛰고, 모르는 상태는 접수됨으로 읽고, 익명 글은 늘 마을 주민이다", async () => {
  jest.mocked(apiFetch).mockResolvedValueOnce(ok({
    items: [{ id: "x" }, { ...wire, id: 7, status: "SOMETHING_NEW", anonymous: true, authorDisplayName: "누군가" }, null],
    page: 0, size: 20, hasNext: false
  }));
  const page = await getSuggestions("latest");
  expect(page.items).toHaveLength(1);
  expect(page.items[0]).toMatchObject({ id: 7, status: "OPEN", authorDisplayName: "마을 주민" });
  jest.mocked(apiFetch).mockResolvedValueOnce(ok({ nope: true }));
  await expect(getSuggestions("latest")).rejects.toThrow();
  expect(readSuggestionPost({ ...wire, anonymous: false, authorDisplayName: "라룹" })?.authorDisplayName).toBe("라룹");
});

test("목록 오류는 서버 상태와 함께 던진다", async () => {
  jest.mocked(apiFetch).mockResolvedValueOnce(fail(401));
  await expect(getSuggestions("best")).rejects.toMatchObject({ status: 401 });
});

test("요약을 읽는다(빈 게시판은 0, 0, null)", async () => {
  jest.mocked(apiFetch).mockResolvedValueOnce(ok({ totalCount: 18, bestCount: 3, latestPostAt: "2026-12-06T02:00:00Z" }));
  await expect(getSuggestionSummary()).resolves.toEqual({ totalCount: 18, bestCount: 3, latestPostAt: "2026-12-06T02:00:00Z" });
  expect(apiFetch).toHaveBeenCalledWith("/api/village/suggestions/summary");
  jest.mocked(apiFetch).mockResolvedValueOnce(ok({ totalCount: 0, bestCount: 0, latestPostAt: null }));
  await expect(getSuggestionSummary()).resolves.toEqual({ totalCount: 0, bestCount: 0, latestPostAt: null });
  jest.mocked(apiFetch).mockResolvedValueOnce(ok({ totalCount: "많이" }));
  await expect(getSuggestionSummary()).rejects.toThrow();
});

test("글쓰기는 제목·본문의 양 끝 공백을 떼고 세 필드를 JSON으로 보낸다", async () => {
  jest.mocked(apiFetch).mockResolvedValueOnce(ok(wire, 201));
  const post = await createSuggestion({ title: "  마을 의자 ", content: " 광장에 의자를 추가해 주세요.\n", anonymous: true });
  const [path, init] = jest.mocked(apiFetch).mock.calls[0];
  expect(path).toBe("/api/village/suggestions");
  expect(init).toMatchObject({ method: "POST" });
  expect(new Headers(init?.headers).get("Content-Type")).toBe("application/json");
  expect(JSON.parse(String(init?.body))).toEqual({ title: "마을 의자", content: "광장에 의자를 추가해 주세요.", anonymous: true });
  expect(post.id).toBe(123);
});

test("글쓰기 오류(429)는 서버 상태를 그대로 던진다", async () => {
  jest.mocked(apiFetch).mockResolvedValueOnce(fail(429));
  await expect(createSuggestion({ title: "제목", content: "내용입니다", anonymous: false })).rejects.toMatchObject({ status: 429 });
});

test("삭제는 DELETE, 숨기기·차단은 본문 없는 POST다", async () => {
  jest.mocked(apiFetch).mockResolvedValue(ok(undefined, 204));
  await deleteSuggestion(5);
  expect(apiFetch).toHaveBeenLastCalledWith("/api/village/suggestions/5", { method: "DELETE" });
  await hideSuggestion(5);
  expect(apiFetch).toHaveBeenLastCalledWith("/api/village/suggestions/5/hide", { method: "POST" });
  await blockSuggestionAuthor(5);
  expect(apiFetch).toHaveBeenLastCalledWith("/api/village/suggestions/5/block-author", { method: "POST" });
});

test("추천은 POST 하나로 켜고 끄며 서버가 돌려준 값을 쓴다(비추천 호출은 없다)", async () => {
  jest.mocked(apiFetch).mockResolvedValueOnce(ok({ upvotedByMe: false, upvoteCount: 3 }));
  await expect(toggleSuggestionUpvote(9)).resolves.toEqual({ upvotedByMe: false, upvoteCount: 3 });
  expect(apiFetch).toHaveBeenCalledWith("/api/village/suggestions/9/upvote", { method: "POST" });
  jest.mocked(apiFetch).mockResolvedValueOnce(ok({ nope: 1 }));
  await expect(toggleSuggestionUpvote(9)).rejects.toThrow();
  jest.mocked(apiFetch).mockResolvedValueOnce(fail(400));
  await expect(toggleSuggestionUpvote(9)).rejects.toMatchObject({ status: 400 });
});

test("신고는 사유와 선택 메모를 보낸다(메모가 비면 보내지 않는다)", async () => {
  jest.mocked(apiFetch).mockResolvedValue(ok(undefined, 204));
  await reportSuggestion(4, "SPAM", " 같은 글 반복 ");
  const [path, init] = jest.mocked(apiFetch).mock.calls[0];
  expect(path).toBe("/api/village/suggestions/4/report");
  expect(JSON.parse(String(init?.body))).toEqual({ reason: "SPAM", detail: "같은 글 반복" });
  await reportSuggestion(4, "OTHER", "   ");
  expect(JSON.parse(String(jest.mocked(apiFetch).mock.calls[1][1]?.body))).toEqual({ reason: "OTHER" });
  jest.mocked(apiFetch).mockResolvedValueOnce(fail(409));
  await expect(reportSuggestion(4, "ABUSE")).rejects.toMatchObject({ status: 409 });
});
