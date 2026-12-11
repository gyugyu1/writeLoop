import { cachedExpressions, replaceExpressions } from "@/lib/saved-expression-cache";
import { currentHomeReadOwner, setHomeReadUser } from "@/lib/api/home-read-cache";
import { getNpcMissionRecords, getTodayNpcMission, requestNpcLaroopChance, replyNpcMission, submitNpcSmalltalk, getNpcGiftCandidates, submitNpcGift } from "@/lib/api";
import { readLoopPoints } from "@/lib/loop-points";
import { DEFAULT_LOBBY_LAYOUT } from "@/lib/lobby3d/lobby-layout";
import { toLobbyLayoutPayload } from "@/lib/lobby3d/lobby-layout-payload";
import { firstClear, mission, personalizedDoubleReward } from "../__fixtures__/npc-mission";

jest.mock("expo-secure-store", () => ({ getItemAsync: jest.fn(async () => "token") }));

const originalFetch = globalThis.fetch;
const fetchMock = jest.fn();
const respond = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body });
beforeEach(() => { globalThis.fetch = fetchMock.mockReset(); });
afterEach(() => { globalThis.fetch = originalFetch; jest.restoreAllMocks(); });

test("오늘 미션과 기본 30개 기록을 조회한다", async () => {
  fetchMock.mockResolvedValueOnce(respond(200, mission)).mockResolvedValueOnce(respond(200, [mission]));
  await expect(getTodayNpcMission("oliver")).resolves.toEqual(mission);
  await expect(getNpcMissionRecords()).resolves.toEqual([mission]);
  expect(fetchMock.mock.calls.map(([url]) => new URL(url).pathname + new URL(url).search)).toEqual([
    "/api/npc-missions/oliver/today", "/api/npc-missions/records?limit=30"
  ]);
});

test("답장 POST에 서버 마감보다 긴 타임아웃을 적용한다", async () => {
  setHomeReadUser(71);
  const owner = currentHomeReadOwner();
  replaceExpressions(owner, [{ id: 1, expression: "Hello", sourceType: "NPC_MISSION",
    saveCount: 1, createdAt: "", lastSavedAt: "", review: { petCandidate: true } }]);
  const timer = jest.spyOn(globalThis, "setTimeout");
  fetchMock.mockResolvedValue(respond(200, firstClear));
  await expect(replyNpcMission("hazel", "Hello!")).resolves.toEqual(firstClear);
  expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/api\/npc-missions\/hazel\/today\/reply$/),
    expect.objectContaining({ method: "POST", body: JSON.stringify({ message: "Hello!", reviewContext: { version: 1, prefilledExpressionIds: [], revealedExpressionIds: [], revealedHintIds: [] } }) }));
  expect(cachedExpressions(owner)).toEqual([]);
  setHomeReadUser(null);
  expect(timer.mock.calls.some(([, ms]) => Number(ms) >= 45_000)).toBe(true);
});

test("409 상태와 서버 안내를 보존하고 POST를 반복하지 않는다", async () => {
  fetchMock.mockResolvedValue(respond(409, { message: "답장 처리 중" }));
  await expect(replyNpcMission("oliver", "Hello")).rejects.toMatchObject({ status: 409, message: "답장 처리 중" });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test("맞춤 필드와 보너스 보상이 있는 답장 응답을 그대로 읽는다", async () => {
  fetchMock.mockResolvedValue(respond(200, personalizedDoubleReward));
  const result = await replyNpcMission("oliver", "I want to keep in touch with my friend.");
  expect(result.bonusReward).toEqual({ activity: "npcPractice", earned: 10, balance: 105, dailyLimitReached: false });
  expect((result.bonusReward ?? result.loopReward)?.balance).toBe(105);
  expect(result.session).toMatchObject({ personalized: true, targetExpressions: ["keep in touch", "look forward to"],
    practiceSucceeded: true, practiceBonusPoints: 10 });
  const turns = result.session.turns;
  expect(turns[1].practicedExpression).toBe("keep in touch");
  expect(turns[2].suggestedExpression).toEqual({ expression: "keep in touch", meaningKo: "연락을 이어가다", exampleEn: "Let's keep in touch." });
});

test("새 필드가 없는 옛 응답도 읽는다", async () => {
  const { personalized, targetExpressions, practiceSucceeded, practiceBonusPoints, ...legacy } = mission;
  fetchMock.mockResolvedValue(respond(200, { session: legacy, loopReward: null }));
  const result = await replyNpcMission("oliver", "Hello");
  expect(result.bonusReward ?? null).toBeNull();
  expect(result.session.targetExpressions ?? []).toEqual([]);
});

describe("이웃이 먼저 건넨 선물(neighborGift) 파싱", () => {
  const wearableGift = { kind: "wearable", itemType: "capOrange", itemId: "capOrange", nameKo: "주황 야구모자", nameEn: "Orange Cap" };
  const furnitureGift = { kind: "furniture", itemType: "walnutBed", itemId: "walnutBed-9", nameKo: "호두 침대", nameEn: "Walnut Bed" };
  const wardrobe = { items: [{ type: "capOrange", slot: "hat", acquiredAt: "2026-12-06T00:00:00Z" }], equipped: {} };

  test("옷 선물: neighborGift와 갱신된 옷장(wardrobe)을 그대로 읽고, layout은 null이다", async () => {
    fetchMock.mockResolvedValue(respond(200, { ...firstClear, neighborGift: wearableGift, wardrobe, layout: null }));
    const result = await replyNpcMission("oliver", "Hello");
    expect(result.neighborGift).toEqual(wearableGift);
    expect(result.wardrobe).toEqual(wardrobe);
    expect(result.layout).toBeNull();
  });

  test("가구 선물: 서버 배치(version·빈 stored·모르는 새 가구)는 로비 모양으로 정규화해 돌려준다", async () => {
    const base = toLobbyLayoutPayload(DEFAULT_LOBBY_LAYOUT);
    const future = { id: "future-1", type: "futureHologram", floor: { x: 1.5, z: 1.5, facing: 0 } };
    fetchMock.mockResolvedValue(respond(200, {
      ...firstClear, neighborGift: furnitureGift, wardrobe: null, layout: { version: base.version, items: [...base.items, future], stored: [] }
    }));
    const result = await replyNpcMission("oliver", "Hello");
    expect(result.neighborGift).toEqual(furnitureGift);
    expect(result.wardrobe).toBeNull();
    expect(result.layout).not.toBeNull();
    expect(result.layout).not.toHaveProperty("version");
    expect(result.layout).not.toHaveProperty("stored");
  });

  test("깨진 배치·옷장·선물 모양은 답장을 오류로 만들지 않고 null로 둔다", async () => {
    fetchMock.mockResolvedValue(respond(200, {
      ...firstClear, neighborGift: { kind: "toy", itemId: "x", nameKo: "장난감" }, wardrobe: ["bad"], layout: { version: 99, items: [] }
    }));
    const result = await replyNpcMission("oliver", "Hello");
    expect(result.neighborGift).toBeNull();
    expect(result.wardrobe).toBeNull();
    expect(result.layout).toBeNull();
    expect(result.session).toEqual(firstClear.session);
  });

  test("세 필드가 없는 옛 서버 응답은 필드를 새로 만들지 않는다", async () => {
    fetchMock.mockResolvedValue(respond(200, firstClear));
    const result = await replyNpcMission("oliver", "Hello");
    expect(result).not.toHaveProperty("neighborGift");
    expect(result).not.toHaveProperty("wardrobe");
    expect(result).not.toHaveProperty("layout");
  });
});

const smalltalk = {
  key: "oliver_morning_drink", promptEn: "Coffee or tea to start the day?", promptKo: "하루를 시작할 땐 커피야, 차야?", completed: false,
  options: [{ key: "coffee", labelKo: "따뜻한 커피", labelEn: "Warm coffee" }, { key: "tea", labelKo: "향긋한 차", labelEn: "Fragrant tea" }]
};

test("오늘 미션 응답의 smalltalk 필드를 그대로 읽고, 없거나 null인 옛·미지원 응답도 안전하다", async () => {
  fetchMock.mockResolvedValueOnce(respond(200, { ...mission, smalltalk }))
    .mockResolvedValueOnce(respond(200, { ...mission, smalltalk: null })).mockResolvedValueOnce(respond(200, mission));
  await expect(getTodayNpcMission("oliver")).resolves.toMatchObject({ smalltalk });
  await expect(getTodayNpcMission("oliver")).resolves.toMatchObject({ smalltalk: null });
  const legacy = await getTodayNpcMission("oliver");
  expect(legacy.smalltalk ?? null).toBeNull();
});

test("스몰톡 선택을 JSON choiceKey로 POST하고 반응·갱신된 세션·잔액을 읽는다", async () => {
  const body = {
    replyEn: "Coffee it is!", replyKo: "커피구나!", session: { ...mission, smalltalk: { ...smalltalk, completed: true } },
    balance: 125, rewarded: true, leveledUp: false
  };
  fetchMock.mockResolvedValue(respond(200, body));
  await expect(submitNpcSmalltalk("oliver", "coffee")).resolves.toEqual(body);
  expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/api\/npc-missions\/oliver\/today\/smalltalk$/),
    expect.objectContaining({ method: "POST", body: JSON.stringify({ choiceKey: "coffee" }) }));
});

test("스몰톡 선택이 잘못되면(400) 상태와 서버 안내를 보존하고 반복하지 않는다", async () => {
  fetchMock.mockResolvedValue(respond(400, { message: "알 수 없는 선택이에요." }));
  await expect(submitNpcSmalltalk("oliver", "nope")).rejects.toMatchObject({ status: 400, message: "알 수 없는 선택이에요." });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test("loopPoints 읽기는 실전 활용(npcPractice) 활동도 받아들이고 모르는 활동은 버린다", () => {
  const base = { earned: 10, balance: 5, dailyLimitReached: false };
  expect(readLoopPoints({ ...base, activity: "npcPractice" })).toEqual({ ...base, activity: "npcPractice" });
  expect(readLoopPoints({ ...base, activity: "toString" })).toBeNull();
  expect(readLoopPoints({ ...base, activity: "unknown" })).toBeNull();
});

describe("선물 API", () => {
  test("후보를 GET으로 조회하고 모양이 다른 후보는 버린다(오늘 이미 건넸는지도 읽는다)", async () => {
    const good = { kind: "wearable", itemType: "capOrange", itemId: "capOrange", nameKo: "주황 야구모자" };
    fetchMock.mockResolvedValue(respond(200, {
      giftGivenToday: false,
      candidates: [good, { kind: "pet", itemId: "x", nameKo: "이상한 것" }, { kind: "furniture", itemId: "", nameKo: "빈 id" }, null, "문자열"]
    }));
    await expect(getNpcGiftCandidates("oliver")).resolves.toEqual({ giftGivenToday: false, candidates: [good] });
    expect(new URL(fetchMock.mock.calls[0][0]).pathname).toBe("/api/npc-missions/oliver/gift-candidates");
    fetchMock.mockResolvedValue(respond(200, {}));
    await expect(getNpcGiftCandidates("oliver")).resolves.toEqual({ giftGivenToday: false, candidates: [] });
    fetchMock.mockResolvedValue(respond(200, { giftGivenToday: true, candidates: [] }));
    await expect(getNpcGiftCandidates("oliver")).resolves.toEqual({ giftGivenToday: true, candidates: [] });
  });

  test("선물은 종류와 id만 POST로 보내고 응답을 그대로 읽는다", async () => {
    const body = { replyEn: "Thanks!", replyKo: "고마워!", reactionTier: "LIKED", session: mission, balance: 100, leveledUp: false,
      grantedKeepsake: null, wardrobe: null, layout: null };
    fetchMock.mockResolvedValue(respond(200, body));
    await expect(submitNpcGift("hazel", { kind: "furniture", itemId: "walnutBed-2" })).resolves.toEqual(body);
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/api\/npc-missions\/hazel\/today\/gift$/),
      expect.objectContaining({ method: "POST", body: JSON.stringify({ kind: "furniture", itemId: "walnutBed-2" }) }));
  });

  test("서버 배치(version·빈 stored·모르는 새 가구)는 로비 모양으로 정규화해 돌려준다", async () => {
    const base = toLobbyLayoutPayload(DEFAULT_LOBBY_LAYOUT);
    const future = { id: "future-1", type: "futureHologram", floor: { x: 1.5, z: 1.5, facing: 0 } };
    const wire = { version: base.version, items: [...base.items, future], stored: [] };
    fetchMock.mockResolvedValue(respond(200, { replyEn: "Thanks!", replyKo: "고마워!", session: mission, layout: wire }));
    const result = await submitNpcGift("hazel", { kind: "furniture", itemId: "walnutBed-2" });
    const layout = result.layout!;
    expect(layout).not.toBeNull();
    expect(layout).not.toHaveProperty("version");
    expect(layout).not.toHaveProperty("stored");
    expect(layout.items.map((item) => item.id)).toEqual(base.items.map((item) => item.id));
    expect(layout.kept?.items).toEqual([future]);
  });

  test("배치 모양이 깨져 있어도 이미 건넨 선물이라 오류 없이 layout null로 돌려준다", async () => {
    fetchMock.mockResolvedValue(respond(200, { replyEn: "Thanks!", replyKo: "고마워!", session: mission, layout: { version: 99, items: "oops" } }));
    await expect(submitNpcGift("hazel", { kind: "furniture", itemId: "walnutBed-2" })).resolves.toMatchObject({ replyEn: "Thanks!", layout: null });
  });

  test("409(오늘 이미 건넴)·400(건넬 수 없음)은 상태와 서버 안내를 보존하고 POST를 반복하지 않는다", async () => {
    fetchMock.mockResolvedValue(respond(409, { message: "오늘은 이미 선물했어요." }));
    await expect(submitNpcGift("oliver", { kind: "wearable", itemId: "capOrange" })).rejects.toMatchObject({ status: 409, message: "오늘은 이미 선물했어요." });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fetchMock.mockResolvedValue(respond(400, { message: "착용 중인 옷이에요." }));
    await expect(submitNpcGift("oliver", { kind: "wearable", itemId: "capOrange" })).rejects.toMatchObject({ status: 400 });
  });
});

test("상점 세션·기록·답장의 종료 신호와 선물 한마디, 현재 턴 힌트를 읽는다", async () => {
  const gift = { kind: "furniture", itemId: "lamp-1", itemType: "lamp", nameKo: "전등", nameEn: "Lamp",
    messageEn: "This lamp is for you.", messageKo: "이 전등을 드릴게요." };
  const chance = { turnIndex: 1, coachLineKo: "이렇게 해 봐!", frames: [{ phrase: "I like ___", meaningKo: "나는 ___을 좋아해" }],
    phrases: [{ phrase: "soft light", meaningKo: "은은한 빛" }] };
  const session = { ...mission, npcId: "arthur", conversationEnded: true, userTurnCount: 1, maxUserTurns: 1,
    turns: [{ ...mission.turns[0], neighborGift: gift }], laroopChance: chance };
  fetchMock.mockResolvedValueOnce(respond(200, session)).mockResolvedValueOnce(respond(200, [session]))
    .mockResolvedValueOnce(respond(200, { session, loopReward: null, neighborGift: gift })).mockResolvedValueOnce(respond(200, chance));
  expect(await getTodayNpcMission("arthur")).toEqual(session);
  expect(await getNpcMissionRecords()).toEqual([session]);
  expect(await replyNpcMission("arthur", "Goodbye!")).toMatchObject({ session, neighborGift: gift });
  expect(await requestNpcLaroopChance("arthur", " 은은한 빛 ")).toEqual(chance);
  expect(fetchMock).toHaveBeenLastCalledWith(expect.stringMatching(/arthur\/today\/laroop-chance$/),
    expect.objectContaining({ method: "POST", body: JSON.stringify({ koreanIdea: "은은한 빛" }) }));
});

test("재방문 인사에 답할 때는 답장과 귀띔 요청에 그 인사를 함께 보낸다", async () => {
  const revisit = { en: "Oh, hello again!", ko: "어, 또 왔네!" };
  const chance = { turnIndex: 1, revisit: true, coachLineKo: "이렇게 해 봐!", frames: [{ phrase: "I like ___", meaningKo: "___이 좋아" }],
    phrases: [{ phrase: "soft light", meaningKo: "은은한 빛" }] };
  fetchMock.mockResolvedValueOnce(respond(200, { session: mission, loopReward: null })).mockResolvedValueOnce(respond(200, chance));
  await replyNpcMission("oliver", "Hi!", { revisit });
  expect(JSON.parse(String((fetchMock.mock.calls.at(-1)![1] as RequestInit).body)).revisit).toEqual(revisit);
  expect(await requestNpcLaroopChance("oliver", "", revisit)).toEqual(chance);
  expect(JSON.parse(String((fetchMock.mock.calls.at(-1)![1] as RequestInit).body))).toEqual({ koreanIdea: "", revisit });
});

describe("이웃의 서운함·화해(마이너스 기분) 계약", () => {
  const headerOf = (call: number) => new Headers((fetchMock.mock.calls[call][1] as RequestInit).headers);
  const reconciliation = { only: true, openingEn: "Well?", openingKo: "그래서?", hints: [{ phraseEn: "I'm sorry about ___", meaningKo: "___해서 미안해" }] };

  test("오늘 대화와 답장 요청에 X-Npc-Mood-UX: 1 헤더를 보낸다", async () => {
    fetchMock.mockResolvedValueOnce(respond(200, mission)).mockResolvedValueOnce(respond(200, firstClear));
    await getTodayNpcMission("oliver");
    await replyNpcMission("oliver", "Hello!");
    expect(headerOf(0).get("X-Npc-Mood-UX")).toBe("1");
    expect(headerOf(1).get("X-Npc-Mood-UX")).toBe("1");
    expect(headerOf(1).get("Content-Type")).toBe("application/json");
  });

  test("시도 정보가 있으면 mode·requestId·sessionId를 본문에 담고, 없으면 단서와 메시지만 보낸다", async () => {
    fetchMock.mockResolvedValue(respond(200, firstClear));
    await replyNpcMission("oliver", "Sorry.", { mode: "repair", requestId: "7b1f1a3e-0000-4000-8000-000000000001", sessionId: 12 });
    expect(JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string))
      .toEqual({ reviewContext: { version: 1, prefilledExpressionIds: [], revealedExpressionIds: [], revealedHintIds: [] }, message: "Sorry.", mode: "repair", requestId: "7b1f1a3e-0000-4000-8000-000000000001", sessionId: 12 });
    await replyNpcMission("oliver", "Hi.", { requestId: "7b1f1a3e-0000-4000-8000-000000000002", sessionId: 12 });
    expect(JSON.parse((fetchMock.mock.calls[1][1] as RequestInit).body as string))
      .toEqual({ reviewContext: { version: 1, prefilledExpressionIds: [], revealedExpressionIds: [], revealedHintIds: [] }, message: "Hi.", requestId: "7b1f1a3e-0000-4000-8000-000000000002", sessionId: 12 });
    await replyNpcMission("oliver", "Plain.");
    expect(JSON.parse((fetchMock.mock.calls[2][1] as RequestInit).body as string)).toEqual({ reviewContext: { version: 1, prefilledExpressionIds: [], revealedExpressionIds: [], revealedHintIds: [] }, message: "Plain." });
  });

  test("서운함 tone·현재 인상·화해 정보를 읽고, 모르는 tone·깨진 reconciliation은 평소로 돌린다", async () => {
    const upset = { ...mission, relationshipTone: "distant", relationshipImpressionKo: " 인사를 받아도 먼저 자리를 떠요. ", reconciliation };
    fetchMock.mockResolvedValueOnce(respond(200, upset)).mockResolvedValueOnce(respond(200, { ...mission, relationshipTone: "icy", relationshipImpressionKo: "  ", reconciliation: { only: "yes" } }))
      .mockResolvedValueOnce(respond(200, [upset])).mockResolvedValueOnce(respond(200, { session: upset, loopReward: null }));
    expect(await getTodayNpcMission("oliver")).toEqual({ ...mission, relationshipTone: "distant", relationshipImpressionKo: "인사를 받아도 먼저 자리를 떠요.", reconciliation });
    const normal = await getTodayNpcMission("oliver");
    expect(normal).toEqual(mission);
    expect("relationshipTone" in normal).toBe(false);
    expect("reconciliation" in normal).toBe(false);
    expect((await getNpcMissionRecords())[0]).toMatchObject({ relationshipTone: "distant", reconciliation });
    expect((await replyNpcMission("oliver", "Sorry.")).session).toMatchObject({ relationshipTone: "distant", reconciliation });
  });

  test("선물 거절 422는 상태·코드·거절 대사(replyEn·replyKo)를 오류에 보존한다", async () => {
    fetchMock.mockResolvedValue(respond(422, { message: "그건 네가 갖고 있어.", code: "NPC_GIFT_DECLINED", replyEn: "Keep it for now.", replyKo: "그건 네가 갖고 있어." }));
    await expect(submitNpcGift("oliver", { kind: "wearable", itemId: "capOrange" })).rejects.toMatchObject({
      status: 422, code: "NPC_GIFT_DECLINED", message: "그건 네가 갖고 있어.", body: { replyEn: "Keep it for now.", replyKo: "그건 네가 갖고 있어." }
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

// 타깃 표현 뜻(targetExpressionMeanings, 백엔드 Wave 1의 선택 필드): 문자열 뜻만 남기고, 모양이 틀리면 키를 지운다(2026-12-11 M2-b-A)
test("오늘 미션의 타깃 표현 뜻을 문자열 값만 남겨 읽고, 없거나 깨진 응답은 필드 없이 읽는다", async () => {
  const withMeanings = { ...mission, targetExpressions: ["look forward to"],
    targetExpressionMeanings: { "look forward to": " 기대하다 ", "": "빈 키", broken: 3, empty: "  " } };
  fetchMock.mockResolvedValueOnce(respond(200, withMeanings))
    .mockResolvedValueOnce(respond(200, { ...mission, targetExpressionMeanings: ["not", "a", "map"] }))
    .mockResolvedValueOnce(respond(200, mission));
  expect((await getTodayNpcMission("oliver")).targetExpressionMeanings).toEqual({ "look forward to": "기대하다" });
  expect(await getTodayNpcMission("oliver")).not.toHaveProperty("targetExpressionMeanings");
  expect(await getTodayNpcMission("oliver")).not.toHaveProperty("targetExpressionMeanings");
});
