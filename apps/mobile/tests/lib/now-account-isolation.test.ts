import AsyncStorage from "@react-native-async-storage/async-storage";
import { createNowInEnglishEntry, getCurrentUser, getNowInEnglishEntries, syncNowInEnglishEntries } from "@/lib/api";
import { advanceAuthGeneration } from "@/lib/auth-expiry";
import {
  getNowInEnglishAiReflection, getNowInEnglishSummary, saveNowInEnglishAiReflection,
  saveNowInEnglishEntry, type NowInEnglishEntry
} from "@/lib/now-in-english";
import { setActiveStorageOwnerScope } from "@/lib/storage-owner";

jest.mock("expo-notifications", () => ({}));
jest.mock("expo-secure-store", () => ({}));
jest.mock("@/lib/api", () => ({
  createNowInEnglishEntry: jest.fn(), getCurrentUser: jest.fn(),
  getNowInEnglishEntries: jest.fn(), syncNowInEnglishEntries: jest.fn()
}));

const dateKey = "2026-11-12";
const entry = { id: "same-id", text: "A's entry", createdAt: dateKey + "T01:00:00Z", dateKey };
const reflection = {
  dateKey, entryCount: 1, entrySignature: entry.text, headlineKo: "A의 회고", summaryKo: "",
  highlightsKo: [], patternKo: "", gentleCorrectionKo: "", nextActionKo: "", nextActionExampleEn: "",
  expressions: [], closingKo: "", createdAt: entry.createdAt
};
const legacyPrefix = "writeloop:now-in-english:";

function login(id: number) {
  advanceAuthGeneration();
  setActiveStorageOwnerScope(id);
  jest.mocked(getCurrentUser).mockResolvedValue({ id, email: "", displayName: "", admin: false });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  jest.mocked(createNowInEnglishEntry).mockResolvedValue(null);
  jest.mocked(getNowInEnglishEntries).mockResolvedValue([]);
  jest.mocked(syncNowInEnglishEntries).mockImplementation(async (entries) => entries as NowInEnglishEntry[]);
  login(1);
});

it("A의 저장이 늦게 끝나도 B의 오프라인 기록을 덮어쓰지 않는다", async () => {
  const started = deferred<void>();
  const response = deferred<NowInEnglishEntry | null>();
  jest.mocked(createNowInEnglishEntry).mockImplementationOnce(() => {
    started.resolve();
    return response.promise;
  });
  const savingA = saveNowInEnglishEntry(entry.text, { entryId: entry.id });
  await started.promise;
  login(2);
  const savedB = await saveNowInEnglishEntry("B's entry", { entryId: entry.id });
  response.resolve(null);
  await savingA;
  expect((await getNowInEnglishSummary()).entries).toEqual([savedB]);
  login(1);
  expect((await getNowInEnglishSummary()).entries.map((item) => item.text)).toEqual([entry.text]);
});

it("B에 같은 ID가 있어도 A의 대기 ID는 A로 돌아온 뒤에만 동기화한다", async () => {
  const savedA = await saveNowInEnglishEntry(entry.text, { entryId: entry.id });
  login(2);
  jest.mocked(getNowInEnglishEntries).mockResolvedValue([{ ...entry, text: "B's entry" }]);
  await getNowInEnglishSummary();
  await getNowInEnglishSummary();
  expect(syncNowInEnglishEntries).not.toHaveBeenCalled();
  login(1);
  jest.mocked(getNowInEnglishEntries).mockResolvedValue([]);
  await getNowInEnglishSummary();
  expect(syncNowInEnglishEntries).toHaveBeenCalledTimes(1);
  expect(syncNowInEnglishEntries).toHaveBeenCalledWith([savedA]);
});

it("같은 날짜의 회고도 계정별로 조회하고 교체한다", async () => {
  await saveNowInEnglishAiReflection(reflection);
  login(2);
  expect(await getNowInEnglishAiReflection(dateKey)).toBeNull();
  const reflectionB = { ...reflection, headlineKo: "B의 회고" };
  await saveNowInEnglishAiReflection(reflectionB);
  expect(await getNowInEnglishAiReflection(dateKey)).toEqual(reflectionB);
  login(1);
  expect(await getNowInEnglishAiReflection(dateKey)).toEqual(reflection);
});

it("A로 재로그인해도 이전 세대의 동기화 응답은 목록에 보이거나 대기를 지우지 않는다", async () => {
  const savedA = await saveNowInEnglishEntry(entry.text, { entryId: entry.id });
  const started = deferred<void>();
  const response = deferred<NowInEnglishEntry[]>();
  jest.mocked(syncNowInEnglishEntries).mockImplementationOnce(() => {
    started.resolve();
    return response.promise;
  });
  const oldSummary = getNowInEnglishSummary();
  await started.promise;
  login(2);
  const savedB = await saveNowInEnglishEntry("B's entry", { entryId: entry.id });
  login(1);
  response.resolve([{ ...savedA, text: "A의 옛 응답" }]);
  expect((await oldSummary).entries).toEqual([]);
  expect((await getNowInEnglishSummary()).entries).toEqual([savedA]);
  expect(syncNowInEnglishEntries).toHaveBeenNthCalledWith(2, [savedA]);
  login(2);
  expect((await getNowInEnglishSummary()).entries).toEqual([savedB]);
  expect(syncNowInEnglishEntries).toHaveBeenNthCalledWith(3, [savedB]);
});

it("옛 기록의 주인이 확인될 때까지 공개하거나 업로드하지 않는다", async () => {
  await AsyncStorage.setItem(legacyPrefix + "entries:v1", JSON.stringify([entry]));
  await AsyncStorage.setItem(legacyPrefix + "pending-sync-entry-ids:v1", JSON.stringify([entry.id, "unrelated"]));
  await AsyncStorage.setItem(legacyPrefix + "ai-reflections:v1", JSON.stringify([reflection]));
  expect((await getNowInEnglishSummary()).entries).toEqual([]);
  expect(syncNowInEnglishEntries).not.toHaveBeenCalled();
  await AsyncStorage.setItem(legacyPrefix + "entries-owner:v1", "2");
  expect((await getNowInEnglishSummary()).entries).toEqual([]);
  login(2);
  expect((await getNowInEnglishSummary()).entries).toEqual([entry]);
  expect(syncNowInEnglishEntries).toHaveBeenCalledWith([entry]);
  expect(await getNowInEnglishAiReflection(dateKey)).toBeNull();
  await getNowInEnglishSummary();
  expect(syncNowInEnglishEntries).toHaveBeenCalledTimes(1);
});
