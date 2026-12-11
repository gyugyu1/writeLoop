import * as SecureStore from "expo-secure-store";
import { currentAuthGeneration } from "./auth-expiry";
import { clearLanguageReveals } from "./language-reveal";
import { clearPracticeAttemptHistory } from "./practice-attempt-history";
import { activeStorageOwnerScopeNow, getActiveStorageOwnerScope, resolveStoredOwnership } from "./storage-owner";
import type { DailyDifficulty, Feedback, Prompt } from "./types";

export type PracticeFeedbackState = {
  difficulty: DailyDifficulty;
  prompt: Prompt;
  initialAnswer?: string;
  answer: string;
  feedback: Feedback;
  // 서버에서 루프를 완료한 뒤 true. 완료한 세션은 다시 제출할 수 없다(409).
  sessionCompleted?: boolean;
};

const PRACTICE_FEEDBACK_STATE_KEY = "writeloop_practice_feedback_state";

let practiceFeedbackState: PracticeFeedbackState | null = null;
// 메모리 상태를 저장한 때의 기기 저장소 주인 범위. 로그인이 끝나도 같은 계정으로 이어 쓰게 메모리 상태를 남기므로,
// 다른 계정이 로그인하면 돌려주지 않는다(2026-11-30)
let practiceFeedbackStateOwner: string | null = null;

// 주인을 아직 모르면(세션이 정하기 전) 게스트 범위로 본다(getActiveStorageOwnerScope가 기억한 사용자가 없을 때와 같다)
function ownerScopeNow() {
  return activeStorageOwnerScopeNow() ?? "guest";
}

function memoryStateForActiveOwner() {
  return practiceFeedbackStateOwner === ownerScopeNow() ? practiceFeedbackState : null;
}

type StoredPracticeFeedbackState = {
  ownerScope: string;
  state: PracticeFeedbackState;
};

function matchesRequestedState(
  state: PracticeFeedbackState | null,
  difficulty?: DailyDifficulty,
  promptId?: string
) {
  if (!state) {
    return false;
  }

  if (difficulty && state.difficulty !== difficulty) {
    return false;
  }

  if (promptId && state.prompt.id !== promptId) {
    return false;
  }

  return true;
}

export function savePracticeFeedbackState(nextState: PracticeFeedbackState) {
  practiceFeedbackState = nextState;
  practiceFeedbackStateOwner = ownerScopeNow();
  void (async () => {
    const ownerScope = await getActiveStorageOwnerScope();
    await SecureStore.setItemAsync(
      PRACTICE_FEEDBACK_STATE_KEY,
      JSON.stringify({
        ownerScope,
        state: nextState
      } satisfies StoredPracticeFeedbackState)
    );
  })();
}

export function getPracticeFeedbackState(
  difficulty?: DailyDifficulty,
  promptId?: string
) {
  const state = memoryStateForActiveOwner();
  return matchesRequestedState(state, difficulty, promptId) ? state : null;
}

export async function hydratePracticeFeedbackState(
  difficulty?: DailyDifficulty,
  promptId?: string
): Promise<PracticeFeedbackState | null> {
  const memoryState = memoryStateForActiveOwner();
  if (matchesRequestedState(memoryState, difficulty, promptId)) {
    return memoryState;
  }

  const generation = currentAuthGeneration();
  const ownerScope = await getActiveStorageOwnerScope();
  const rawValue = await SecureStore.getItemAsync(PRACTICE_FEEDBACK_STATE_KEY);
  if (!rawValue || currentAuthGeneration() !== generation || activeStorageOwnerScopeNow() !== ownerScope) {
    return null;
  }

  try {
    const parsedValue = JSON.parse(rawValue) as StoredPracticeFeedbackState | PracticeFeedbackState;
    const isScoped = "state" in parsedValue && typeof parsedValue.ownerScope === "string";
    const storedState = isScoped
      ? (parsedValue as StoredPracticeFeedbackState).state
      : (parsedValue as PracticeFeedbackState);
    const ownership = resolveStoredOwnership(
      isScoped ? (parsedValue as StoredPracticeFeedbackState).ownerScope : null,
      ownerScope
    );
    const resolvedState = ownership === "other" ? null : storedState;
    if (ownership === "claim") {
      savePracticeFeedbackState(storedState);
    }

    practiceFeedbackState = resolvedState;
    practiceFeedbackStateOwner = ownerScope;
    return matchesRequestedState(resolvedState, difficulty, promptId) ? resolvedState : null;
  } catch {
    practiceFeedbackState = null;
    await SecureStore.deleteItemAsync(PRACTICE_FEEDBACK_STATE_KEY);
    return null;
  }
}

export function clearPracticeFeedbackState() {
  practiceFeedbackState = null;
  practiceFeedbackStateOwner = null;
  clearPracticeAttemptHistory();
  clearLanguageReveals();
  void SecureStore.deleteItemAsync(PRACTICE_FEEDBACK_STATE_KEY);
}
