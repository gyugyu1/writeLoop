"use client";

import { WebErrorRecovery } from "../components/web-error-recovery";

// 루트 레이아웃에서 난 오류는 error.tsx가 잡지 못해 여기서 문서 전체를 그린다.
export default function GlobalError(props: Readonly<{ error: Error; reset: () => void }>) {
  return (
    <html lang="ko">
      <body>
        <WebErrorRecovery {...props} />
      </body>
    </html>
  );
}
