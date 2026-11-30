// 도장 카드 임시저장(src/components/stamp-card/use-stamp-card-draft.ts)이 계정 전환 사이에 끝날 때(2026-11-30).
// A 세대에 시작한 저장이 기기 초안 삭제·저장을 기다리는 사이 A 로그아웃 → B 로그인이 끝나면, 그 뒤 이어 쓰기 상태를 B의
// 것으로 남기지 않아야 한다. 진짜 초안·이어 쓰기 저장소를 쓰고 서버(api)와 기기 저장소만 대신한다.
import { act, render } from "@testing-library/react-native";
import * as SecureStore from "expo-secure-store";
import { useRef } from "react";
import { Text } from "react-native";
import { useStampCardDraftAutosave, useWritingDraftStore } from "@/components/stamp-card/use-stamp-card-draft";
import { deleteWritingDraft, saveWritingDraft } from "@/lib/api";
import { advanceAuthGeneration } from "@/lib/auth-expiry";
import { getIncompleteLoop, saveIncompleteLoop } from "@/lib/incomplete-loop";
import { setActiveStorageOwnerScope } from "@/lib/storage-owner";
import type { AuthUser, Prompt, WritingDraft } from "@/lib/types";
import { getLocalWritingDraft } from "@/lib/writing-drafts";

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
const store = new Map<string, string>();
const userA: AuthUser = { id: 1, email: "a@example.com", displayName: "A", admin: false };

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

function Probe({ answer }: { answer: string }) {
  const hasEditedRewriteRef = useRef(false);
  const latestAnswerRef = useRef(answer);
  const latestSelectedPromptRef = useRef<Prompt | null>(prompt);
  const { clearPersistedDraft } = useWritingDraftStore(userA);
  useStampCardDraftAutosave({
    currentUser: userA,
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
  jest.mocked(SecureStore.getItemAsync).mockImplementation(async (key: string) => store.get(key) ?? null);
  jest.mocked(SecureStore.setItemAsync).mockImplementation(async (key: string, value: string) => {
    store.set(key, value);
  });
  jest.mocked(SecureStore.deleteItemAsync).mockImplementation(async (key: string) => {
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
  jest.mocked(SecureStore.deleteItemAsync).mockImplementation(async (key: string) => {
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
  jest.mocked(SecureStore.setItemAsync).mockImplementation(async (key: string, value: string) => {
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
