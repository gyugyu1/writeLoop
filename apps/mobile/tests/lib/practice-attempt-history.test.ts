// 도장 카드 차수 넘기기의 기기 기록(src/lib/practice-attempt-history.ts): 피드백 응답 전체가 아니라 작은 값만 세션별로
// 남기고, 세션 수·글자 수 상한에서 오래된 것부터 지우며, 다른 계정이 남긴 기록은 읽지 않는다.
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  MAX_STORED_CHARS,
  MAX_STORED_SESSIONS,
  clearPracticeAttemptHistory,
  getPracticeAttempts,
  loadStoredAttemptViews,
  recordPracticeAttempt
} from "@/lib/practice-attempt-history";
import { getActiveStorageOwnerScope } from "@/lib/storage-owner";
import type { Feedback } from "@/lib/types";

jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
jest.mock("@/lib/storage-owner", () => ({
  ...jest.requireActual("@/lib/storage-owner"),
  getActiveStorageOwnerScope: jest.fn()
}));

// 계정마다 따로 둔 키(이 시험의 주인은 계정 7). 모바일은 로그인해야 쓸 수 있어 게스트 기록은 없다
const KEY = "writeloop_practice_attempt_views.user:7";

function feedback(sessionId: string, attemptNo: number, overrides: Partial<Feedback> = {}): Feedback {
  return {
    promptId: "prompt-1",
    sessionId,
    attemptNo,
    loopComplete: false,
    completionMessage: null,
    summary: "요약은 남기지 않는다",
    strengths: [`${attemptNo}차 잘한 점`],
    inlineFeedback: null,
    revisedAnswer: "고친 답은 남기지 않는다",
    modelAnswer: "",
    rewriteChallenge: "",
    answerKo: `${attemptNo}차 해석`,
    previousMissionResult:
      attemptNo > 1 ? { focusType: "SLOT", title: "이유 붙여보기", status: "RESOLVED", message: "해결했어요" } : null,
    ...overrides
  };
}

function record(sessionId: string, attemptNo: number, answer = `${sessionId} ${attemptNo}차 답`) {
  recordPracticeAttempt({ attemptNo, answer, feedback: feedback(sessionId, attemptNo) });
}

beforeEach(async () => {
  clearPracticeAttemptHistory();
  await AsyncStorage.clear();
  jest.mocked(getActiveStorageOwnerScope).mockReset().mockResolvedValue("user:7");
});

it("메모리 기록을 비워도(앱을 다시 켠 것처럼) 기기에 남긴 차수를 차수 순으로 읽는다", async () => {
  record("s-1", 2);
  record("s-1", 1);
  clearPracticeAttemptHistory();

  expect(getPracticeAttempts("s-1")).toEqual([]);
  expect(await loadStoredAttemptViews("s-1")).toEqual([
    { attemptNo: 1, answer: "s-1 1차 답", answerKo: "1차 해석", previousMissionResult: null, strength: "1차 잘한 점" },
    {
      attemptNo: 2,
      answer: "s-1 2차 답",
      answerKo: "2차 해석",
      previousMissionResult: { focusType: "SLOT", title: "이유 붙여보기", status: "RESOLVED", message: "해결했어요" },
      strength: "2차 잘한 점"
    }
  ]);
});

it("피드백 응답 전체가 아니라 차수 넘기기에 필요한 값만 남긴다", async () => {
  record("s-1", 1);
  await loadStoredAttemptViews("s-1");

  const raw = (await AsyncStorage.getItem(KEY)) ?? "";
  expect(raw).not.toContain("요약은 남기지 않는다");
  expect(raw).not.toContain("고친 답은 남기지 않는다");
  expect(Object.keys(JSON.parse(raw).sessions[0].attempts[0]).sort()).toEqual(
    ["answer", "answerKo", "attemptNo", "previousMissionResult", "strength"].sort()
  );
});

it(`세션은 ${MAX_STORED_SESSIONS}개까지 남기고, 가장 오래 손대지 않은 세션부터 지운다`, async () => {
  for (let index = 0; index < MAX_STORED_SESSIONS; index += 1) {
    record(`s-${index}`, 1);
  }
  // 처음 세션에 다시 손대면 가장 최근이 되어, 새 세션이 들어올 때 그다음으로 오래된 세션(s-1)이 지워진다
  record("s-0", 2);
  record(`s-${MAX_STORED_SESSIONS}`, 1);

  expect(await loadStoredAttemptViews("s-0")).toHaveLength(2);
  expect(await loadStoredAttemptViews("s-1")).toEqual([]);
  expect(await loadStoredAttemptViews("s-2")).toHaveLength(1);
  expect(JSON.parse((await AsyncStorage.getItem(KEY)) ?? "").sessions).toHaveLength(MAX_STORED_SESSIONS);
});

it("저장 값이 글자 수 상한을 넘으면 오래된 세션부터 지워 상한 안에 둔다", async () => {
  const longAnswer = "x".repeat(Math.ceil(MAX_STORED_CHARS / 3));
  record("old", 1, longAnswer);
  record("middle", 1, longAnswer);
  record("new", 1, longAnswer);
  record("new", 2, longAnswer);

  // 읽기가 앞선 저장이 끝나기를 기다린 뒤 저장 값을 본다
  expect(await loadStoredAttemptViews("new")).toHaveLength(2);
  expect(await loadStoredAttemptViews("old")).toEqual([]);
  const raw = (await AsyncStorage.getItem(KEY)) ?? "";
  expect(raw.length).toBeGreaterThan(0);
  expect(raw.length).toBeLessThanOrEqual(MAX_STORED_CHARS);
});

it("다른 계정이 남긴 기록은 읽지 않는다", async () => {
  record("s-1", 1);
  await loadStoredAttemptViews("s-1");

  jest.mocked(getActiveStorageOwnerScope).mockResolvedValue("user:8");
  expect(await loadStoredAttemptViews("s-1")).toEqual([]);
});

it("2차를 저장할 때 기기 저장소 읽기가 잠깐 실패해도 이미 저장한 1차를 지우지 않고, 다음 저장에서 2차도 함께 남긴다", async () => {
  record("s-1", 1);
  expect(await loadStoredAttemptViews("s-1")).toHaveLength(1);

  jest.spyOn(AsyncStorage, "getItem").mockRejectedValueOnce(new Error("busy"));
  record("s-1", 2);
  expect((await loadStoredAttemptViews("s-1")).map((view) => view.attemptNo)).toEqual([1]);

  record("s-1", 3);
  expect((await loadStoredAttemptViews("s-1")).map((view) => view.attemptNo)).toEqual([1, 2, 3]);
});

it("로그인하지 않았으면(게스트) 기기 기록을 남기지도 읽지도 않는다", async () => {
  jest.mocked(getActiveStorageOwnerScope).mockResolvedValue("guest");
  record("s-1", 1);

  expect(await loadStoredAttemptViews("s-1")).toEqual([]);
  expect(await AsyncStorage.getAllKeys()).toEqual([]);
});
