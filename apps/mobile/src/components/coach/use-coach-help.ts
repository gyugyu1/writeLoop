import { useCallback, useRef, useState } from "react";
import { requestCoachHelp } from "@/lib/api";
import type { CoachHelpRequest, CoachHelpResponse } from "@/lib/types";

// AI 코치 창 세 곳이 함께 쓰는 질문·답변·오류·불러오는 중과 늦은 응답 무시.
// 창 열기, 빈 질문 처리, 언제 답을 지우고 요청을 버릴지는 화면마다 달라 각 훅이 정한다.
export function useCoachHelp() {
  const [coachQuestion, setCoachQuestion] = useState("");
  const [coachHelp, setCoachHelp] = useState<CoachHelpResponse | null>(null);
  const [coachHelpError, setCoachHelpError] = useState("");
  const [isLoadingCoachHelp, setIsLoadingCoachHelp] = useState(false);
  const requestIdRef = useRef(0);

  // 가고 있는 요청의 결과를 버린다.
  const cancelCoachRequest = useCallback(() => {
    requestIdRef.current += 1;
    setIsLoadingCoachHelp(false);
  }, []);

  async function sendCoachRequest(request: CoachHelpRequest) {
    const requestId = ++requestIdRef.current;
    try {
      setIsLoadingCoachHelp(true);
      setCoachHelp(null);
      setCoachHelpError("");
      const nextCoachHelp = await requestCoachHelp(request);
      if (requestId !== requestIdRef.current) return;
      setCoachQuestion(request.question);
      setCoachHelp(nextCoachHelp);
    } catch (caughtError) {
      if (requestId !== requestIdRef.current) return;
      setCoachHelpError(caughtError instanceof Error ? caughtError.message : "AI 코치를 불러오지 못했어요.");
    } finally {
      if (requestId === requestIdRef.current) setIsLoadingCoachHelp(false);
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
    cancelCoachRequest,
    sendCoachRequest
  };
}
