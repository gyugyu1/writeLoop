import { useLocalSearchParams } from "expo-router";
import SignInGate, { buildReturnPath } from "@/components/sign-in-gate";
import DiaryEntryScreen from "@/components/diary-entry-screen";

// 로그인하지 않았으면 로그인 화면으로 보낸다(모바일은 게스트 쓰기가 없다. components/sign-in-gate.tsx)
export default function DiaryWriteScreen() {
  return (
    <SignInGate returnPath={buildReturnPath("/diary/write", useLocalSearchParams<Record<string, string>>())}>
      <DiaryEntryScreen />
    </SignInGate>
  );
}
