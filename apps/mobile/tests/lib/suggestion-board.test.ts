import {
  SUGGESTION_BANNER, SUGGESTION_REPORT_REASONS, SUGGESTION_STATUS_LABEL, SUGGESTION_TABS, checkSuggestionDraft, codePointCount,
  suggestionBoardHasActivity, suggestionDateLabel, suggestionErrorMessage
} from "@/lib/suggestion-board";

test("탭은 베스트·최신·반영됨 세 개고, 상태 이름은 명세와 같다", () => {
  expect(SUGGESTION_TABS.map((tab) => [tab.id, tab.label])).toEqual([["best", "베스트"], ["latest", "최신"], ["done", "반영됨"]]);
  expect(SUGGESTION_STATUS_LABEL).toEqual({ OPEN: "접수됨", REVIEWING: "검토 중", PLANNED: "반영 예정", DONE: "반영 완료", DECLINED: "보류" });
  expect(SUGGESTION_REPORT_REASONS.map((reason) => reason.id)).toEqual(["SPAM", "ABUSE", "INAPPROPRIATE", "OTHER"]);
});

test("안내 문구는 정해진 글이고, 아이템 이름·확정 지급·작성량 보상을 말하지 않는다", () => {
  expect(SUGGESTION_BANNER).toBe("개발자가 하나하나 읽고 있어요. 도움이 된 제안에는 특별한 작은 선물이 찾아갈 수도 있어요.");
  expect(SUGGESTION_BANNER).not.toMatch(/룹|포인트|아이템|무조건|반드시|꼭|지급|보상/);
});

test("글자 수는 양 끝 공백을 뗀 유니코드 코드 포인트로 센다", () => {
  expect(codePointCount("  안녕  ")).toBe(2);
  expect(codePointCount("😀😀")).toBe(2);
  expect(codePointCount("   ")).toBe(0);
});

test("제목 2~80자, 본문 5~1,000자(공백만은 안 된다)", () => {
  expect(checkSuggestionDraft({ title: "가", content: "다섯 글자요" })).toMatchObject({ titleOk: false, contentOk: true, valid: false });
  expect(checkSuggestionDraft({ title: "가나", content: "가나다라" })).toMatchObject({ titleOk: true, contentOk: false, valid: false });
  expect(checkSuggestionDraft({ title: "가나", content: "가나다라마" }).valid).toBe(true);
  expect(checkSuggestionDraft({ title: "가".repeat(80), content: "가".repeat(1000) }).valid).toBe(true);
  expect(checkSuggestionDraft({ title: "가".repeat(81), content: "가".repeat(5) }).titleOk).toBe(false);
  expect(checkSuggestionDraft({ title: "가나", content: "가".repeat(1001) }).contentOk).toBe(false);
  expect(checkSuggestionDraft({ title: "     ", content: "      " }).valid).toBe(false);
  // 이모지는 한 글자로 센다
  expect(checkSuggestionDraft({ title: "😀".repeat(80), content: "😀".repeat(5) }).valid).toBe(true);
});

test("글이 있으면 마을 게시판에 새 소식이 있다고 본다", () => {
  expect(suggestionBoardHasActivity(null)).toBe(false);
  expect(suggestionBoardHasActivity({ totalCount: 0, bestCount: 0, latestPostAt: null })).toBe(false);
  expect(suggestionBoardHasActivity({ totalCount: 2, bestCount: 0, latestPostAt: "2026-12-06T02:00:00Z" })).toBe(true);
  expect(suggestionBoardHasActivity({ totalCount: 0, bestCount: 1, latestPostAt: null })).toBe(true);
});

test("날짜는 한국 시간 기준 M월 D일이다", () => {
  expect(suggestionDateLabel("2026-12-06T02:00:00Z")).toBe("12월 6일");
  expect(suggestionDateLabel("2026-12-06T16:00:00Z")).toBe("12월 7일");
  expect(suggestionDateLabel("몰라")).toBe("");
});

test("오류 코드마다 한국어 안내를 준다", () => {
  expect(suggestionErrorMessage({ status: 429, code: "SUGGESTION_DAILY_LIMIT" }, "x")).toContain("5번");
  expect(suggestionErrorMessage({ status: 409, code: "SUGGESTION_ALREADY_REPORTED" }, "x")).toBe("이미 신고한 글이에요.");
  expect(suggestionErrorMessage({ status: 400, code: "SUGGESTION_SELF_ACTION" }, "x")).toBe("내 글에는 쓸 수 없어요.");
  expect(suggestionErrorMessage({ status: 404, code: "SUGGESTION_NOT_FOUND" }, "x")).toContain("사라진");
  expect(suggestionErrorMessage({ status: 401, code: "LOGIN_REQUIRED" }, "x")).toContain("로그인");
  expect(suggestionErrorMessage({ status: 401 }, "x")).toContain("로그인");
  expect(suggestionErrorMessage({ status: 500 }, "잠시 후 다시")).toBe("잠시 후 다시");
});

test("서버에 닿지 못한 오류(이미 한국어)는 그 글을 쓰고, 영어 오류는 fallback을 쓴다", () => {
  expect(suggestionErrorMessage(new Error("서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요."), "x"))
    .toBe("서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.");
  expect(suggestionErrorMessage(new Error("Network request failed"), "다시 시도해 주세요")).toBe("다시 시도해 주세요");
  expect(suggestionErrorMessage(undefined, "기본")).toBe("기본");
});
