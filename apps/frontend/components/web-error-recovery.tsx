"use client";

import { useEffect } from "react";
import { captureWebException } from "../lib/sentry";

// global-error에서는 전역 스타일이 없을 수 있어 인라인 스타일만 쓴다.
export function WebErrorRecovery({ error, reset }: Readonly<{ error: Error; reset: () => void }>) {
  useEffect(() => {
    captureWebException(error);
  }, [error]);

  return (
    <main style={{ minHeight: "60vh", display: "grid", placeContent: "center", justifyItems: "center", gap: 16, padding: 24, textAlign: "center" }}>
      <h1 style={{ margin: 0, fontSize: "1.4rem" }}>화면을 불러오지 못했어요.</h1>
      <p style={{ margin: 0 }}>잠시 후 다시 시도해 주세요.</p>
      <button
        type="button"
        onClick={reset}
        style={{ minHeight: 48, padding: "0 28px", border: 0, borderRadius: 999, background: "#f2a14a", color: "#3d2200", fontWeight: 800, cursor: "pointer" }}
      >
        다시 시도
      </button>
    </main>
  );
}
