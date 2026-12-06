// 이어 쓰기 상태(src/lib/incomplete-loop.ts)는 기기에 하나만 둔다. A 로그아웃 → B 로그인을 곧바로 할 때, A 세대에 이미
// 시작한 쓰기·삭제·읽기 오류 정리가 늦게 끝나도 B가 저장한 이어 쓰기를 덮거나 지우지 않아야 한다(2026-11-30 검토 지적).
import * as SecureStore from "expo-secure-store";
import { advanceAuthGeneration } from "@/lib/auth-expiry";
import {
  clearIncompleteLoop,
  clearIncompleteLoopForPrompt,
  getIncompleteLoop,
  saveIncompleteLoop,
  type IncompleteLoopState
} from "@/lib/incomplete-loop";
import { setActiveStorageOwnerScope } from "@/lib/storage-owner";

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn()
}));

const KEY = "writeloop_incomplete_loop";
const store = new Map<string, string>();

function loop(promptId: string, updatedAt: string): IncompleteLoopState {
  return {
    promptId,
    difficulty: "B",
    step: "answer",
    draftType: "ANSWER",
    updatedAt,
    promptSnapshot: { topic: "Hobby", questionEn: "Q?", questionKo: "질문?" }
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

const bLoop = loop("prompt-b", "2026-11-30T02:00:00.000Z");

it("A가 이미 시작한 이어 쓰기 저장이 B의 저장보다 늦게 끝나도 B가 저장한 이어 쓰기가 그대로 읽힌다", async () => {
  const releaseWrite = deferred();
  jest.mocked(SecureStore.setItemAsync).mockImplementationOnce(async (key: string, value: string) => {
    await releaseWrite.promise;
    store.set(key, value);
  });

  const savingA = saveIncompleteLoop(loop("prompt-a", "2026-11-30T01:00:00.000Z"));
  await settle();
  expect(SecureStore.setItemAsync).toHaveBeenCalledTimes(1);
  switchAccount(2);
  const savingB = saveIncompleteLoop(bLoop);
  await settle();
  releaseWrite.resolve();
  await Promise.all([savingA, savingB]);
  await settle();

  expect(await getIncompleteLoop()).toEqual(bLoop);
});

it("A가 이미 시작한 이어 쓰기 삭제가 B의 저장보다 늦게 끝나도 B가 저장한 이어 쓰기가 그대로 읽힌다", async () => {
  await saveIncompleteLoop(loop("prompt-a", "2026-11-30T01:00:00.000Z"));
  const releaseDelete = deferred();
  jest.mocked(SecureStore.deleteItemAsync).mockImplementationOnce(async (key: string) => {
    await releaseDelete.promise;
    store.delete(key);
  });

  const clearingA = clearIncompleteLoopForPrompt("prompt-a");
  await settle();
  expect(SecureStore.deleteItemAsync).toHaveBeenCalledTimes(1);
  switchAccount(2);
  const savingB = saveIncompleteLoop(bLoop);
  await settle();
  releaseDelete.resolve();
  await Promise.all([clearingA, savingB]);
  await settle();

  expect(await getIncompleteLoop()).toEqual(bLoop);
});

it("A 세대에 읽은 값이 깨져 있어 정리하려는 사이 B가 저장하면, 늦은 정리가 B의 이어 쓰기를 지우지 않는다", async () => {
  store.set(KEY, "{broken");
  const releaseRead = deferred();
  jest.mocked(SecureStore.getItemAsync).mockImplementation(async (key: string) => {
    const value = store.get(key) ?? null;
    if (key === KEY && value === "{broken") {
      await releaseRead.promise;
    }
    return value;
  });

  const readingA = getIncompleteLoop();
  await settle();
  switchAccount(2);
  await saveIncompleteLoop(bLoop);
  releaseRead.resolve();
  expect(await readingA).toBeNull();
  await settle();

  expect(await getIncompleteLoop()).toEqual(bLoop);
});

it("로그아웃 정리(clearIncompleteLoop)는 앞서 시작한 저장이 끝난 뒤에 지워, 늦은 저장이 지운 것을 되살리지 않는다", async () => {
  const releaseWrite = deferred();
  jest.mocked(SecureStore.setItemAsync).mockImplementationOnce(async (key: string, value: string) => {
    await releaseWrite.promise;
    store.set(key, value);
  });

  const savingA = saveIncompleteLoop(loop("prompt-a", "2026-11-30T01:00:00.000Z"));
  await settle();
  const clearing = clearIncompleteLoop();
  await settle();
  releaseWrite.resolve();
  await Promise.all([savingA, clearing]);

  expect(store.has(KEY)).toBe(false);
});

// 2026-11-30 다시 검토 지적: JSON은 맞지만 모양이 틀린 값(state가 null 등)은 정규화에서 예외가 나 값이 남고, 홈의 이어 쓰기
// 조회가 계속 실패했다. 손상 값으로 보고 지우고 null을 돌려준다.
describe("모양이 틀린 이어 쓰기 값", () => {
  it.each([
    ["state가 null", JSON.stringify({ ownerScope: "user:1", state: null })],
    ["state가 문자열", JSON.stringify({ ownerScope: "user:1", state: "broken" })],
    ["예전 형식인데 질문이 없음", JSON.stringify({ step: "answer" })],
    ["null", "null"]
  ])("%s이면 조회 결과는 null이고 키를 지운다", async (_name, rawValue) => {
    store.set(KEY, rawValue);

    expect(await getIncompleteLoop()).toBeNull();
    await settle();
    expect(store.has(KEY)).toBe(false);
  });
});

// 2026-11-30 다시 검토 지적: 저장은 주인을 기다린 뒤 줄에 들어가고 삭제는 바로 들어가, 같은 세대에서 저장 직후 삭제를 부르면
// 실제 순서가 삭제 → 저장이 되어 지운 값이 되살아났다. 줄의 순서는 부른 순서다.
describe("부른 순서대로 저장·삭제", () => {
  const aLoop = loop("prompt-a", "2026-11-30T01:00:00.000Z");

  it("저장 직후 삭제를 기다리지 않고 부르면 키가 빈다", async () => {
    await Promise.all([saveIncompleteLoop(aLoop), clearIncompleteLoop()]);

    expect(store.has(KEY)).toBe(false);
  });

  it("저장 직후 같은 질문의 삭제를 기다리지 않고 부르면 키가 빈다", async () => {
    await Promise.all([saveIncompleteLoop(aLoop), clearIncompleteLoopForPrompt("prompt-a")]);

    expect(store.has(KEY)).toBe(false);
  });

  it("같은 질문의 삭제 직후 저장을 기다리지 않고 부르면 저장한 값이 남는다", async () => {
    await saveIncompleteLoop(loop("prompt-a", "2026-11-30T00:00:00.000Z"));

    await Promise.all([clearIncompleteLoopForPrompt("prompt-a"), saveIncompleteLoop(aLoop)]);

    expect(await getIncompleteLoop()).toEqual(aLoop);
  });
});
