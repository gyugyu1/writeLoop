import { useSyncExternalStore } from "react";
import {
  getLanguageRevealContext,
  recordLanguageReveal,
  subscribeToLanguageReveals,
  type LanguageReveal,
  type LanguageRevealFeedbackKey
} from "@/lib/language-reveal";
import type { LanguageRevealContext } from "@/lib/types";

export type LanguageFixAnswerReveal = {
  context: LanguageRevealContext | undefined;
  onReveal: (reveal: LanguageReveal) => void;
};

export function useLanguageFixReveal(feedback: LanguageRevealFeedbackKey | null): LanguageFixAnswerReveal {
  const getSnapshot = () => feedback ? getLanguageRevealContext(feedback) : undefined;
  const context = useSyncExternalStore(subscribeToLanguageReveals, getSnapshot, getSnapshot);
  return {
    context,
    onReveal: (reveal) => {
      if (feedback) {
        recordLanguageReveal(feedback, reveal);
      }
    }
  };
}
