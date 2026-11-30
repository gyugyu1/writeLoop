// 이 기기의 작문 초안(src/lib/writing-drafts.ts)을 계정마다 따로 둔다(2026-11-30).
// 같은 기기에서 A 로그아웃 → B 로그인을 곧바로 할 때, A 세대에 시작한 초안 삭제가 늦게 끝나도 B의 같은 질문 초안을 지우지
// 않아야 한다. 계정 구분이 없던 예전 키의 초안은 지금 주인 판정(storage-owner의 owned·claim·other)대로 잃지 않고 이어받는다.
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

const store = new Map<string, string>();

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
  jest.mocked(SecureStore.getItemAsync).mockImplementation(async (key: string) => store.get(key) ?? null);
  jest.mocked(SecureStore.setItemAsync).mockImplementation(async (key: string, value: string) => {
    store.set(key, value);
  });
  jest.mocked(SecureStore.deleteItemAsync).mockImplementation(async (key: string) => {
    store.delete(key);
  });
  switchAccount(1);
});

describe("계정 전환 중 늦게 끝난 삭제", () => {
  it("A 세대에 시작한 초안 삭제가 B의 같은 질문 초안 저장보다 늦게 끝나도 B의 초안을 지우지 않는다", async () => {
    await saveLocalWritingDraft(draft("A's answer"));
    const releaseDelete = deferred();
    jest.mocked(SecureStore.deleteItemAsync).mockImplementationOnce(async (key: string) => {
      await releaseDelete.promise;
      store.delete(key);
    });

    const deleting = deleteLocalWritingDraft("prompt-1", "ANSWER");
    await settle();
    switchAccount(2);
    await saveLocalWritingDraft(draft("B's answer"));
    releaseDelete.resolve();
    await deleting;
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
