import { getVisibleTopicLabel } from "@/lib/topic-label";

describe("getVisibleTopicLabel", () => {
  it("한글이 든 주제 이름은 앞뒤 공백만 줄여 그대로 돌려준다", () => {
    expect(getVisibleTopicLabel("  건강과 운동 ")).toBe("건강과 운동");
    expect(getVisibleTopicLabel("Intro 여행")).toBe("Intro 여행");
  });

  it("영어 내부 분류명은 숨기려고 빈 문자열을 돌려준다", () => {
    expect(getVisibleTopicLabel("Intro Goals - Goals and Habits")).toBe("");
    expect(getVisibleTopicLabel("Intro Entertainment - Movies Music Stories")).toBe("");
  });

  it("비어 있거나 없으면 빈 문자열이다", () => {
    expect(getVisibleTopicLabel("")).toBe("");
    expect(getVisibleTopicLabel("   ")).toBe("");
    expect(getVisibleTopicLabel(null)).toBe("");
    expect(getVisibleTopicLabel(undefined)).toBe("");
  });
});
