"use client";

import { useEffect } from "react";
import { captureWebException } from "../lib/sentry";

export function WebErrorReporter() {
  useEffect(() => {
    const handleError = (event: ErrorEvent) => {
      // 오류 객체가 없는 이벤트(다른 출처의 "Script error." 등)는 알 수 있는 것이 없다.
      if (event.error) {
        captureWebException(event.error);
      }
    };
    const handleRejection = (event: PromiseRejectionEvent) => {
      captureWebException(event.reason);
    };

    window.addEventListener("error", handleError);
    window.addEventListener("unhandledrejection", handleRejection);
    return () => {
      window.removeEventListener("error", handleError);
      window.removeEventListener("unhandledrejection", handleRejection);
    };
  }, []);

  return null;
}
