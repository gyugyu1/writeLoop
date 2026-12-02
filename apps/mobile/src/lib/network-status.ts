import { apiBaseUrl } from "./env";

const NETWORK_CHECK_TIMEOUT_MS = 4000;
const listeners = new Set<() => void>();
let detectionCount = 0;
let offlineDetection: number | null = null;

export function getNetworkOfflineDetection() {
  return offlineDetection;
}

export function isNetworkOffline() {
  return offlineDetection !== null;
}

export function subscribeNetworkStatus(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function reportNetworkOffline() {
  // 닫은 배너도 연결 실패가 새로 감지되면 다시 표시한다.
  offlineDetection = ++detectionCount;
  listeners.forEach((listener) => listener());
}

export function reportNetworkOnline() {
  if (offlineDetection === null) {
    return;
  }
  offlineDetection = null;
  listeners.forEach((listener) => listener());
}

export function resetNetworkStatusForTest() {
  reportNetworkOnline();
}

export async function checkNetworkConnection(): Promise<boolean> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), NETWORK_CHECK_TIMEOUT_MS);

  try {
    await fetch(`${apiBaseUrl}/health`, { method: "GET", signal: controller.signal });
  } catch {
    reportNetworkOffline();
    return false;
  } finally {
    clearTimeout(timeoutId);
  }

  reportNetworkOnline();
  return true;
}
