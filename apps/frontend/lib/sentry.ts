// 외부 패키지 없이 Sentry Envelope API로 브라우저 오류만 보낸다.
// ADR-0018: 요청 본문·쿼리스트링·이메일·토큰은 보내지 않는다.

const MAX_EVENTS_PER_SESSION = 20;
const MAX_MESSAGE_LENGTH = 300;
const MAX_FRAMES = 30;

const sentKeys = new Set<string>();

type SentryTarget = { dsn: string; envelopeUrl: string };

type StackFrame = { function?: string; filename: string; lineno: number; colno: number };

function parseDsn(rawDsn: string): SentryTarget | null {
  try {
    const dsn = rawDsn.trim();
    const url = new URL(dsn);
    const projectId = url.pathname.slice(1);
    if (url.protocol !== "https:" || !url.username || !/^\d+$/.test(projectId)) {
      return null;
    }
    const query = `sentry_version=7&sentry_key=${encodeURIComponent(url.username)}`;
    return { dsn, envelopeUrl: `https://${url.host}/api/${projectId}/envelope/?${query}` };
  } catch {
    return null;
  }
}

export function scrubText(value: string): string {
  return (
    value
      // 주소의 쿼리스트링과 해시
      .replace(/(https?:\/\/[^\s?#"'()]+|\/[^\s?#"'()]*)[?#][^\s"'()]*?(?=(?::\d+){0,2}(?:[\s"'()]|$))/g, "$1")
      .replace(/[^\s"'<>()]+(?:@|%40)[^\s"'<>()]+\.[A-Za-z]{2,}/g, "[email]")
      .replace(/\bBearer\s+\S+/gi, "Bearer [token]")
      .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]*/g, "[token]")
      .replace(/\b(?=[A-Za-z_-]*\d)[\w-]{24,}\b/g, "[token]")
      // 파서 오류는 입력값 일부를 큰따옴표로 옮겨 적는다
      .replace(/"[^"]*"/g, '"[filtered]"')
  );
}

function parseStack(stack: string | undefined): StackFrame[] {
  const frames: StackFrame[] = [];
  for (const line of (stack ?? "").split("\n")) {
    // Chrome: "at fn (url:1:2)", Firefox·Safari: "fn@url:1:2". 그 밖의 줄(오류 메시지)은 버린다.
    const match =
      /^\s*at (?:(.+?) \()?((?:https?|webpack-internal|file):[^\s)]+|\/[^\s)]+):(\d+):(\d+)\)?\s*$/.exec(line) ??
      /^([^@\s]*)@((?:https?|webpack-internal|file):\S+):(\d+):(\d+)\s*$/.exec(line);
    if (!match) {
      continue;
    }
    frames.push({
      ...(match[1] ? { function: scrubText(match[1]) } : {}),
      filename: match[2].split(/[?#]/, 1)[0],
      lineno: Number(match[3]),
      colno: Number(match[4])
    });
  }
  // Sentry는 오래된 호출부터 받는다.
  return frames.slice(0, MAX_FRAMES).reverse();
}

function createEventId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function captureWebException(error: unknown): void {
  try {
    const target = parseDsn(process.env.NEXT_PUBLIC_SENTRY_DSN ?? "");
    if (!target || typeof window === "undefined" || sentKeys.size >= MAX_EVENTS_PER_SESSION) {
      return;
    }

    // Error가 아닌 값은 무엇이 담겼는지 알 수 없어 타입만 남긴다.
    const isError = error instanceof Error;
    const type = isError ? scrubText(error.name || "Error") : "NonError";
    const value = isError
      ? scrubText(String(error.message)).slice(0, MAX_MESSAGE_LENGTH)
      : `Non-Error value thrown (${error === null ? "null" : typeof error})`;
    const frames = isError ? parseStack(error.stack) : [];
    const top = frames[frames.length - 1];
    const key = `${type}|${value}|${top ? `${top.filename}:${top.lineno}:${top.colno}` : ""}`;
    if (sentKeys.has(key)) {
      return;
    }
    sentKeys.add(key);

    const pathname = scrubText(window.location.pathname);
    const eventId = createEventId();
    const release = process.env.NEXT_PUBLIC_SENTRY_RELEASE;
    const payload = JSON.stringify({
      event_id: eventId,
      timestamp: Date.now() / 1000,
      platform: "javascript",
      level: "error",
      environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT || process.env.NODE_ENV,
      ...(release ? { release } : {}),
      transaction: pathname,
      tags: { pathname },
      // Sentry가 접속 IP를 사용자 정보로 채우지 않게 한다.
      sdk: { name: "writeloop.web", version: "1.0.0", settings: { infer_ip: "never" } },
      exception: {
        values: [{ type, value, ...(frames.length ? { stacktrace: { frames } } : {}) }]
      }
    });
    const body = [
      JSON.stringify({ event_id: eventId, sent_at: new Date().toISOString(), dsn: target.dsn }),
      JSON.stringify({
        type: "event",
        length: new TextEncoder().encode(payload).length,
        content_type: "application/json"
      }),
      payload
    ].join("\n");

    void fetch(target.envelopeUrl, {
      method: "POST",
      body,
      keepalive: true,
      credentials: "omit",
      referrerPolicy: "no-referrer"
    }).catch(() => {});
  } catch {
    // 오류 보고가 화면을 깨뜨리면 안 된다.
  }
}
