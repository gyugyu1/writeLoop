import * as Haptics from "expo-haptics";
import { showToast } from "@/components/toast";
import { playSfx } from "@/lib/audio/sfx";

// 표현 저장의 결과를 화면을 막지 않고 알린다(Alert 대신). 저장 성공은 가벼운 토스트와 약한 진동과 저장 소리, 실패는 오류 토스트다.
// 로그인이 필요하다는 안내는 로그인 화면으로 가는 선택이 있어 토스트 대신 `login-prompt`의 확인 시트로 묻는다.

export function notifyExpressionSaved() {
  showToast("표현을 저장했어요");
  playSfx("expressionSave");
  try {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
  } catch {
    // 진동을 지원하지 않는 기기에서는 토스트만 보인다
  }
}

export function notifyExpressionSaveFailed(error: unknown) {
  showToast(
    `표현 저장에 실패했어요. ${error instanceof Error ? error.message : "잠시 후 다시 시도해 주세요."}`,
    "error"
  );
}
