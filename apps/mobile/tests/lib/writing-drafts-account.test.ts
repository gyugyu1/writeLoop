// 이 기기의 작문 초안(src/lib/writing-drafts.ts)을 계정마다 따로 둔다(2026-11-30).
// 같은 기기에서 A 로그아웃 → B 로그인을 곧바로 할 때, A 세대에 시작한 초안 삭제가 늦게 끝나도 B의 같은 질문 초안을 지우지
// 않아야 한다. 계정 구분이 없던 예전 키의 초안은 지금 주인 판정(storage-owner의 owned·claim·other)대로 잃지 않고 이어받는다.
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { advanceAuthGeneration } from "@/lib/auth-expiry";
import { setActiveStorageOwnerScope } from "@/lib/storage-owner";
import type { WritingDraft } from "@/lib/types";
import { deleteLocalWritingDraft, getLocalWritingDraft, saveLocalWritingDraft } from "@/lib/writing-drafts";

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn()
}));

const secureStore = new Map<string, string>();
const store = new Map<string, string>();
let failedWriteKey: string | null;

function encodeKeyPart(value: string) {
  return Array.from(value, (char) => (char.codePointAt(0) ?? 0).toString(16).padStart(6, "0")).join("_");
}

/** 계정 구분이 없던 예전 키(2026-11-30 전) */
function legacyKey(promptId: string, draftType: "ANSWER" | "REWRITE") {
  return `writeloop_mobile_draft.${encodeKeyPart(promptId)}.${draftType}`;
}

function draft(answer: string, overrides: Partial<WritingDraft> = {}): WritingDraft {
  return {
    promptId: "prompt-1",
    draftType: "ANSWER",
    selectedDifficulty: "B",
    sessionId: "",
    answer,
    rewrite: "",
    lastSubmittedAnswer: "",
    feedback: null,
    step: "answer",
    updatedAt: "2026-11-30T00:00:00.000Z",
    ...overrides
  };
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function settle() {
  for (let index = 0; index < 20; index += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

/** 계정을 바꾼다: 로그아웃·로그인은 세대를 올리고(api), 세션이 기기 저장소의 주인을 바꾼다(session.tsx) */
function switchAccount(userId: number | null) {
  advanceAuthGeneration();
  setActiveStorageOwnerScope(userId);
}

beforeEach(() => {
  store.clear();
  secureStore.clear();
  jest.mocked(SecureStore.getItemAsync).mockReset().mockImplementation(async (key) => secureStore.get(key) ?? null);
  jest.mocked(SecureStore.setItemAsync).mockReset().mockImplementation(async (key, value) => {
    secureStore.set(key, value);
  });
  jest.mocked(SecureStore.deleteItemAsync).mockReset().mockImplementation(async (key) => {
    secureStore.delete(key);
  });
  failedWriteKey = null;
  jest.mocked(AsyncStorage.getItem).mockImplementation(async (key: string) => store.get(key) ?? null);
  jest.mocked(AsyncStorage.setItem).mockImplementation(async (key: string, value: string) => {
    if (key === failedWriteKey) {
      throw new Error("저장소 쓰기 실패");
    }
    store.set(key, value);
  });
  jest.mocked(AsyncStorage.removeItem).mockImplementation(async (key: string) => {
    store.delete(key);
  });
  switchAccount(1);
});

describe("AsyncStorage 초안과 SecureStore 이전", () => {
  const ownKey = `writeloop_mobile_draft.${encodeKeyPart("user:1")}.${encodeKeyPart("prompt-1")}.ANSWER`;
  const original = draft("기존 초안");
  const raw = JSON.stringify({ ownerScope: "user:1", draft: original });

  it("4,000자 답을 AsyncStorage에만 저장하고 계정을 바꿔도 원래 계정에서만 복원한다", async () => {
    const longDraft = draft("글".repeat(4000));
    await saveLocalWritingDraft(longDraft);
    expect(JSON.parse(store.get(ownKey)!)).toEqual({ ownerScope: "user:1", draft: longDraft });
    expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
    switchAccount(2);
    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toBeNull();
    switchAccount(1);
    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toEqual(longDraft);
  });

  it("읽기 전용 확인은 원본을 그대로 두고 첫 복원에서만 이전한다", async () => {
    secureStore.set(ownKey, raw);
    expect(await getLocalWritingDraft("prompt-1", "ANSWER", "readOnly")).toEqual(original);
    expect(secureStore.get(ownKey)).toBe(raw);
    expect(store.size).toBe(0);
    jest.mocked(SecureStore.getItemAsync).mockClear();
    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toEqual(original);
    expect(store.get(ownKey)).toBe(raw);
    expect(secureStore.has(ownKey)).toBe(false);
    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toEqual(original);
    expect(SecureStore.getItemAsync).toHaveBeenCalledTimes(1);
  });

  it("이전 쓰기가 실패해도 원본을 읽고 다음에 다시 옮긴다", async () => {
    secureStore.set(ownKey, raw);
    failedWriteKey = ownKey;
    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toEqual(original);
    expect(secureStore.get(ownKey)).toBe(raw);
    failedWriteKey = null;
    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toEqual(original);
    expect(store.get(ownKey)).toBe(raw);
    expect(secureStore.has(ownKey)).toBe(false);
  });

  it("읽기 전에 새로 저장하거나 삭제해도 구 키를 정리한다", async () => {
    secureStore.set(ownKey, raw);
    secureStore.set(legacyKey("prompt-1", "ANSWER"), raw);
    await saveLocalWritingDraft(draft("새 답"));
    expect(secureStore.size).toBe(0);
    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toEqual(draft("새 답"));
    secureStore.set(ownKey, raw);
    await deleteLocalWritingDraft("prompt-1", "ANSWER");
    expect(secureStore.size).toBe(0);
    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toBeNull();
  });

  it("SecureStore 장애 중 저장·삭제해도 이전 값이 다시 나타나지 않는다", async () => {
    secureStore.set(ownKey, raw);
    jest.mocked(SecureStore.getItemAsync).mockRejectedValue(new Error("읽기 실패"));
    jest.mocked(SecureStore.deleteItemAsync).mockRejectedValue(new Error("삭제 실패"));
    await saveLocalWritingDraft(draft("새 답"));
    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toEqual(draft("새 답"));
    await deleteLocalWritingDraft("prompt-1", "ANSWER");
    jest.mocked(SecureStore.getItemAsync).mockImplementation(async (key) => secureStore.get(key) ?? null);
    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toBeNull();
  });

  it("주인 없는 구 초안을 이전한 뒤 SecureStore 삭제가 실패해도 다른 계정이 이어받지 않는다", async () => {
    const key = legacyKey("prompt-1", "ANSWER");
    secureStore.set(key, JSON.stringify(original));
    jest.mocked(SecureStore.deleteItemAsync).mockRejectedValue(new Error("삭제 실패"));
    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toEqual(original);
    expect(store.get(ownKey)).toBe(raw);
    expect(secureStore.has(key)).toBe(true);
    switchAccount(2);
    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toBeNull();
  });
});

describe("계정 전환 중 늦게 끝난 삭제", () => {
  it("A 세대에 시작한 초안 삭제가 B의 같은 질문 초안 저장보다 늦게 끝나도 B의 초안을 지우지 않는다", async () => {
    await saveLocalWritingDraft(draft("A's answer"));
    const releaseDelete = deferred();
    jest.mocked(AsyncStorage.removeItem).mockImplementationOnce(async (key: string) => {
      await releaseDelete.promise;
      store.delete(key);
    });

    const deleting = deleteLocalWritingDraft("prompt-1", "ANSWER");
    await settle();
    switchAccount(2);
    // 초안 저장소는 차례로 하므로 B의 저장은 A의 삭제가 끝난 뒤에 끝난다. 저장을 시작한 뒤 A의 삭제를 끝낸다
    const savingB = saveLocalWritingDraft(draft("B's answer"));
    await settle();
    releaseDelete.resolve();
    await Promise.all([deleting, savingB]);
    await settle();

    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toEqual(draft("B's answer"));
  });

  it("A와 B의 같은 질문 초안을 따로 두어, 서로의 초안이 보이지 않고 덮어쓰지 않는다", async () => {
    await saveLocalWritingDraft(draft("A's answer"));
    switchAccount(2);
    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toBeNull();
    await saveLocalWritingDraft(draft("B's answer"));
    switchAccount(1);

    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toEqual(draft("A's answer"));
  });
});

describe("계정 구분이 없던 예전 키의 초안", () => {
  it("지금 계정 것이면 읽어 주고 계정별 키로 옮긴다", async () => {
    store.set(legacyKey("prompt-1", "ANSWER"), JSON.stringify({ ownerScope: "user:1", draft: draft("old A") }));

    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toEqual(draft("old A"));
    expect(store.has(legacyKey("prompt-1", "ANSWER"))).toBe(false);
    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toEqual(draft("old A"));
  });

  it("주인을 적지 않은 예전 형식(게스트 항목)이면 로그인한 계정이 이어받는다", async () => {
    store.set(legacyKey("prompt-1", "REWRITE"), JSON.stringify(draft("guest rewrite", { draftType: "REWRITE" })));

    expect(await getLocalWritingDraft("prompt-1", "REWRITE")).toEqual(draft("guest rewrite", { draftType: "REWRITE" }));
    switchAccount(2);
    expect(await getLocalWritingDraft("prompt-1", "REWRITE")).toBeNull();
  });

  it("다른 계정 것이면 보여 주지 않고 지우지도 않는다. 그 계정이 로그인하면 이어받는다", async () => {
    store.set(legacyKey("prompt-1", "ANSWER"), JSON.stringify({ ownerScope: "user:2", draft: draft("old B") }));

    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toBeNull();
    await deleteLocalWritingDraft("prompt-1", "ANSWER");
    expect(store.has(legacyKey("prompt-1", "ANSWER"))).toBe(true);

    switchAccount(2);
    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toEqual(draft("old B"));
  });

  it("읽기 전에 지워도(완료·제출) 지금 계정 것이면 예전 키의 초안까지 지워, 다시 나타나지 않는다", async () => {
    store.set(legacyKey("prompt-1", "ANSWER"), JSON.stringify({ ownerScope: "user:1", draft: draft("old A") }));

    await deleteLocalWritingDraft("prompt-1", "ANSWER");

    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toBeNull();
    expect(store.has(legacyKey("prompt-1", "ANSWER"))).toBe(false);
  });
});

describe("게스트로 저장한 초안", () => {
  it("로그인한 계정이 이어받고, 그 계정이 지우면 다시 나타나지 않는다", async () => {
    switchAccount(null);
    await saveLocalWritingDraft(draft("guest answer"));
    switchAccount(1);

    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toEqual(draft("guest answer"));
    await deleteLocalWritingDraft("prompt-1", "ANSWER");
    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toBeNull();
    switchAccount(null);
    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toBeNull();
  });
});

// 2026-11-30 검토 지적: 게스트·예전 키의 초안을 A의 키로 옮기는 사이 B로 바뀌면 원본 삭제를 건너뛰어, 뒤에 B도 같은 원본을
// 자기 키로 옮길 수 있었다. 같은 원본의 이어받기는 차례로 하고, A로 이어받기가 끝난 원본은 B가 다시 이어받지 못한다.
describe("같은 원본의 이어받기와 계정 전환", () => {
  const guestKey = () => `writeloop_mobile_draft.${encodeKeyPart("guest")}.${encodeKeyPart("prompt-1")}.ANSWER`;

  it.each([
    ["게스트 키", () => store.set(guestKey(), JSON.stringify({ ownerScope: "guest", draft: draft("guest answer") }))],
    ["주인 없는 예전 키", () => store.set(legacyKey("prompt-1", "ANSWER"), JSON.stringify(draft("guest answer")))]
  ])("%s의 초안을 A가 이어받는 사이 B가 로그인해도, B가 같은 원본을 다시 이어받지 못한다", async (_name, seed) => {
    seed();
    const releaseWrite = deferred();
    let writeStarted = false;
    jest.mocked(AsyncStorage.setItem).mockImplementationOnce(async (key: string, value: string) => {
      writeStarted = true;
      await releaseWrite.promise;
      store.set(key, value);
    });

    const readingA = getLocalWritingDraft("prompt-1", "ANSWER");
    await settle();
    expect(writeStarted).toBe(true);
    switchAccount(2);
    const readingB = getLocalWritingDraft("prompt-1", "ANSWER");
    await settle();
    releaseWrite.resolve();

    expect(await readingA).toEqual(draft("guest answer"));
    expect(await readingB).toBeNull();
    expect(store.has(guestKey())).toBe(false);
    expect(store.has(legacyKey("prompt-1", "ANSWER"))).toBe(false);
    switchAccount(1);
    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toEqual(draft("guest answer"));
  });
});

// 2026-11-30 검토 지적: 예전에는 지금 계정 것인 예전 초안을 읽는 데 쓰기가 필요 없었다. 새 키로 옮기기(저장·원본 삭제)가
// 실패해도 주인을 확인한 초안은 돌려주고, 원본은 남겨 다음에 다시 옮긴다.
describe("예전 키 초안 옮기기 실패", () => {
  const scopedKey = (scope: string) => `writeloop_mobile_draft.${encodeKeyPart(scope)}.${encodeKeyPart("prompt-1")}.ANSWER`;
  const sharedDraft = draft("guest answer");
  const sources = [
    { name: "게스트 키", key: scopedKey("guest"), raw: JSON.stringify({ ownerScope: "guest", draft: sharedDraft }) },
    { name: "예전 키", key: legacyKey("prompt-1", "ANSWER"), raw: JSON.stringify(sharedDraft) }
  ];

  it.each(sources)("$name 원본에 주인 적기가 실패하면 본문을 넘기지 않고 원본만 남긴다", async ({ key, raw }) => {
    store.set(key, raw);
    failedWriteKey = key;

    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toBeNull();
    expect([...store.entries()]).toEqual([[key, raw]]);
  });

  it.each(sources)("$name 원본에 주인을 적고 A 키 복사만 실패하면 A만 이어받는다", async ({ key, raw }) => {
    store.set(key, raw);
    failedWriteKey = scopedKey("user:1");

    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toEqual(sharedDraft);
    expect(JSON.parse(store.get(key)!)).toEqual({ ownerScope: "user:1", draft: sharedDraft });
    expect(store.has(scopedKey("user:1"))).toBe(false);
    switchAccount(2);
    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toBeNull();
    switchAccount(1);
    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toEqual(sharedDraft);
  });

  it("새 키 저장이 실패해도 초안을 돌려주고 예전 키의 원본을 남긴다", async () => {
    store.set(legacyKey("prompt-1", "ANSWER"), JSON.stringify({ ownerScope: "user:1", draft: draft("old A") }));
    failedWriteKey = scopedKey("user:1");

    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toEqual(draft("old A"));
    expect(store.has(legacyKey("prompt-1", "ANSWER"))).toBe(true);
    // 다음 읽기에서 다시 옮긴다
    failedWriteKey = null;
    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toEqual(draft("old A"));
    expect(store.has(legacyKey("prompt-1", "ANSWER"))).toBe(false);
  });

  it("원본 삭제가 실패해도 초안을 돌려준다", async () => {
    store.set(legacyKey("prompt-1", "ANSWER"), JSON.stringify({ ownerScope: "user:1", draft: draft("old A") }));
    jest.mocked(AsyncStorage.removeItem).mockRejectedValueOnce(new Error("저장소 삭제 실패"));

    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toEqual(draft("old A"));
    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toEqual(draft("old A"));
    switchAccount(2);
    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toBeNull();
  });

  // 2026-11-30 다시 검토 지적: 게스트·주인 없는 예전 초안을 A 키에 옮긴 뒤 원본 삭제가 실패하면, B가 남은 원본을 자기 키로
  // 또 옮겼다(앱을 다시 켠 뒤에도). 원본에 이어받은 주인을 남겨 다른 계정이 다시 이어받지 못하게 한다.
  it.each([
    [
      "게스트 키",
      () => `writeloop_mobile_draft.${encodeKeyPart("guest")}.${encodeKeyPart("prompt-1")}.ANSWER`,
      () => JSON.stringify({ ownerScope: "guest", draft: draft("guest answer") })
    ],
    ["주인 없는 예전 키", () => legacyKey("prompt-1", "ANSWER"), () => JSON.stringify(draft("guest answer"))]
  ])("%s 원본 삭제가 실패해도 A가 이어받은 초안을 B가 다시 이어받지 못한다", async (_name, sourceKey, sourceValue) => {
    store.set(sourceKey(), sourceValue());
    jest.mocked(AsyncStorage.removeItem).mockRejectedValueOnce(new Error("저장소 삭제 실패"));

    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toEqual(draft("guest answer"));
    switchAccount(2);
    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toBeNull();
    switchAccount(null);
    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toBeNull();
    switchAccount(1);
    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toEqual(draft("guest answer"));
  });
});

// 2026-11-30 다시 검토 지적(이어 쓰기와 같은 모양): JSON은 맞지만 draft가 없는 값은 손상 값으로 보고 지운다
describe("모양이 틀린 초안 값", () => {
  it.each([
    ["draft가 null", JSON.stringify({ ownerScope: "user:1", draft: null })],
    ["null", "null"]
  ])("%s이면 조회 결과는 null이고 키를 지운다", async (_name, rawValue) => {
    const ownKey = `writeloop_mobile_draft.${encodeKeyPart("user:1")}.${encodeKeyPart("prompt-1")}.ANSWER`;
    store.set(ownKey, rawValue);

    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toBeNull();
    expect(store.has(ownKey)).toBe(false);
  });
});

// 2026-11-30 다시 검토 지적(이어 쓰기와 같은 모양 확인): 초안 저장소의 줄도 부른 순서대로 한다
describe("부른 순서대로 초안 저장·삭제", () => {
  it("저장 직후 삭제를 기다리지 않고 부르면 초안이 없다", async () => {
    await Promise.all([saveLocalWritingDraft(draft("A's answer")), deleteLocalWritingDraft("prompt-1", "ANSWER")]);

    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toBeNull();
  });

  it("삭제 직후 저장을 기다리지 않고 부르면 저장한 초안이 남는다", async () => {
    await saveLocalWritingDraft(draft("old"));

    await Promise.all([deleteLocalWritingDraft("prompt-1", "ANSWER"), saveLocalWritingDraft(draft("A's answer"))]);

    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toEqual(draft("A's answer"));
  });
});
