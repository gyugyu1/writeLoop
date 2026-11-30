import { useLocalSearchParams } from "expo-router";
import SignInGate from "@/components/sign-in-gate";
import DiaryEntryScreen from "@/components/diary-entry-screen";
import { useVillageBgmWritingScreen } from "@/lib/audio/use-village-bgm-writing";

// 로그인하지 않았으면 로그인 화면으로 보낸다(모바일은 게스트 쓰기가 없다. components/sign-in-gate.tsx)
export default function DiaryEntryRoute() {
  // 마을에서 열었으면 마을 배경음악을 낮춰 이어 간다
  useVillageBgmWritingScreen();
  const params = useLocalSearchParams<{ entryId?: string | string[] }>();
  const entryId = Array.isArray(params.entryId) ? params.entryId[0] ?? "" : params.entryId ?? "";

  return (
    <SignInGate returnPath={`/diary/${encodeURIComponent(entryId)}`}>
      <DiaryEntryScreen initialEntryId={entryId || null} />
    </SignInGate>
  );
}
