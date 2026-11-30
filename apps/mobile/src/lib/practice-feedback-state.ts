import * as SecureStore from "expo-secure-store";
import { claimGuestAttemptSession, clearPracticeAttemptHistory } from "./practice-attempt-history";
import { getActiveStorageOwnerScope, resolveStoredOwnership } from "./storage-owner";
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
  return matchesRequestedState(practiceFeedbackState, difficulty, promptId)
    ? practiceFeedbackState
    : null;
}

export async function hydratePracticeFeedbackState(
  difficulty?: DailyDifficulty,
  promptId?: string
): Promise<PracticeFeedbackState | null> {
  if (matchesRequestedState(practiceFeedbackState, difficulty, promptId)) {
    return practiceFeedbackState;
  }

  const ownerScope = await getActiveStorageOwnerScope();
  const rawValue = await SecureStore.getItemAsync(PRACTICE_FEEDBACK_STATE_KEY);
  if (!rawValue) {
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
      // 도장 카드에서 앞 차수를 넘겨 볼 수 있게 이 세션의 차수 기기 기록도 함께 이어받는다
      void claimGuestAttemptSession(storedState.feedback?.sessionId);
    }

    practiceFeedbackState = resolvedState;
    return matchesRequestedState(resolvedState, difficulty, promptId) ? resolvedState : null;
  } catch {
    practiceFeedbackState = null;
    await SecureStore.deleteItemAsync(PRACTICE_FEEDBACK_STATE_KEY);
    return null;
  }
}

export function clearPracticeFeedbackState() {
  practiceFeedbackState = null;
  // 도장 카드에서 다시 볼 차수 기록도 함께 비운다(질문을 마치거나 다른 질문으로 갈 때)
  clearPracticeAttemptHistory();
  void SecureStore.deleteItemAsync(PRACTICE_FEEDBACK_STATE_KEY);
}
