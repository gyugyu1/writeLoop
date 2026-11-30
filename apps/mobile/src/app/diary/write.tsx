import { useLocalSearchParams } from "expo-router";
import SignInGate, { buildReturnPath } from "@/components/sign-in-gate";
import DiaryEntryScreen from "@/components/diary-entry-screen";
import { useVillageBgmWritingScreen } from "@/lib/audio/use-village-bgm-writing";

// 로그인하지 않았으면 로그인 화면으로 보낸다(모바일은 게스트 쓰기가 없다. components/sign-in-gate.tsx)
export default function DiaryWriteScreen() {
  // 마을에서 열었으면 마을 배경음악을 낮춰 이어 간다
  useVillageBgmWritingScreen();
  return (
    <SignInGate returnPath={buildReturnPath("/diary/write", useLocalSearchParams<Record<string, string>>())}>
      <DiaryEntryScreen />
    </SignInGate>
  );
}
