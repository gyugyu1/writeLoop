import AsyncStorage from "@react-native-async-storage/async-storage";
import { apiFetch } from "@/lib/api/http";
import { advanceAuthGeneration } from "@/lib/auth-expiry";
import {
  getNowInEnglishDateKey, getNowInEnglishSummary, saveNowInEnglishCoachFeedback, saveNowInEnglishEntry,
  type NowInEnglishEntry
} from "@/lib/now-in-english";
import { getSessionStorageOwner, setActiveStorageOwnerScope } from "@/lib/storage-owner";

jest.mock("@/lib/api/http", () => ({ ...jest.requireActual("@/lib/api/http"), apiFetch: jest.fn() }));
jest.mock("@/lib/notification-scheduler", () => ({
  recordNowEntry: jest.fn(async () => {}),
  clearReflectionDate: jest.fn(async () => {})
}));

const entriesKey = "writeloop:now-in-english:entries:v1";
const ownerKey = "writeloop:now-in-english:entries-owner:v1";
const pendingKey = "writeloop:now-in-english:pending-sync-entry-ids:v1";
const cached = { id: "cached", text: "Online.", dateKey: getNowInEnglishDateKey(), createdAt: new Date().toISOString() };
const offline = { entryId: "new" };
const fetchMock = jest.mocked(apiFetch);
let account: number;
let connected: boolean;
let list: () => Response | Promise<Response>;
let sync: (entries: NowInEnglishEntry[]) => Promise<Response>;
let uploads: NowInEnglishEntry[][];

function response(body: unknown, status = 200) {
  return { ok: status === 200, status, json: async () => body } as Response;
}

function login(id: number, confirmed = true) {
  advanceAuthGeneration();
  account = id;
  setActiveStorageOwnerScope(id, confirmed);
}

async function pending(id: number) {
  return JSON.parse((await AsyncStorage.getItem(`${pendingKey}:user:${id}`)) ?? "[]");
}

beforeEach(async () => {
  await AsyncStorage.clear();
  login(1);
  connected = true;
  uploads = [];
  list = () => response([]);
  sync = async entries => response(entries);
  fetchMock.mockReset().mockImplementation(async (path, init) => {
    if (!connected) throw new TypeError("offline");
    if (path === "/api/auth/me") return response({ id: account });
    if (path.endsWith("/sync")) {
      const { entries } = JSON.parse(String(init?.body));
      uploads.push(entries);
      return sync(entries);
    }
    if (init?.method === "POST") return response(JSON.parse(String(init.body)));
    return list();
  });
});

it("온라인 캐시를 오프라인에서도 읽고 새 문장만 대기열에 넣는다", async () => {
  list = () => response([cached]);
  expect((await getNowInEnglishSummary()).todayCount).toBe(1);
  connected = false;
  expect((await getNowInEnglishSummary()).entries).toMatchObject([cached]);
  await saveNowInEnglishEntry("Offline.", offline);
  expect((await getNowInEnglishSummary()).entries.map(e => e.id).sort()).toEqual(["cached", "new"]);
  expect(await pending(1)).toEqual(["new"]);
  expect(fetchMock.mock.calls.map(([path]) => path)).not.toContain("/api/auth/me");
});

it("B는 A의 오프라인 글을 보거나 전송하지 않고 A 재로그인 때만 복구·전송한다", async () => {
  connected = false;
  await saveNowInEnglishEntry("A only.", offline);
  login(2);
  connected = true;
  expect((await getNowInEnglishSummary()).entries).toEqual([]);
  expect(uploads).toEqual([]);
  login(1);
  expect((await getNowInEnglishSummary()).entries).toMatchObject([{ text: "A only." }]);
  expect(uploads).toMatchObject([[{ id: "new" }]]);
  expect(await pending(1)).toEqual([]);
});

it("기존 120건과 오프라인에서 동시에 저장한 글을 모두 보존한다", async () => {
  list = () => response(Array.from({ length: 120 }, (_, i) => ({ ...cached, id: String(i) })));
  await getNowInEnglishSummary();
  connected = false;
  await Promise.all([
    saveNowInEnglishEntry("First.", { entryId: "first" }),
    saveNowInEnglishEntry("Second.", { entryId: "second" })
  ]);
  expect((await getNowInEnglishSummary()).entries).toHaveLength(122);
  expect((await pending(1)).sort()).toEqual(["first", "second"]);
});

it.each([null, "1"])("공용 키 소유자 %s의 글을 B에게 넘기지 않고 원 소유자가 확인될 때만 한 번 이전한다", async owner => {
  await AsyncStorage.setItem(entriesKey, JSON.stringify([cached]));
  await AsyncStorage.setItem(pendingKey, JSON.stringify([cached.id]));
  if (owner) await AsyncStorage.setItem(ownerKey, owner);
  login(2);
  expect((await getNowInEnglishSummary()).entries).toEqual([]);
  expect(uploads).toEqual([]);
  expect(await AsyncStorage.getItem(entriesKey)).toBe(JSON.stringify([cached]));
  login(1);
  await getNowInEnglishSummary();
  await getNowInEnglishSummary();
  expect(uploads).toHaveLength(owner ? 1 : 0);
  if (owner) {
    expect(uploads[0]).toMatchObject([cached]);
    expect(await AsyncStorage.getItem(ownerKey)).toBeNull();
  }
});

it("캐시로 복원한 세션은 인증 전까지 로컬에만 쓰고 게스트는 접근하지 못한다", async () => {
  login(1, false);
  await saveNowInEnglishEntry("Local.", offline);
  expect((await getNowInEnglishSummary()).entries).toMatchObject([{ id: "new" }]);
  expect(fetchMock).not.toHaveBeenCalled();
  setActiveStorageOwnerScope(null);
  expect((await getNowInEnglishSummary()).entries).toEqual([]);
  await expect(saveNowInEnglishEntry("Unknown.")).rejects.toThrow();
  login(1);
  await getNowInEnglishSummary();
  expect(uploads).toMatchObject([[{ id: "new" }]]);
});

it("조회 도중 같은 계정으로 재로그인해도 이전 세대의 전송과 표시를 차단한다", async () => {
  connected = false;
  await saveNowInEnglishEntry("Offline.", offline);
  connected = true;
  list = () => { login(1); return response([]); };
  expect((await getNowInEnglishSummary()).entries).toEqual([]);
  expect(uploads).toEqual([]);
  expect(await pending(1)).toEqual(["new"]);
});

it("전송 중 B로 바뀌면 A의 늦은 응답은 캐시나 대기열을 바꾸지 않는다", async () => {
  connected = false;
  await saveNowInEnglishEntry("Offline.", offline);
  connected = true;
  sync = async entries => {
    login(2);
    return response(entries);
  };
  expect((await getNowInEnglishSummary()).entries).toEqual([]);
  expect(await pending(1)).toEqual(["new"]);
  expect(await pending(2)).toEqual([]);
  expect((await getNowInEnglishSummary()).entries).toEqual([]);
});

it("저장 응답이 오기 전에 소유자가 바뀌면 어느 계정에도 쓰지 않는다", async () => {
  fetchMock.mockImplementationOnce(async () => {
    setActiveStorageOwnerScope(2);
    return response(cached);
  });
  await expect(saveNowInEnglishEntry("A only.", offline)).rejects.toThrow();
  expect(await AsyncStorage.getAllKeys()).toEqual([]);
});

it("동기화 중 추가한 글과 같은 ID로 다듬은 글을 보존한다", async () => {
  connected = false;
  await saveNowInEnglishEntry("Original.", offline);
  await saveNowInEnglishEntry("Sent.", { entryId: "sent" });
  connected = true;
  sync = async entries => {
    connected = false;
    await saveNowInEnglishEntry("Revised.", offline);
    await saveNowInEnglishEntry("Later.", { entryId: "later" });
    return response(entries);
  };
  const { entries } = await getNowInEnglishSummary();
  expect(entries.map(e => e.text).sort()).toEqual(["Later.", "Revised.", "Sent."]);
  expect((await pending(1)).sort()).toEqual(["later", "new"]);
});

it("목록 조회 중 서버에 다듬어 저장한 글을 이전 대기 문장으로 덮지 않는다", async () => {
  connected = false;
  await saveNowInEnglishEntry("Original.", offline);
  connected = true;
  list = async () => {
    await saveNowInEnglishEntry("Revised.", offline);
    return response([]);
  };
  expect((await getNowInEnglishSummary()).entries).toMatchObject([{ text: "Revised." }]);
  expect(uploads).toEqual([]);
  expect(await pending(1)).toEqual([]);
});

it.each([401, 200])("조회·동기화 실패(%i, 잘못된 응답)를 0건으로 처리하지 않는다", async status => {
  list = () => response([cached]);
  await getNowInEnglishSummary();
  connected = false;
  await saveNowInEnglishEntry("Offline.", offline);
  connected = true;
  list = () => response({}, status);
  expect((await getNowInEnglishSummary()).todayCount).toBe(2);
  expect(uploads).toEqual([]);
  list = () => response([]);
  sync = async () => response({}, status);
  expect((await getNowInEnglishSummary()).todayCount).toBe(2);
  expect(await pending(1)).toEqual(["new"]);
});

describe("코치 피드백 보존", () => {
  const coach = {
    originalText: "Online.", headlineKo: "좋아요", praiseKo: "잘 썼어요", suggestionEn: "I'm online.",
    suggestionTranslationKo: "접속했어요.", suggestionKo: "", nextQuestionKo: "", expression: "",
    expressionMeaningKo: "", expressionExampleEn: "", suggestionKind: "FIX" as const
  };
  const entries = async () => (await getNowInEnglishSummary()).entries;
  const owner = () => getSessionStorageOwner(account)!;

  it("서버가 준 피드백을 남기고, 빈 형식은 버린다", async () => {
    list = () => response([{ ...cached, coachFeedback: coach }, { ...cached, id: "empty", coachFeedback: {} }]);
    const loaded = await entries();
    expect(loaded.find(e => e.id === "cached")?.coachFeedback).toEqual(coach);
    expect(loaded.find(e => e.id === "empty")).not.toHaveProperty("coachFeedback");
    connected = false;
    expect((await entries()).find(e => e.id === "cached")?.coachFeedback).toEqual(coach);
  });

  it("받은 피드백은 피드백 없는 목록을 다시 받아도 남고, 문장이 바뀌면 버린다", async () => {
    list = () => response([cached]);
    await entries();
    await saveNowInEnglishCoachFeedback(owner(), cached, coach);
    expect((await entries())[0].coachFeedback).toEqual(coach);

    list = () => response([{ ...cached, text: "Offline now." }]);
    expect((await entries())[0]).not.toHaveProperty("coachFeedback");
  });

  it("그 사이 바뀐 문장에는 남기지 않고, 다듬어 저장하면 비우며, 올려 보내지 않는다", async () => {
    connected = false;
    await saveNowInEnglishEntry("Draft.", offline);
    await saveNowInEnglishCoachFeedback(owner(), { id: "new", text: "Old." }, coach);
    expect((await entries())[0]).not.toHaveProperty("coachFeedback");
    await saveNowInEnglishCoachFeedback(owner(), { id: "new", text: "Draft." }, coach);
    expect((await entries())[0].coachFeedback).toEqual(coach);

    connected = true;
    // 피드백 없는 동기화 응답이 와도 기기의 것은 남는다.
    const synced = await entries();
    expect(uploads[0][0]).not.toHaveProperty("coachFeedback");
    expect(synced.find(e => e.id === "new")?.coachFeedback).toEqual(coach);

    connected = false;
    await saveNowInEnglishEntry("Polished.", offline);
    expect((await entries()).find(e => e.id === "new")).not.toHaveProperty("coachFeedback");
  });

  it("다른 계정에는 보이지 않는다", async () => {
    list = () => response([cached]);
    await entries();
    await saveNowInEnglishCoachFeedback(owner(), cached, coach);
    login(2);
    list = () => response([]);
    expect(await entries()).toEqual([]);
  });
});
