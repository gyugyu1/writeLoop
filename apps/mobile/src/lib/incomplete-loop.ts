import * as SecureStore from "expo-secure-store";
import { currentAuthGeneration } from "./auth-expiry";
import { activeStorageOwnerScopeNow, getActiveStorageOwnerScope, resolveStoredOwnership } from "./storage-owner";
import { normalizeDailyDifficulty } from "./practice";
import type { DailyDifficulty, Prompt, WritingDraftType } from "./types";

export type IncompleteLoopStep = "answer" | "feedback" | "rewrite";

export type IncompleteLoopPromptSnapshot = {
  topic: string;
  questionEn: string;
  questionKo: string;
};

export type IncompleteLoopState = {
  promptId: string;
  difficulty: DailyDifficulty;
  step: IncompleteLoopStep;
  draftType?: WritingDraftType | null;
  sessionId?: string;
  updatedAt: string;
  promptSnapshot: IncompleteLoopPromptSnapshot;
};

const INCOMPLETE_LOOP_KEY = "writeloop_incomplete_loop";

type StoredIncompleteLoopState = {
  ownerScope: string;
  state: IncompleteLoopState;
};

function normalizeIncompleteLoopState(state: IncompleteLoopState): IncompleteLoopState {
  return {
    ...state,
    difficulty: normalizeDailyDifficulty(state.difficulty)
  };
}

export function buildIncompleteLoopPromptSnapshot(prompt: Prompt): IncompleteLoopPromptSnapshot {
  return {
    topic: prompt.topic,
    questionEn: prompt.questionEn,
    questionKo: prompt.questionKo
  };
}

// 이어 쓰기 상태는 기기에 하나만 두고 모든 계정이 같이 쓴다. 그래서 이 키의 저장·삭제는 한 줄로 차례로 하고, 차례가 왔을 때
// 부른 때의 로그인 세대가 아직 지금 세대일 때만 한다(2026-11-30). 그러지 않으면 A 세대에 이미 시작한 저장·삭제가 B의 저장보다
// 늦게 끝나 B의 이어 쓰기를 덮거나 지웠다. 부른 쪽도 계정이 바뀐 뒤에는 부르지 않는다(부른 때의 주인으로 잡힌다).
let mutationQueue: Promise<unknown> = Promise.resolve();

function enqueueMutation(generation: number, task: () => Promise<void>): Promise<void> {
  const run = mutationQueue.then(async () => {
    if (currentAuthGeneration() === generation) {
      await task();
    }
  });
  mutationQueue = run.catch(() => undefined);
  return run;
}

/** 지금 주인 범위. 세션이 정해 두었으면 바로 쓰고(기다리는 사이 바뀌지 않게), 아직 모르면 기기에서 읽는다 */
async function captureOwnerScope() {
  return activeStorageOwnerScopeNow() ?? (await getActiveStorageOwnerScope());
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 이어 쓰기 상태로 쓸 수 있는 모양인지(질문 id가 있는 객체). 모양이 틀리면 손상 값으로 보고 지운다 */
function isIncompleteLoopState(value: unknown): value is IncompleteLoopState {
  return isObject(value) && typeof value.promptId === "string";
}

function parseStoredState(rawValue: string): { ownerScope: string | null; state: IncompleteLoopState } | "invalid" {
  try {
    const parsedValue: unknown = JSON.parse(rawValue);
    if (!isObject(parsedValue)) {
      return "invalid";
    }
    const isScoped = "state" in parsedValue && typeof parsedValue.ownerScope === "string";
    const state = isScoped ? parsedValue.state : parsedValue;
    if (!isIncompleteLoopState(state)) {
      return "invalid";
    }
    // 정규화에서 예외가 나는 값도 손상 값으로 본다
    normalizeIncompleteLoopState(state);
    return { ownerScope: isScoped ? (parsedValue.ownerScope as string) : null, state };
  } catch {
    return "invalid";
  }
}

function writeState(ownerScope: string, state: IncompleteLoopState) {
  return SecureStore.setItemAsync(
    INCOMPLETE_LOOP_KEY,
    JSON.stringify({
      ownerScope,
      state
    } satisfies StoredIncompleteLoopState)
  );
}

export async function saveIncompleteLoop(state: IncompleteLoopState) {
  const generation = currentAuthGeneration();
  const ownerScope = await captureOwnerScope();
  await enqueueMutation(generation, () => writeState(ownerScope, state));
}

export async function getIncompleteLoop(): Promise<IncompleteLoopState | null> {
  const generation = currentAuthGeneration();
  const ownerScope = await captureOwnerScope();
  const rawValue = await SecureStore.getItemAsync(INCOMPLETE_LOOP_KEY);
  if (!rawValue) {
    return null;
  }

  const stored = parseStoredState(rawValue);
  if (stored === "invalid") {
    // 읽을 수 없는 값은 지운다. 차례가 왔을 때 그사이 다른 값이 저장됐으면 지우지 않는다
    await enqueueMutation(generation, async () => {
      if ((await SecureStore.getItemAsync(INCOMPLETE_LOOP_KEY)) === rawValue) {
        await SecureStore.deleteItemAsync(INCOMPLETE_LOOP_KEY);
      }
    });
    return null;
  }

  const ownership = resolveStoredOwnership(stored.ownerScope, ownerScope);
  if (ownership === "other") {
    return null;
  }
  if (ownership === "claim") {
    // 게스트 항목을 이 계정이 이어받는다. 차례가 왔을 때 읽은 값이 그대로일 때만 주인을 바꿔 다시 저장한다
    await enqueueMutation(generation, async () => {
      if ((await SecureStore.getItemAsync(INCOMPLETE_LOOP_KEY)) === rawValue) {
        await writeState(ownerScope, stored.state);
      }
    });
  }
  return normalizeIncompleteLoopState(stored.state);
}

export async function clearIncompleteLoop() {
  await enqueueMutation(currentAuthGeneration(), () => SecureStore.deleteItemAsync(INCOMPLETE_LOOP_KEY));
}

export async function clearIncompleteLoopForPrompt(promptId: string, step?: IncompleteLoopStep) {
  const generation = currentAuthGeneration();
  const ownerScope = await captureOwnerScope();
  const currentState = await getIncompleteLoop();
  if (!currentState || currentState.promptId !== promptId) {
    return;
  }

  if (step && currentState.step !== step) {
    return;
  }

  // 차례가 왔을 때 다시 읽어, 아직 이 계정의 같은 질문(단계) 상태일 때만 지운다
  await enqueueMutation(generation, async () => {
    const rawValue = await SecureStore.getItemAsync(INCOMPLETE_LOOP_KEY);
    if (!rawValue) {
      return;
    }
    const stored = parseStoredState(rawValue);
    if (
      stored === "invalid" ||
      resolveStoredOwnership(stored.ownerScope, ownerScope) === "other" ||
      stored.state.promptId !== promptId ||
      (step !== undefined && stored.state.step !== step)
    ) {
      return;
    }
    await SecureStore.deleteItemAsync(INCOMPLETE_LOOP_KEY);
  });
}
