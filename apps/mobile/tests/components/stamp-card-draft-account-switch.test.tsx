// 도장 카드 임시저장(src/components/stamp-card/use-stamp-card-draft.ts)이 계정 전환 사이에 끝날 때(2026-11-30).
// A 세대에 시작한 저장이 기기 초안 삭제·저장을 기다리는 사이 A 로그아웃 → B 로그인이 끝나면, 그 뒤 이어 쓰기 상태를 B의
// 것으로 남기지 않아야 한다. 진짜 초안·이어 쓰기 저장소를 쓰고 서버(api)와 기기 저장소만 대신한다.
import { act, render } from "@testing-library/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { useRef } from "react";
import { Text } from "react-native";
import { useStampCardDraftAutosave, useWritingDraftStore } from "@/components/stamp-card/use-stamp-card-draft";
import { deleteWritingDraft, saveWritingDraft } from "@/lib/api";
import { advanceAuthGeneration } from "@/lib/auth-expiry";
import { getIncompleteLoop, saveIncompleteLoop } from "@/lib/incomplete-loop";
import { setActiveStorageOwnerScope } from "@/lib/storage-owner";
import type { AuthUser, Prompt, WritingDraft } from "@/lib/types";
import { getLocalWritingDraft, saveLocalWritingDraft } from "@/lib/writing-drafts";

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn()
}));
jest.mock("@/lib/api", () => ({
  deleteWritingDraft: jest.fn(),
  getWritingDraft: jest.fn(),
  saveWritingDraft: jest.fn()
}));

const DRAFT_KEY_PREFIX = "writeloop_mobile_draft";
const secureStore = new Map<string, string>();
const store = new Map<string, string>();
const userA: AuthUser = { id: 1, email: "a@example.com", displayName: "A", admin: false };
const userB: AuthUser = { id: 2, email: "b@example.com", displayName: "B", admin: false };

const prompt: Prompt = {
  id: "prompt-1",
  topic: "Hobby",
  topicCategory: "ROUTINE",
  topicDetail: "Weekend",
  difficulty: "B",
  questionEn: "What do you like to do on weekends?",
  questionKo: "주말에 무엇을 하는 것을 좋아하나요?",
  tip: ""
};

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function settle() {
  for (let index = 0; index < 20; index += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

function switchAccount(userId: number | null) {
  advanceAuthGeneration();
  setActiveStorageOwnerScope(userId);
}

function Probe({ answer, currentUser = userA }: { answer: string; currentUser?: AuthUser | null }) {
  const hasEditedRewriteRef = useRef(false);
  const latestAnswerRef = useRef(answer);
  const latestSelectedPromptRef = useRef<Prompt | null>(prompt);
  const { clearPersistedDraft } = useWritingDraftStore(currentUser);
  useStampCardDraftAutosave({
    currentUser,
    requestedDifficulty: "B",
    feedback: null,
    activeDraftType: "ANSWER",
    rewriteSeedAnswer: "",
    canPersistDraft: true,
    isFocused: true,
    answer,
    selectedPrompt: prompt,
    hasEditedRewriteRef,
    latestAnswerRef,
    latestSelectedPromptRef,
    clearPersistedDraft,
    setDraftStatusMessage: () => undefined
  });
  return <Text>probe</Text>;
}

/** 쓰던 답을 두고 화면을 떠난다(떠날 때 저장). 저장은 기기 저장소를 붙잡아 둔 자리에서 멈춘다 */
async function leaveWithAnswer(answer: string) {
  const screen = await render(<Probe answer={answer} />);
  await act(async () => {
    screen.unmount();
  });
  await settle();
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
  jest.mocked(AsyncStorage.getItem).mockImplementation(async (key: string) => store.get(key) ?? null);
  jest.mocked(AsyncStorage.setItem).mockImplementation(async (key: string, value: string) => {
    store.set(key, value);
  });
  jest.mocked(AsyncStorage.removeItem).mockImplementation(async (key: string) => {
    store.delete(key);
  });
  jest.mocked(deleteWritingDraft).mockReset().mockResolvedValue(undefined as never);
  jest
    .mocked(saveWritingDraft)
    .mockReset()
    .mockImplementation(async (promptId, payload) => ({ promptId, ...payload, updatedAt: "2026-11-30T01:00:00.000Z" }) as WritingDraft);
  switchAccount(userA.id);
});

it("서버 저장 뒤 기기 초안 삭제를 기다리는 사이 B가 로그인하면, A의 세션을 B의 이어 쓰기로 남기지 않는다", async () => {
  const releaseDelete = deferred();
  jest.mocked(AsyncStorage.removeItem).mockImplementation(async (key: string) => {
    if (key.startsWith(DRAFT_KEY_PREFIX)) {
      await releaseDelete.promise;
    }
    store.delete(key);
  });

  await leaveWithAnswer("I like hiking.");
  expect(saveWritingDraft).toHaveBeenCalledTimes(1);
  switchAccount(2);
  releaseDelete.resolve();
  await settle();

  expect(await getIncompleteLoop()).toBeNull();
});

it("서버 저장이 실패해 기기에 저장하는 사이 B가 로그인하면, A의 세션을 B의 이어 쓰기로 남기지 않는다", async () => {
  jest.mocked(saveWritingDraft).mockRejectedValue(new Error("network"));
  const releaseWrite = deferred();
  jest.mocked(AsyncStorage.setItem).mockImplementation(async (key: string, value: string) => {
    if (key.startsWith(DRAFT_KEY_PREFIX)) {
      await releaseWrite.promise;
    }
    store.set(key, value);
  });

  await leaveWithAnswer("I like hiking.");
  switchAccount(2);
  releaseWrite.resolve();
  await settle();

  expect(await getIncompleteLoop()).toBeNull();
  // A의 초안은 A의 것으로 남아, A가 다시 로그인하면 이어 쓸 수 있다
  switchAccount(userA.id);
  expect((await getLocalWritingDraft("prompt-1", "ANSWER"))?.answer).toBe("I like hiking.");
});

it("빈 답을 정리하며 서버 초안 삭제를 기다리는 사이 B가 로그인하면, B의 이어 쓰기를 지우지 않는다", async () => {
  const releaseServerDelete = deferred();
  jest.mocked(deleteWritingDraft).mockImplementation(async () => {
    await releaseServerDelete.promise;
  });

  await leaveWithAnswer("   ");
  switchAccount(2);
  await saveIncompleteLoop({
    promptId: "prompt-1",
    difficulty: "B",
    step: "answer",
    draftType: "ANSWER",
    updatedAt: "2026-11-30T02:00:00.000Z",
    promptSnapshot: { topic: prompt.topic, questionEn: prompt.questionEn, questionKo: prompt.questionKo }
  });
  releaseServerDelete.resolve();
  await settle();

  expect((await getIncompleteLoop())?.updatedAt).toBe("2026-11-30T02:00:00.000Z");
});

it("계정이 바뀌지 않으면 서버 저장 뒤 이어 쓰기를 그 계정 것으로 남긴다", async () => {
  await leaveWithAnswer("I like hiking.");
  await settle();

  expect(await getIncompleteLoop()).toEqual(
    expect.objectContaining({ promptId: "prompt-1", step: "answer", updatedAt: "2026-11-30T01:00:00.000Z" })
  );
});

// 2026-11-30 검토 지적: 예약된 저장(쓰기를 멈추고 900ms 뒤, 화면을 떠날 때)은 A가 쓴 답을 들고 있다. 실제로 저장할 때의
// 세대를 시작 세대로 잡으면, B 로그인 뒤 실행될 때 검사를 통과해 A의 답을 B로 저장했다
describe("예약된 저장과 계정 전환", () => {
  async function waitForAutosave() {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    });
    await settle();
  }

  it("게스트 초안의 주인을 적지 못하면 빈 답의 예약 저장과 화면 이탈이 원본을 지우지 않는다", async () => {
    switchAccount(null);
    await saveLocalWritingDraft({
      promptId: prompt.id,
      draftType: "ANSWER",
      answer: "Guest answer",
      rewrite: "",
      step: "answer",
      selectedDifficulty: "B",
      feedback: null,
      lastSubmittedAnswer: "",
      sessionId: "",
      updatedAt: "2026-12-02T00:00:00Z"
    });
    const [[sourceKey, original]] = store;
    switchAccount(userA.id);
    jest.mocked(AsyncStorage.setItem).mockImplementation(async (key, value) => {
      if (key === sourceKey) {
        throw new Error("주인 적기 실패");
      }
      store.set(key, value);
    });
    jest.mocked(saveWritingDraft).mockRejectedValue(new Error("network"));
    const restored = await getLocalWritingDraft(prompt.id, "ANSWER");
    jest.mocked(AsyncStorage.setItem).mockClear();
    const timers = jest.spyOn(global, "setTimeout");
    try {
      const screen = await render(<Probe answer={restored?.answer ?? ""} />);
      await waitForAutosave();
      await screen.unmount();
      await settle();
      expect(timers).not.toHaveBeenCalledWith(expect.any(Function), 900);
    } finally {
      timers.mockRestore();
    }

    expect(saveWritingDraft).not.toHaveBeenCalled();
    expect(deleteWritingDraft).not.toHaveBeenCalled();
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
    expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
    expect([...store.entries()]).toEqual([[sourceKey, original]]);
  });

  it("A가 쓴 답의 900ms 저장이 B 로그인 뒤에 돌아도 B로 저장하지 않는다", async () => {
    const screen = await render(<Probe answer="A's answer" />);
    switchAccount(userB.id);
    await screen.rerender(<Probe answer="A's answer" currentUser={userB} />);
    await waitForAutosave();

    expect(saveWritingDraft).not.toHaveBeenCalled();
    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toBeNull();
    expect(await getIncompleteLoop()).toBeNull();
    await act(async () => {
      screen.unmount();
    });
    await settle();
    expect(saveWritingDraft).not.toHaveBeenCalled();
  });

  it("B 로그인 뒤 화면을 떠나도 A가 쓴 답을 B로 저장하지 않는다", async () => {
    const screen = await render(<Probe answer="A's answer" />);
    switchAccount(userB.id);
    await screen.rerender(<Probe answer="A's answer" currentUser={userB} />);
    await act(async () => {
      screen.unmount();
    });
    await settle();

    expect(saveWritingDraft).not.toHaveBeenCalled();
    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toBeNull();
    expect(await getIncompleteLoop()).toBeNull();
  });

  it("로그인이 끝난 뒤(같은 계정, 세대만 바뀜) 화면을 떠나면 쓰던 답을 그 계정의 기기 초안으로 남긴다", async () => {
    const screen = await render(<Probe answer="A's answer" />);
    // 만료: 세대만 올라가고 기기 저장소의 주인은 그 계정으로 둔다(session.tsx)
    advanceAuthGeneration();
    await screen.rerender(<Probe answer="A's answer" currentUser={null} />);
    await act(async () => {
      screen.unmount();
    });
    await settle();

    expect(saveWritingDraft).not.toHaveBeenCalled();
    expect((await getLocalWritingDraft("prompt-1", "ANSWER"))?.answer).toBe("A's answer");
  });

  it("B 로그인 뒤 B가 새로 쓴 답은 B로 저장한다", async () => {
    const screen = await render(<Probe answer="A's answer" />);
    switchAccount(userB.id);
    await screen.rerender(<Probe answer="B's answer" currentUser={userB} />);
    await waitForAutosave();

    expect(saveWritingDraft).toHaveBeenCalledTimes(1);
    expect(saveWritingDraft).toHaveBeenCalledWith("prompt-1", expect.objectContaining({ answer: "B's answer" }));
    await act(async () => {
      screen.unmount();
    });
    await settle();
  });
});

// 2026-11-30 다시 검토 지적: 세션 복원에서 캐시된 A를 적용한 뒤 서버 조회로 B를 적용하면 세대는 그대로이고 기기 저장소 주인만
// 바뀐다(session.tsx). 이때 A가 쓴 답의 예약 저장이 서버 저장·삭제를 먼저 부르고 나서 주인을 검사했다.
describe("세대는 그대로이고 주인만 바뀜", () => {
  async function waitForAutosave() {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    });
    await settle();
  }

  it("A가 쓴 답의 900ms 저장은 서버에 저장하지 않는다", async () => {
    const screen = await render(<Probe answer="A's answer" />);
    setActiveStorageOwnerScope(userB.id);
    await screen.rerender(<Probe answer="A's answer" currentUser={userB} />);
    await waitForAutosave();
    await act(async () => {
      screen.unmount();
    });
    await settle();

    expect(saveWritingDraft).not.toHaveBeenCalled();
    expect(deleteWritingDraft).not.toHaveBeenCalled();
    expect(await getLocalWritingDraft("prompt-1", "ANSWER")).toBeNull();
    expect(await getIncompleteLoop()).toBeNull();
  });

  it("A가 비운 답의 900ms 저장은 서버·기기 초안을 지우지 않는다", async () => {
    const screen = await render(<Probe answer="A's answer" />);
    await screen.rerender(<Probe answer="" />);
    setActiveStorageOwnerScope(userB.id);
    await screen.rerender(<Probe answer="" currentUser={userB} />);
    await waitForAutosave();
    await act(async () => {
      screen.unmount();
    });
    await settle();

    expect(saveWritingDraft).not.toHaveBeenCalled();
    expect(deleteWritingDraft).not.toHaveBeenCalled();
  });
});
