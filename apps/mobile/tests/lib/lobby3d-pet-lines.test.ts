// 라룹이 펫을 눌렀을 때 하는 말(src/lib/lobby3d/pet-lines.ts): 로비 인사와 같은 학습 상태로 말을 고르고,
// 누를 때마다 상태 말과 영어 한마디 팁을 번갈아 한다. 어느 말풍선에도 쓰기로 가는 버튼이 있다.
import type { LearningStatus } from "@/lib/lobby3d/lobby-greeting";
import { PET_TIPS, petLine, petStatusLine } from "@/lib/lobby3d/pet-lines";

const BASE: LearningStatus = {
  ready: true,
  answerSessions: 12,
  diaryEntries: 3,
  hasIncomplete: false,
  completedToday: false,
  streakDays: 0,
  lastWritingDate: null,
  historyKnown: false,
  today: "2026-11-30"
};

describe("라룹이 펫 상태 말", () => {
  it("처음 온 사람(작문·일기 0)에게는 인사하며 첫 문장을 권한다", () => {
    expect(petStatusLine({ ...BASE, answerSessions: 0, diaryEntries: 0 })).toEqual({
      line: "안녕, 나는 라룹이야! 첫 영어 문장을 같이 써 볼까?",
      button: { label: "쓰러 가기", kind: "question" },
      action: "wave"
    });
  });

  it("쓰다 만 답이 있으면 이어 쓰기를 권하고 버튼이 이어 쓰기다", () => {
    expect(petStatusLine({ ...BASE, hasIncomplete: true, completedToday: true })).toEqual({
      line: "쓰다 만 답이 있어. 마저 써 볼까?",
      button: { label: "이어 쓰기", kind: "resume" },
      action: "point"
    });
  });

  it("오늘 썼으면 칭찬한다(연속 2일 이상이면 연속 일수로)", () => {
    expect(petStatusLine({ ...BASE, completedToday: true, streakDays: 5 })).toEqual({
      line: "5일 연속이야! 오늘도 해냈네, 최고야!",
      button: { label: "더 써 보기", kind: "question" },
      action: "hop"
    });
    expect(petStatusLine({ ...BASE, completedToday: true, streakDays: 1 }).line).toBe("오늘 쓰기 끝! 정말 잘했어.");
  });

  it("오늘 아직 안 썼으면 쓰기를 권한다(연속 3일 이상·1~2일·연속 없음에 따라 말이 다르다)", () => {
    expect(petStatusLine({ ...BASE, streakDays: 4 })).toEqual({
      line: "4일째 이어 쓰는 중! 오늘도 써서 기록을 이어 가자.",
      button: { label: "쓰러 가기", kind: "question" },
      action: "point"
    });
    expect(petStatusLine({ ...BASE, streakDays: 2 }).line).toBe("2일 연속 기록을 이어 가자! 오늘 한 문장 써 볼까?");
    expect(petStatusLine({ ...BASE, streakDays: 0 }).line).toBe("오늘은 아직 안 썼지? 나랑 한 문장만 써 보자!");
  });

  it("학습 상태를 모르면(로그인 전·홈 정보 없음) 쓰기를 권한다", () => {
    expect(petStatusLine(null)).toEqual({
      line: "오늘은 아직 안 썼지? 나랑 한 문장만 써 보자!",
      button: { label: "쓰러 가기", kind: "question" },
      action: "point"
    });
    expect(petStatusLine({ ...BASE, ready: false }).line).toBe("오늘은 아직 안 썼지? 나랑 한 문장만 써 보자!");
  });
});

describe("라룹이 펫 누를 때마다", () => {
  it("짝수 번째는 상태 말, 홀수 번째는 영어 팁을 차례로 하고 팁 목록을 다 돌면 처음부터 한다", () => {
    const status = { ...BASE, completedToday: true, streakDays: 3 };
    expect(petLine(status, 0).line).toBe("3일 연속이야! 오늘도 해냈네, 최고야!");
    expect(petLine(status, 1).line).toBe(PET_TIPS[0]);
    expect(petLine(status, 2).line).toBe("3일 연속이야! 오늘도 해냈네, 최고야!");
    expect(petLine(status, 3).line).toBe(PET_TIPS[1]);
    expect(petLine(status, PET_TIPS.length * 2 + 1).line).toBe(PET_TIPS[0]);
  });

  it("팁에도 상태 말과 같은 버튼이 붙고, 팁을 말할 때는 손을 흔든다", () => {
    const resume = petLine({ ...BASE, hasIncomplete: true }, 1);
    expect(resume.button).toEqual({ label: "이어 쓰기", kind: "resume" });
    expect(resume.action).toBe("wave");
    expect(petLine(null, 1).button).toEqual({ label: "쓰러 가기", kind: "question" });
  });

  it("팁은 모두 '영어 한마디!'로 시작하는 짧은 한국어 말이다", () => {
    expect(PET_TIPS.length).toBe(6);
    for (const tip of PET_TIPS) {
      expect(tip.startsWith("영어 한마디! ")).toBe(true);
      expect(tip.length).toBeLessThanOrEqual(45);
    }
  });
});
