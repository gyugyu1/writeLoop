import { useEffect, useState } from "react";
import ConfirmSheet from "@/components/loop-card/confirm-sheet";

// 로그인이 필요한 동작(표현 저장 등)을 눌렀을 때 로그인 화면으로 가는 선택을 묻는 앱 확인 시트(네이티브 Alert 대신).
// showLoginPrompt()는 훅·화면 어디서든 부를 수 있고, 루트 레이아웃에 둔 <LoginPromptHost />가 하나만 그린다.
// 코치 창처럼 다른 창이 떠 있어도 시트가 그 위에 보이도록 화면이 아니라 루트에 둔다.

type LoginPromptState = { id: number; message: string; onLogin: () => void };

let current: LoginPromptState | null = null;
let nextId = 1;
const listeners = new Set<(prompt: LoginPromptState | null) => void>();

function publish(next: LoginPromptState | null) {
  current = next;
  listeners.forEach((listener) => listener(next));
}

/** 로그인 안내 시트를 연다. 로그인하기를 누르면 onLogin(보통 로그인 화면으로 이동)을 부른다 */
export function showLoginPrompt(onLogin: () => void, message = "표현 저장은 로그인 후 사용할 수 있어요.") {
  publish({ id: nextId++, message, onLogin });
}

/** 열려 있는 안내를 바로 치운다(시험용) */
export function clearLoginPrompt() {
  publish(null);
}

export function LoginPromptHost() {
  const [prompt, setPrompt] = useState<LoginPromptState | null>(current);
  useEffect(() => {
    setPrompt(current);
    listeners.add(setPrompt);
    return () => {
      listeners.delete(setPrompt);
    };
  }, []);

  return (
    <ConfirmSheet
      visible={prompt !== null}
      title="로그인이 필요해요"
      message={prompt?.message}
      confirmLabel="로그인하기"
      onCancel={() => publish(null)}
      onConfirm={() => {
        const onLogin = prompt?.onLogin;
        publish(null);
        onLogin?.();
      }}
      testID="login-prompt"
    />
  );
}
