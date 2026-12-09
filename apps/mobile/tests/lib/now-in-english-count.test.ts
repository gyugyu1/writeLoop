import { formatNowInEnglishCount, NOW_IN_ENGLISH_SERVER_LIST_LIMIT } from "@/lib/now-in-english-count";

describe("formatNowInEnglishCount", () => {
  it("서버 목록 한도(120) 미만이면 그대로 센다", () => {
    expect(NOW_IN_ENGLISH_SERVER_LIST_LIMIT).toBe(120);
    expect(formatNowInEnglishCount(0)).toBe("0");
    expect(formatNowInEnglishCount(119)).toBe("119");
  });

  it("한도에 닿으면 '이상'을 뜻하는 +를 붙인다", () => {
    expect(formatNowInEnglishCount(120)).toBe("120+");
    expect(formatNowInEnglishCount(1234)).toBe("1,234+");
  });
});
