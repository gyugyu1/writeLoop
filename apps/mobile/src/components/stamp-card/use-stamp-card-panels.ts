import { useCallback, useState } from "react";
import type { ArrivalMotion } from "@/components/loop-card/card-motion";
import type { PracticeAttemptRecord } from "@/lib/practice-attempt-history";

/** 도장 카드 화면의 열고 닫는 창·접는 칸·연출 표시. 불러오기·제출 흐름(use-stamp-card-session·actions)이 이 상태를 바꾼다 */
export type LoginPrompt = null | "write" | "rewrite";

export function useStampCardPanels() {
  const [isTranslationVisible, setIsTranslationVisible] = useState(false);
  const [isCoachOpen, setIsCoachOpen] = useState(false);
  // 네이티브 Alert 대신 앱 확인 시트: 작문 취소 확인, 체험 한도에 닿았을 때의 로그인 안내('rewrite'는 다시 쓰기 중이라는 뜻)
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [loginPrompt, setLoginPrompt] = useState<LoginPrompt>(null);
  // 더 다듬던 답을 제출하지 않고 '완료하기'를 눌렀을 때 묻는 확인 시트
  const [confirmUnsubmittedOpen, setConfirmUnsubmittedOpen] = useState(false);
  const [justStampedAttempt, setJustStampedAttempt] = useState<number | null>(null);
  // 피드백이 그 자리에 도착한 연출(말풍선 바뀜 → 차례로 올라옴 → 형광펜·체크). 저장된 피드백을 다시 열 때는 없다
  const [arrivalMotion, setArrivalMotion] = useState<ArrivalMotion | null>(null);
  const [viewingAttempt, setViewingAttempt] = useState<PracticeAttemptRecord | null>(null);
  const [isRefineOpen, setIsRefineOpen] = useState(false);
  const [isModelAnswerOpen, setIsModelAnswerOpen] = useState(false);
  const [areAllLanguageCorrectionsVisible, setAreAllLanguageCorrectionsVisible] = useState(false);
  const [isOtherCorrectionsOpen, setIsOtherCorrectionsOpen] = useState(false);
  const [refineFieldY, setRefineFieldY] = useState<number | null>(null);
  // 빈 답을 내면 1씩 커져 쓰기 칸이 한 번 흔들린다
  const [emptyAnswerShake, setEmptyAnswerShake] = useState(0);

  /** 질문이 바뀔 때 앞 질문의 창·접는 칸·연출 표시를 비운다 */
  const resetPanels = useCallback(() => {
    setIsTranslationVisible(false);
    setIsCoachOpen(false);
    setConfirmUnsubmittedOpen(false);
    setViewingAttempt(null);
    setIsRefineOpen(false);
    setIsModelAnswerOpen(false);
    setJustStampedAttempt(null);
    setArrivalMotion(null);
    setRefineFieldY(null);
  }, []);

  return {
    isTranslationVisible,
    setIsTranslationVisible,
    isCoachOpen,
    setIsCoachOpen,
    confirmCancelOpen,
    setConfirmCancelOpen,
    loginPrompt,
    setLoginPrompt,
    confirmUnsubmittedOpen,
    setConfirmUnsubmittedOpen,
    justStampedAttempt,
    setJustStampedAttempt,
    arrivalMotion,
    setArrivalMotion,
    viewingAttempt,
    setViewingAttempt,
    isRefineOpen,
    setIsRefineOpen,
    isModelAnswerOpen,
    setIsModelAnswerOpen,
    areAllLanguageCorrectionsVisible,
    setAreAllLanguageCorrectionsVisible,
    isOtherCorrectionsOpen,
    setIsOtherCorrectionsOpen,
    refineFieldY,
    setRefineFieldY,
    emptyAnswerShake,
    setEmptyAnswerShake,
    resetPanels
  };
}

export type StampCardPanels = ReturnType<typeof useStampCardPanels>;
