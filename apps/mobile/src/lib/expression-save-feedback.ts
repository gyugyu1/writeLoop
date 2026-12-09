import { showToast } from "@/components/toast";

// 표현 저장의 결과를 화면을 막지 않고 알린다(Alert 대신). 저장 성공은 가벼운 토스트, 실패는 오류 토스트다.
// 로그인이 필요하다는 안내는 로그인 화면으로 가는 선택이 있어 토스트 대신 `login-prompt`의 확인 시트로 묻는다.

export function notifyExpressionSaved() {
  showToast("표현을 저장했어요");
}

export function notifyExpressionSaveFailed(error: unknown) {
  showToast(
    `표현 저장에 실패했어요. ${error instanceof Error ? error.message : "잠시 후 다시 시도해 주세요."}`,
    "error"
  );
}

export function notifyExpressionRemoved() {
  showToast("표현 저장을 취소했어요");
}

export function notifyExpressionRemoveFailed(error: unknown) {
  showToast(
    `표현 저장 취소에 실패했어요. ${error instanceof Error ? error.message : "잠시 후 다시 시도해 주세요."}`,
    "error"
  );
}
