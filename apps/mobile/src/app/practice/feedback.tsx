import { useLocalSearchParams } from "expo-router";
import SignInGate, { buildReturnPath } from "@/components/sign-in-gate";
import StampCardScreen from "@/components/stamp-card/stamp-card-screen";

// 피드백 경로: 저장된 피드백으로 도장 카드 화면의 다시 쓰기 단계를 연다.
// 옛 앱이 남긴 이어 쓰기 상태(단계 feedback), 완료 화면의 '마지막 피드백 다시 보기', 기록의 이어 쓰기가 이 경로로 온다.
// 로그인하지 않았으면 로그인 화면으로 보낸다(모바일은 게스트 쓰기가 없다. components/sign-in-gate.tsx)
export default function PracticeFeedbackScreen() {
  return (
    <SignInGate returnPath={buildReturnPath("/practice/feedback", useLocalSearchParams<Record<string, string>>())}>
      <StampCardScreen entry="feedback" />
    </SignInGate>
  );
}
