import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { showLoginPrompt } from "@/components/login-prompt";
import { requestCoachHelp, saveExpression } from "@/lib/api";
import { notifyExpressionSaveFailed } from "@/lib/expression-save-feedback";
import type { AuthUser, CoachHelpResponse, Feedback, Prompt } from "@/lib/types";
import { getPromptNotFoundMessage, normalizeExpressionKey } from "./write-helpers";

// 빠른 질문. 질문의 topic은 내부 영어 분류 이름('Preference - Bakery Item' 등)이라 화면에 넣지 않는다.
const COACH_QUICK_QUESTIONS = [
  "이 질문에 어울리는 표현 3개 알려줘.",
  "첫 문장을 어떻게 시작하면 좋을까?",
  "이유를 자연스럽게 붙이는 표현을 알려줘.",
  "마무리 문장을 어떻게 쓰면 좋을까?"
];

// 작문 화면의 AI 코치: 질문·답변·오류·불러오는 중, 코치 표현 저장, 빠른 질문, 코치에게 묻기.
export function useWriteCoach({
  currentUser,
  selectedPrompt,
  feedback,
  answer,
  setError,
  setIsCoachOpen
}: {
  currentUser: AuthUser | null | undefined;
  selectedPrompt: Prompt | null;
  feedback: Feedback | null;
  answer: string;
  setError: Dispatch<SetStateAction<string>>;
  setIsCoachOpen: Dispatch<SetStateAction<boolean>>;
}) {
  const [coachQuestion, updateCoachQuestion] = useState("");
  const [coachHelp, setCoachHelp] = useState<CoachHelpResponse | null>(null);
  const [coachHelpError, setCoachHelpError] = useState("");
  const [isLoadingCoachHelp, setIsLoadingCoachHelp] = useState(false);
  const [savedCoachExpressionKeys, setSavedCoachExpressionKeys] = useState<string[]>([]);
  const [savingCoachExpressionKeys, setSavingCoachExpressionKeys] = useState<string[]>([]);

  const coachRequestId = useRef(0);
  const promptId = selectedPrompt?.id;
  const sessionId = feedback?.sessionId;
  const attemptNo = feedback?.attemptNo;

  useEffect(() => {
    setIsLoadingCoachHelp(false);
    return () => {
      coachRequestId.current += 1;
    };
  }, [promptId, sessionId, attemptNo]);

  const setCoachQuestion = useCallback((question: string) => {
    coachRequestId.current += 1;
    setIsLoadingCoachHelp(false);
    updateCoachQuestion(question);
  }, []);

  async function handleSaveCoachExpression(
    expression: CoachHelpResponse["expressions"][number]
  ) {
    const normalizedKey = normalizeExpressionKey(expression.expression);
    if (!normalizedKey || !selectedPrompt) {
      return;
    }

    if (!currentUser) {
      showLoginPrompt(() => router.push("/login"));
      return;
    }

    if (
      savedCoachExpressionKeys.includes(normalizedKey) ||
      savingCoachExpressionKeys.includes(normalizedKey)
    ) {
      return;
    }

    setSavingCoachExpressionKeys((current) =>
      current.includes(normalizedKey) ? current : [...current, normalizedKey]
    );

    try {
      await saveExpression({
        expression: expression.expression,
        meaningKo: expression.meaningKo,
        usageTipKo: expression.usageTip,
        exampleEn: expression.example,
        tags: expression.tags?.length ? expression.tags : undefined,
        sourceType: "COACH_RECOMMENDATION",
        promptId: selectedPrompt.id,
        coachInteractionId: coachHelp?.interactionId
      });
      setSavedCoachExpressionKeys((current) =>
        current.includes(normalizedKey) ? current : [...current, normalizedKey]
      );
    } catch (caughtError) {
      notifyExpressionSaveFailed(caughtError);
    } finally {
      setSavingCoachExpressionKeys((current) => current.filter((item) => item !== normalizedKey));
    }
  }

  async function handleRequestCoachHelp(questionOverride?: string) {
    if (!selectedPrompt) {
      setError(getPromptNotFoundMessage());
      return;
    }

    const nextQuestion = (questionOverride ?? coachQuestion).trim();
    if (!nextQuestion) {
      setCoachHelpError("코치에게 물어볼 내용을 먼저 적어 주세요.");
      setIsCoachOpen(true);
      return;
    }

    const requestId = ++coachRequestId.current;
    try {
      setIsCoachOpen(true);
      setIsLoadingCoachHelp(true);
      setCoachHelp(null);
      setCoachHelpError("");
      const nextCoachHelp = await requestCoachHelp({
        promptId: selectedPrompt.id,
        question: nextQuestion,
        sessionId: feedback?.sessionId,
        answer: answer.trim() || undefined,
        attemptType: feedback ? "REWRITE" : "INITIAL"
      });
      if (coachRequestId.current === requestId) {
        updateCoachQuestion(nextQuestion);
        setCoachHelp(nextCoachHelp);
      }
    } catch (caughtError) {
      if (coachRequestId.current === requestId) {
        setCoachHelpError(caughtError instanceof Error ? caughtError.message : "AI 코치를 불러오지 못했어요.");
      }
    } finally {
      if (coachRequestId.current === requestId) {
        setIsLoadingCoachHelp(false);
      }
    }
  }

  return {
    coachQuestion,
    setCoachQuestion,
    coachHelp,
    setCoachHelp,
    coachHelpError,
    setCoachHelpError,
    isLoadingCoachHelp,
    savedCoachExpressionKeys,
    setSavedCoachExpressionKeys,
    savingCoachExpressionKeys,
    setSavingCoachExpressionKeys,
    coachQuickQuestions: COACH_QUICK_QUESTIONS,
    handleSaveCoachExpression,
    handleRequestCoachHelp
  };
}
