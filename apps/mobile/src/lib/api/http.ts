import * as SecureStore from "expo-secure-store";
import {
  advanceAuthGeneration,
  currentAuthGeneration,
  currentAuthSignal,
  notifyAuthSessionExpired
} from "../auth-expiry";
import { apiBaseUrl } from "../env";
import { invalidateHomeReads, setHomeReadUser } from "./home-read-cache";
import { reportNetworkOffline, reportNetworkOnline } from "../network-status";
import type { TokenAuthResponse } from "../types";

const ACCESS_TOKEN_KEY = "writeloop_access_token";
const REFRESH_TOKEN_KEY = "writeloop_refresh_token";

type TokenSession = {
  accessToken: string;
  refreshToken: string;
};

let tokenSessionCache: TokenSession | null | undefined = undefined;
let refreshPromise: Promise<TokenSession | null> | null = null;
const RETRYABLE_STATUS_CODES = new Set([502, 503, 504]);
const RETRY_DELAYS_MS = [350, 800];
const DEFAULT_FETCH_TIMEOUT_MS = 8000;
const FEEDBACK_FETCH_TIMEOUT_MS = 90000;
const COACH_FETCH_TIMEOUT_MS = 45000;

function resolveFetchTimeoutMs(url: string) {
  if (url.endsWith(LAROOP_DIALOGUE_PATH)) return 35_000; // 첫 개인화 팩 생성은 서버에서 최대 25초
  // 이웃 답장은 서버에서 최대 40초 기다린다. 조회는 기본 제한 시간을 쓴다.
  if (url.includes("/api/npc-missions/") && (url.endsWith("/today/reply") || url.endsWith("/today/laroop-chance"))) {
    return 48_000;
  }

  if (url.includes("/api/feedback")) {
    return FEEDBACK_FETCH_TIMEOUT_MS;
  }

  if (url.includes("/api/diary")) {
    return FEEDBACK_FETCH_TIMEOUT_MS;
  }

  if (url.includes("/api/coach/help")) {
    return COACH_FETCH_TIMEOUT_MS;
  }

  if (url.includes("/api/now-in-english/reflection") || url.includes("/api/now-in-english/coach-feedback")) {
    return COACH_FETCH_TIMEOUT_MS;
  }

  return DEFAULT_FETCH_TIMEOUT_MS;
}

export class ApiError extends Error {
  code?: string;
  status: number;
  /** 오류 응답 본문의 나머지 필드(예: 선물 거절 대사 replyEn·replyKo). 본문이 객체가 아니면 없다 */
  body?: Record<string, unknown>;

  constructor(message: string, status: number, code?: string, body?: Record<string, unknown>) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    if (body) this.body = body;
  }
}

export function createApiError(message: string, status: number, code?: string, body?: Record<string, unknown>) {
  return new ApiError(message, status, code, body);
}

export async function parseApiError(response: Response, fallbackMessage: string): Promise<ApiError> {
  try {
    const payload = (await response.json()) as { message?: string; code?: string };
    const body = payload && typeof payload === "object" && !Array.isArray(payload) ? (payload as Record<string, unknown>) : undefined;
    return createApiError(payload.message ?? fallbackMessage, response.status, payload.code, body);
  } catch {
    return createApiError(fallbackMessage, response.status);
  }
}

export async function getStoredTokenSession(): Promise<TokenSession | null> {
  if (tokenSessionCache !== undefined) {
    return tokenSessionCache;
  }

  const [accessToken, refreshToken] = await Promise.all([
    SecureStore.getItemAsync(ACCESS_TOKEN_KEY),
    SecureStore.getItemAsync(REFRESH_TOKEN_KEY)
  ]);

  // 저장소를 기다리는 동안 로그인·로그아웃이 메모리에 반영된 경우 그 값을 유지한다.
  if (tokenSessionCache !== undefined) return tokenSessionCache;

  tokenSessionCache =
    accessToken && refreshToken
      ? {
          accessToken,
          refreshToken
        }
      : null;

  return tokenSessionCache;
}

// 기기 저장소의 토큰 저장·삭제를 한 줄로 차례로 한다. 앞 세대의 삭제(로그아웃·만료)가 다음 로그인의 저장보다 늦게 끝나
// 새 계정의 토큰을 지우는 일을 막는다(2026-11-30). 메모리의 토큰(tokenSessionCache)은 부른 때 바로 바꾼다.
let tokenStoreQueue: Promise<unknown> = Promise.resolve();

function enqueueTokenStore(task: () => Promise<unknown>) {
  const run = tokenStoreQueue.then(task, task);
  tokenStoreQueue = run.catch(() => undefined);
  return run;
}

/**
 * 토큰 두 칸의 저장·삭제를 모두 끝까지 기다린 뒤, 실패가 있었으면 먼저 실패한 오류를 던진다(Promise.all과 같은 오류).
 * Promise.all은 한쪽이 실패하면 다른 쪽이 끝나기 전에 끝나, 줄의 다음 차례(다른 계정의 저장)가 먼저 시작됐다.
 * 그러면 늦게 끝난 앞 계정의 삭제·저장이 새 계정의 토큰을 지우거나 섞었다(2026-11-30).
 */
async function settleTokenStoreTasks(tasks: Promise<unknown>[]) {
  let firstFailure: { error: unknown } | null = null;
  await Promise.all(
    tasks.map((task) =>
      task.catch((error: unknown) => {
        firstFailure ??= { error };
      })
    )
  );
  if (firstFailure) {
    throw (firstFailure as { error: unknown }).error;
  }
}

export async function writeTokenSession(payload: TokenAuthResponse): Promise<TokenSession> {
  const nextSession = {
    accessToken: payload.accessToken,
    refreshToken: payload.refreshToken
  };

  tokenSessionCache = nextSession;
  await enqueueTokenStore(() =>
    settleTokenStoreTasks([
      SecureStore.setItemAsync(ACCESS_TOKEN_KEY, nextSession.accessToken),
      SecureStore.setItemAsync(REFRESH_TOKEN_KEY, nextSession.refreshToken)
    ])
  );

  return nextSession;
}

export async function clearTokenSession(): Promise<void> {
  setHomeReadUser(null);
  // 로그아웃·만료는 로그인 세대를 끝낸다. 그 전에 보낸 요청의 결과는 버린다(auth-expiry.ts)
  advanceAuthGeneration();
  tokenSessionCache = null;
  await enqueueTokenStore(() =>
    settleTokenStoreTasks([SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY), SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY)])
  );
}

// ---------- 로그인 만료 ----------
// 모바일은 로그인해야 쓸 수 있다(2026-11-30 사용자 결정: 모바일 게스트 쓰기 없앰. 웹·서버의 게스트 기능은 그대로).
// 그래서 인증이 끝나면(토큰 갱신이 거절됨, 로그인 상태 확인이 401) 토큰을 지우고 세션(lib/session.tsx)에 알려 로그인 화면으로
// 보내고, 로그인할 때까지 로그인이 필요한 쓰기 요청을 인증 없이 보내지 않는다. 인증 없이 보내면 기기에 남은 예전 guestId로
// 서버가 게스트 요청으로 받을 수 있다. 네트워크 오류·서버 오류는 만료가 아니므로 토큰을 지우지도 알리지도 않는다.

export { onAuthSessionExpired } from "../auth-expiry";

/** 새로 로그인해 받은 토큰 묶음을 저장한다. 새 로그인 세대가 시작된다(토큰 갱신은 같은 세대라 writeTokenSession만 쓴다) */
export async function beginLoginSession(payload: TokenAuthResponse) {
  setHomeReadUser(null);
  advanceAuthGeneration();
  return writeTokenSession(payload);
}

/**
 * 실패한 요청의 세대(generation)가 아직 지금 세대이고 토큰이 있을 때만 토큰을 지우고 만료를 알린다. 만료하면 true.
 * 그사이 다시 로그인했으면 새 토큰을 지키고, 이미 토큰이 없으면(로그인하지 않음) 알릴 것도 없다.
 * 알림에는 만료로 넘어간 세대를 붙여, 토큰을 지우는 사이 다른 계정이 로그인했으면 그 계정에는 적용되지 않게 한다.
 */
async function expireTokenSessionIfCurrent(generation: number) {
  if (currentAuthGeneration() !== generation || !(await getStoredTokenSession())) {
    return false;
  }
  if (currentAuthGeneration() !== generation) {
    return false;
  }
  const clearing = clearTokenSession();
  const expiredInto = currentAuthGeneration();
  await clearing;
  notifyAuthSessionExpired(expiredInto);
  return true;
}

function accountChangedError() {
  return createApiError("로그인한 계정이 바뀌어 이 요청을 마치지 않았어요.", 409, "ACCOUNT_CHANGED");
}

function refreshUnavailableError() {
  return createApiError("로그인 상태를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.", 503, "AUTH_REFRESH_UNAVAILABLE");
}

/** 로그인 없이 보내도 되는 쓰기 요청(의견 보내기, 질문 누름 기록). 나머지 쓰기는 토큰이 있어야 보낸다 */
export const LAROOP_DIALOGUE_PATH = "/api/village/laroop/dialogue/today";
const ANONYMOUS_WRITE_PATHS = new Set(["/api/user-feedback", "/api/prompts/daily/click", LAROOP_DIALOGUE_PATH]);

function isWriteMethod(init: RequestInit = {}) {
  return !shouldRetryTransientFailure(init);
}

function requiresSignedInWrite(path: string, init: RequestInit = {}) {
  return isWriteMethod(init) && !ANONYMOUS_WRITE_PATHS.has(path.split("?")[0]);
}

function loginRequiredError() {
  return createApiError("로그인이 끝났어요. 다시 로그인한 뒤 이어서 써 주세요.", 401, "LOGIN_REQUIRED");
}

async function requestTokenRefresh(): Promise<TokenSession | null> {
  const generation = currentAuthGeneration();
  const signal = currentAuthSignal();
  const currentSession = await getStoredTokenSession();
  if (currentAuthGeneration() !== generation) {
    throw accountChangedError();
  }
  if (!currentSession?.refreshToken) {
    await clearTokenSession();
    return null;
  }

  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}/api/auth/token/refresh`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        refreshToken: currentSession.refreshToken
      }),
      signal
    });
  } catch (error) {
    // 계정이 바뀌어 이 세대의 신호가 취소됐다
    if (signal.aborted) {
      throw accountChangedError();
    }
    throw error;
  }

  if (!response.ok) {
    // 갱신 토큰이 거절되면(만료·폐기) 로그인이 끝난 것이다. 서버 오류(5xx)는 만료가 아니라 토큰을 남긴다
    if (response.status === 400 || response.status === 401 || response.status === 403) {
      if (await expireTokenSessionIfCurrent(generation)) {
        refreshExpiredGeneration = generation;
      }
    }
    return null;
  }

  const payload = (await response.json()) as TokenAuthResponse;
  // 갱신을 기다리는 사이 계정이 바뀌었으면 옛 계정의 새 토큰으로 지금 토큰을 덮어쓰지 않는다
  if (currentAuthGeneration() !== generation) {
    return null;
  }
  return writeTokenSession(payload);
}

let refreshPromiseGeneration: number | null = null;
// 토큰 갱신이 거절되어 만료로 끝낸 세대. 그 세대의 요청은 '계정이 바뀜'이 아니라 만료(401)로 끝난다
let refreshExpiredGeneration: number | null = null;

async function refreshTokenSession(): Promise<TokenSession | null> {
  // 같은 세대의 갱신만 함께 기다린다(다른 세대의 갱신은 취소되어 끝난다)
  if (refreshPromise && refreshPromiseGeneration === currentAuthGeneration()) {
    return refreshPromise;
  }

  const generation = currentAuthGeneration();
  const promise = requestTokenRefresh().then((session) => {
    if (!session && currentAuthGeneration() === generation) invalidateHomeReads();
    return session;
  }, (error: unknown) => {
    if (currentAuthGeneration() === generation) invalidateHomeReads();
    throw error;
  }).finally(() => {
    if (refreshPromise === promise) {
      refreshPromise = null;
      refreshPromiseGeneration = null;
    }
  });
  refreshPromise = promise;
  refreshPromiseGeneration = currentAuthGeneration();

  return promise;
}

function shouldRetryTransientFailure(init: RequestInit = {}) {
  const method = (init.method ?? "GET").toUpperCase();
  return method === "GET" || method === "HEAD";
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeNetworkError(error: unknown) {
  if (error instanceof Error && error.name === "AbortError") {
    return new Error("서버 응답이 평소보다 늦어지고 있어요. 잠시 후 다시 시도해 주세요.");
  }

  if (error instanceof TypeError) {
    return new Error("서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.");
  }

  return error;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  authSignal: AbortSignal | undefined,
  onNetworkFailure: () => void
) {
  if (authSignal?.aborted) {
    throw accountChangedError();
  }
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, resolveFetchTimeoutMs(url));
  // 로그인 세대가 바뀌면(계정 전환·로그아웃·만료) 이 요청도 취소한다
  const abortForAuth = () => controller.abort();
  authSignal?.addEventListener("abort", abortForAuth);

  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal
    });
  } catch (error) {
    if (authSignal?.aborted) {
      throw accountChangedError();
    }
    if (controller.signal.aborted || !(error instanceof Error && error.name === "AbortError")) {
      onNetworkFailure();
    }
    throw normalizeNetworkError(error);
  } finally {
    clearTimeout(timeoutId);
    authSignal?.removeEventListener("abort", abortForAuth);
  }
}

function isAccountChangedError(error: unknown) {
  return error instanceof ApiError && error.code === "ACCOUNT_CHANGED";
}

export async function fetchWithRetry(url: string, init: RequestInit, authSignal?: AbortSignal): Promise<Response> {
  const canRetry = shouldRetryTransientFailure(init);

  for (let attempt = 0; ; attempt += 1) {
    const willRetry = canRetry && attempt < RETRY_DELAYS_MS.length;
    try {
      const response = await fetchWithTimeout(url, init, authSignal, () => {
        if (!willRetry) {
          reportNetworkOffline();
        }
      });
      reportNetworkOnline();
      if (willRetry && RETRYABLE_STATUS_CODES.has(response.status)) {
        await delay(RETRY_DELAYS_MS[attempt]);
        continue;
      }

      return response;
    } catch (error) {
      if (isAccountChangedError(error) || !willRetry) {
        throw normalizeNetworkError(error);
      }

      await delay(RETRY_DELAYS_MS[attempt]);
    }
  }
}

/**
 * startGeneration: 이 요청을 시작한 로그인 세대(제출 버튼을 누른 때 등). 보내기 직전(첫 전송과 다시 보내기 모두)과
 * 응답을 받은 뒤 그 세대가 지금 세대인지 확인하고, 다르면 ACCOUNT_CHANGED로 끝낸다. 세대가 바뀌면 이 세대의 취소 신호도
 * 취소되어 기다리던 요청이 끝난다(auth-expiry.ts). 부른 쪽은 그 뒤 기기 저장(초안·이어 쓰기 상태·차수 기록)을 하지 않는다.
 */
export async function apiFetch(
  path: string,
  init: RequestInit = {},
  allowRefresh = true,
  startGeneration = currentAuthGeneration()
): Promise<Response> {
  const url = `${apiBaseUrl}${path}`;
  const ensureSameGeneration = () => {
    if (currentAuthGeneration() !== startGeneration) {
      throw accountChangedError();
    }
  };
  ensureSameGeneration();
  const writing = isWriteMethod(init) && path !== LAROOP_DIALOGUE_PATH;
  if (writing) invalidateHomeReads();
  const authSignal = currentAuthSignal();
  const tokenSession = await getStoredTokenSession();
  ensureSameGeneration();
  const accessToken = tokenSession?.accessToken ?? null;
  const hadAccessToken = Boolean(accessToken);

  if (!hadAccessToken && requiresSignedInWrite(path, init)) {
    // 토큰 없이(만료 뒤, 앱을 다시 연 직후 등) 로그인이 필요한 쓰기를 보내지 않는다
    notifyAuthSessionExpired(currentAuthGeneration());
    throw loginRequiredError();
  }

  // 보내기 직전과 응답을 받은 뒤 모두 시작 세대인지 확인한다
  const send = async (token: string | null) => {
    ensureSameGeneration();
    const headers = new Headers(init.headers);
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
    try {
      const result = await fetchWithRetry(url, { ...init, headers }, authSignal);
      ensureSameGeneration();
      return result;
    } finally {
      // 쓰기 응답을 기다리던 중에 시작된 조회도 다음 읽기에서 재사용하지 않는다.
      if (writing && currentAuthGeneration() === startGeneration) invalidateHomeReads();
    }
  };

  // 같은 세대의 토큰으로 다시 보낸다. 그래도 401이면 그 토큰도 거절된 것이라 만료로 끝낸다
  const resendWith = async (token: string) => {
    const retried = await send(token);
    if (retried.status === 401) {
      await expireTokenSessionIfCurrent(startGeneration);
    }
    return retried;
  };

  const response = await send(accessToken);

  if (response.status !== 401 || !allowRefresh || !hadAccessToken) {
    return response;
  }

  // 같은 로그인 안에서 다른 요청이 토큰만 갱신했으면 지금 토큰으로 한 번 다시 보낸다
  const currentSession = await getStoredTokenSession();
  ensureSameGeneration();
  if (currentSession && currentSession.accessToken !== accessToken) {
    return resendWith(currentSession.accessToken);
  }

  if (tokenSession?.refreshToken) {
    const refreshedSession = await refreshTokenSession();
    if (refreshedSession?.accessToken) {
      return resendWith(refreshedSession.accessToken);
    }
    // 이 갱신이 세션을 만료시켰으면(갱신 거절) 이 요청은 401로 끝난다. 그 밖에 세대가 바뀌었으면 계정이 바뀐 것이다
    if (currentAuthGeneration() !== startGeneration) {
      if (refreshExpiredGeneration === startGeneration) {
        return response;
      }
      throw accountChangedError();
    }
    // 갱신이 서버 오류로 실패해 토큰이 남아 있으면 만료가 아니다. 401(만료)과 구별되게 일시 오류로 알려
    // 부른 쪽(로그인 상태 확인 등)이 토큰을 지우지 않게 하고, 인증 없이 다시 보내지도 않는다
    if (await getStoredTokenSession()) {
      throw refreshUnavailableError();
    }
  }

  // 만료로 끝났다. 인증 없이 다시 보내지 않는다(모바일은 로그인해야 쓸 수 있다)
  return response;
}
