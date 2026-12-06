import { useLocalSearchParams } from "expo-router";
import SignInGate, { buildReturnPath } from "@/components/sign-in-gate";
import StampCardScreen from "@/components/stamp-card/stamp-card-screen";

// 작성 경로: 질문을 불러와 첫 답부터 쓴다. 작성과 피드백·다시 쓰기는 도장 카드 화면 하나에서 한다.
// 로그인하지 않았으면 로그인 화면으로 보낸다(모바일은 게스트 쓰기가 없다. components/sign-in-gate.tsx)
export default function PracticeWriteScreen() {
  return (
    <SignInGate returnPath={buildReturnPath("/practice/write", useLocalSearchParams<Record<string, string>>())}>
      <StampCardScreen entry="write" />
    </SignInGate>
  );
}
