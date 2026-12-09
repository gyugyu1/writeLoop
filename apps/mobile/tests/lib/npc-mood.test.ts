import { ApiError } from "@/lib/api/http";
import {
  NPC_MOOD_UX_HEADERS, isNpcMoodNegative, isNpcRepairOnly, newNpcRequestId, npcApologyHints, npcMoodImpression,
  npcReconciliationOpening, readGiftDecline, readReconciliation, readRelationshipTone
} from "@/lib/npc-mood";
import { npcImpressionLine, npcRelationImpression } from "@/lib/npc-friendship";

test("새 앱 요청 헤더는 X-Npc-Mood-UX: 1이다", () => {
  expect(NPC_MOOD_UX_HEADERS).toEqual({ "X-Npc-Mood-UX": "1" });
});

test("reserved·distant만 마이너스 tone이고, 없거나 모르는 값은 평소다", () => {
  expect(readRelationshipTone("reserved")).toBe("reserved");
  expect(readRelationshipTone("distant")).toBe("distant");
  for (const unknown of [undefined, null, "", "icy", "normal", -1, -2, {}]) {
    expect(readRelationshipTone(unknown)).toBeUndefined();
    expect(isNpcMoodNegative({ relationshipTone: unknown })).toBe(false);
  }
  expect(isNpcMoodNegative({ relationshipTone: "distant" })).toBe(true);
  expect(isNpcMoodNegative(null)).toBe(false);
});

test("reconciliation: only가 불리언일 때만 읽고, 오프닝은 다듬고, 힌트는 영어가 있는 것만 중복 없이 남긴다", () => {
  expect(readReconciliation(undefined)).toBeUndefined();
  expect(readReconciliation(null)).toBeUndefined();
  expect(readReconciliation("x")).toBeUndefined();
  expect(readReconciliation({ only: "yes" })).toBeUndefined();
  expect(readReconciliation([])).toBeUndefined();
  expect(readReconciliation({
    only: true, openingEn: " Hello. ", openingKo: " 안녕. ",
    hints: [{ phraseEn: " sorry ", meaningKo: "미안" }, { phraseEn: "sorry", meaningKo: "중복" }, { phraseEn: "  ", meaningKo: "빈" }, { meaningKo: "영어 없음" }, null, { phraseEn: "I didn't mean to ___" }]
  })).toEqual({
    only: true, openingEn: "Hello.", openingKo: "안녕.",
    hints: [{ phraseEn: "sorry", meaningKo: "미안" }, { phraseEn: "I didn't mean to ___", meaningKo: "" }]
  });
  expect(readReconciliation({ only: false })).toEqual({ only: false, openingEn: "", openingKo: "", hints: [] });
});

test("전용 재방문·오프닝·사과 힌트를 세션에서 읽는다", () => {
  const session = { relationshipTone: "reserved", reconciliation: { only: true, openingEn: "Well?", openingKo: "", hints: [{ phraseEn: "sorry", meaningKo: "미안" }] } };
  expect(isNpcRepairOnly(session)).toBe(true);
  expect(npcReconciliationOpening(session)).toEqual({ en: "Well?", ko: null });
  expect(npcApologyHints(session)).toEqual([{ phraseEn: "sorry", meaningKo: "미안" }]);
  expect(isNpcRepairOnly({ reconciliation: { only: false, openingEn: "x", openingKo: "", hints: [] } })).toBe(false);
  expect(isNpcRepairOnly(undefined)).toBe(false);
  expect(npcReconciliationOpening({ reconciliation: { only: true, openingEn: "", openingKo: "한국어만", hints: [] } })).toBeNull();
  expect(npcApologyHints({})).toEqual([]);
});

test("선물 거절은 422 NPC_GIFT_DECLINED이고 영어 대사가 있을 때만 읽는다", () => {
  const body = { replyEn: " Keep it for now. ", replyKo: "그건 네가 갖고 있어." };
  expect(readGiftDecline(new ApiError("그건 네가 갖고 있어.", 422, "NPC_GIFT_DECLINED", body))).toEqual({ replyEn: "Keep it for now.", replyKo: "그건 네가 갖고 있어." });
  // 한국어가 없으면 오류 메시지(서버가 성격별 거절을 담는다)를 쓴다
  expect(readGiftDecline(new ApiError("마음만 받을게.", 422, "NPC_GIFT_DECLINED", { replyEn: "Thanks." }))).toEqual({ replyEn: "Thanks.", replyKo: "마음만 받을게." });
  expect(readGiftDecline(new ApiError("x", 422, "NPC_GIFT_DECLINED", { replyKo: "한국어만" }))).toBeNull();
  expect(readGiftDecline(new ApiError("x", 422, "NPC_GIFT_DECLINED"))).toBeNull();
  expect(readGiftDecline(new ApiError("x", 409, "NPC_GIFT_DECLINED", body))).toBeNull();
  expect(readGiftDecline(new ApiError("x", 422, "OTHER", body))).toBeNull();
  expect(readGiftDecline(new Error("x"))).toBeNull();
  expect(readGiftDecline(null)).toBeNull();
});

test("서버 한 줄이 없을 때의 인상은 기분별 문구이고 평소는 기존 친밀도 문구다", () => {
  expect(npcMoodImpression("distant", 5)).toBe("인사를 받아도 먼저 자리를 떠요.");
  expect(npcMoodImpression("reserved", 1)).toBe("말을 건네면 조금 거리를 둬요.");
  expect(npcMoodImpression("reserved", 2)).toBe("말을 건네면 조금 거리를 둬요.");
  expect(npcMoodImpression("reserved", 3)).toBe("늘 불러 주던 별명이 오늘은 들리지 않아요.");
  expect(npcMoodImpression(undefined, 3)).toBeNull();
  expect(npcImpressionLine({ serverLine: "서버 한 줄", tone: "distant", level: 4 })).toBe("서버 한 줄");
  expect(npcImpressionLine({ serverLine: "  ", tone: "distant", level: 4 })).toBe("인사를 받아도 먼저 자리를 떠요.");
  expect(npcImpressionLine({ serverLine: null, tone: "icy", level: 4 })).toBe(npcRelationImpression(4));
  expect(npcImpressionLine({ level: 2 })).toBe(npcRelationImpression(2));
});

test("멱등 키는 UUID 모양이고 매번 다르다", () => {
  const a = newNpcRequestId();
  const b = newNpcRequestId();
  expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  expect(a).not.toBe(b);
});

test("런타임 crypto가 없으면 난수 UUID v4로 대신한다", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  Object.defineProperty(globalThis, "crypto", { value: undefined, configurable: true });
  jest.isolateModules(() => {
    jest.doMock("expo-crypto", () => { throw new Error("native module missing"); });
    const { newNpcRequestId: fallback } = require("@/lib/npc-mood") as typeof import("@/lib/npc-mood");
    expect(fallback()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
  if (original) Object.defineProperty(globalThis, "crypto", original);
  else delete (globalThis as { crypto?: unknown }).crypto;
});
