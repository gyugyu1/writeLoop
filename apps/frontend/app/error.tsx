"use client";

import { WebErrorRecovery } from "../components/web-error-recovery";

export default function ErrorPage(props: Readonly<{ error: Error; reset: () => void }>) {
  return <WebErrorRecovery {...props} />;
}
