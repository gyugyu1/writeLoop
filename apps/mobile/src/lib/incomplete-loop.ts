import * as SecureStore from "expo-secure-store";
import { currentAuthGeneration } from "./auth-expiry";
import { getActiveStorageOwnerScope, resolveStoredOwnership } from "./storage-owner";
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

// 이어 쓰기 상태는 기기에 하나만 둔다. 저장·지우기는 부른 때의 로그인 세대를 기억하고, 기기 저장소를 부르기 직전에 세대가
// 바뀌었으면(그사이 계정이 바뀜) 하지 않는다. 그러지 않으면 A 세대에 시작한 저장이 B로 바뀐 뒤 B의 주인으로 A의 세션을
// 남기거나 B의 이어 쓰기를 지웠다(2026-11-30). 부른 쪽도 계정이 바뀐 뒤에는 부르지 않는다.
export async function saveIncompleteLoop(state: IncompleteLoopState) {
  const generation = currentAuthGeneration();
  const ownerScope = await getActiveStorageOwnerScope();
  if (currentAuthGeneration() !== generation) {
    return;
  }
  await SecureStore.setItemAsync(
    INCOMPLETE_LOOP_KEY,
    JSON.stringify({
      ownerScope,
      state
    } satisfies StoredIncompleteLoopState)
  );
}

export async function getIncompleteLoop(): Promise<IncompleteLoopState | null> {
  const generation = currentAuthGeneration();
  const ownerScope = await getActiveStorageOwnerScope();
  const rawValue = await SecureStore.getItemAsync(INCOMPLETE_LOOP_KEY);
  if (!rawValue) {
    return null;
  }

  try {
    const parsedValue = JSON.parse(rawValue) as StoredIncompleteLoopState | IncompleteLoopState;
    const isScoped = "state" in parsedValue && typeof parsedValue.ownerScope === "string";
    const storedState = isScoped
      ? (parsedValue as StoredIncompleteLoopState).state
      : (parsedValue as IncompleteLoopState);
    const ownership = resolveStoredOwnership(
      isScoped ? (parsedValue as StoredIncompleteLoopState).ownerScope : null,
      ownerScope
    );
    if (ownership === "other") {
      return null;
    }
    if (ownership === "claim" && currentAuthGeneration() === generation) {
      await saveIncompleteLoop(storedState);
    }
    return normalizeIncompleteLoopState(storedState);
  } catch {
    await clearIncompleteLoop();
    return null;
  }
}

export async function clearIncompleteLoop() {
  await SecureStore.deleteItemAsync(INCOMPLETE_LOOP_KEY);
}

export async function clearIncompleteLoopForPrompt(promptId: string, step?: IncompleteLoopStep) {
  const generation = currentAuthGeneration();
  const currentState = await getIncompleteLoop();
  if (!currentState || currentState.promptId !== promptId) {
    return;
  }

  if (step && currentState.step !== step) {
    return;
  }

  if (currentAuthGeneration() !== generation) {
    return;
  }
  await clearIncompleteLoop();
}
