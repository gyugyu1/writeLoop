const PRODUCTION_ADMIN_HOST = "admin.writeloop.kr";
const PRODUCTION_API_BASE = "https://api.writeloop.kr";
const TIMEOUT_MS = 20_000;

/** 빌드 변수가 우선이고, 없으면 운영 호스트에서는 API 도메인, 그 밖에는 같은 오리진(/api)을 쓴다. */
export function resolveApiBase(configured: string | undefined, hostname: string): string {
  if (configured) return configured.replace(/\/+$/, "");
  return hostname === PRODUCTION_ADMIN_HOST ? PRODUCTION_API_BASE : "";
}

const API_BASE = resolveApiBase(import.meta.env.VITE_API_BASE_URL, window.location.hostname);

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

let unauthorizedHandler: (() => void) | null = null;

/** 로그인이 풀렸을 때(401) 부를 함수. 인증 상태를 가진 쪽이 등록한다. */
export function onUnauthorized(handler: () => void) {
  unauthorizedHandler = handler;
  return () => {
    if (unauthorizedHandler === handler) unauthorizedHandler = null;
  };
}

type Query = Record<string, string | number | boolean | null | undefined>;

export function withQuery(path: string, query: Query): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `${path}?${text}` : path;
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  /** 로그인 요청처럼 401이 화면 안에서 처리돼야 할 때 true */
  keepSessionOn401?: boolean;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, keepSessionOn401 = false } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(API_BASE + path, {
      method,
      credentials: "include",
      cache: "no-store",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal
    });

    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as { message?: string; code?: string } | null;
      if (response.status === 401 && !keepSessionOn401) unauthorizedHandler?.();
      throw new ApiError(
        payload?.message ?? `요청을 처리하지 못했어요. (HTTP ${response.status})`,
        response.status,
        payload?.code
      );
    }

    const text = response.status === 204 ? "" : await response.text();
    return (text ? JSON.parse(text) : undefined) as T;
  } catch (error) {
    if (controller.signal.aborted) {
      throw new ApiError("요청 시간이 초과됐어요. 다시 시도해 주세요.", 408, "REQUEST_TIMEOUT");
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
