import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const DSN = "https://publickey@o1.ingest.sentry.io/42";
const fetchMock = vi.fn();

// 중복·개수 상한이 모듈 메모리에 있어 테스트마다 새로 읽는다.
async function load(dsn: string) {
  vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", dsn);
  vi.resetModules();
  return import("../../lib/sentry");
}

function sentEnvelope(call = 0) {
  const [url, init] = fetchMock.mock.calls[call];
  const [header, item, payload] = (init.body as string).split("\n");
  return { url, init, header: JSON.parse(header), item: JSON.parse(item), raw: payload, event: JSON.parse(payload) };
}

describe("captureWebException", () => {
  beforeEach(() => {
    fetchMock.mockReset().mockResolvedValue(new Response());
    vi.stubGlobal("fetch", fetchMock);
    window.history.replaceState(null, "", "/register?email=a@example.com&token=secret#frag");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it.each(["", "not a url", "http://key@host/1", "https://host/1", "https://key@host/"])(
    "DSN이 없거나 잘못되면(%s) 보내지 않는다",
    async (dsn) => {
      const { captureWebException } = await load(dsn);
      captureWebException(new Error("boom"));
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );

  it("Envelope 형식으로 보낸다", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_RELEASE", "abc123");
    const { captureWebException } = await load(DSN);
    const error = new TypeError("한글 오류");
    error.stack = [
      "TypeError: 한글 오류",
      "    at save (https://writeloop.kr/_next/static/app.js?dpl=1:10:20)",
      "run@https://writeloop.kr/_next/static/vendor.js:3:4"
    ].join("\n");
    captureWebException(error);

    const { url, init, header, item, raw, event } = sentEnvelope();
    expect(url).toBe("https://o1.ingest.sentry.io/api/42/envelope/?sentry_version=7&sentry_key=publickey");
    expect(init).toMatchObject({ method: "POST", keepalive: true, credentials: "omit", referrerPolicy: "no-referrer" });
    expect(header).toMatchObject({ dsn: DSN, event_id: event.event_id });
    expect(event.event_id).toMatch(/^[0-9a-f]{32}$/);
    expect(item).toMatchObject({ type: "event", length: new TextEncoder().encode(raw).length });
    expect(event).toMatchObject({ environment: "test", release: "abc123", transaction: "/register" });
    expect(event.exception.values[0]).toEqual({
      type: "TypeError",
      value: "한글 오류",
      stacktrace: {
        frames: [
          { function: "run", filename: "https://writeloop.kr/_next/static/vendor.js", lineno: 3, colno: 4 },
          { function: "save", filename: "https://writeloop.kr/_next/static/app.js", lineno: 10, colno: 20 }
        ]
      }
    });
  });

  it("앞뒤 공백이 섞인 DSN도 정규화해서 보낸다", async () => {
    const { captureWebException } = await load(`  ${DSN}  `);
    captureWebException(new Error("trimmed"));

    const { url, header } = sentEnvelope();
    expect(url).toBe("https://o1.ingest.sentry.io/api/42/envelope/?sentry_version=7&sentry_key=publickey");
    expect(header.dsn).toBe(DSN);
  });

  it("이메일·토큰·쿼리스트링·따옴표 안 입력값을 보내지 않는다", async () => {
    const { captureWebException } = await load(DSN);
    captureWebException(
      new Error(
        'user.name+x@example.co.kr Bearer abc.def eyJhbGci.eyJzdWIi.sig 0123456789abcdef0123456789 ' +
          'GET https://api.writeloop.kr/api/x?q=hello /api/y?code=123456 "my diary text"'
      )
    );

    const { init, event } = sentEnvelope();
    for (const secret of ["example.co.kr", "abc.def", "eyJ", "0123456789abcdef", "q=hello", "123456", "diary", "a@example.com", "token=secret", "frag"]) {
      expect(init.body).not.toContain(secret);
    }
    expect(event.exception.values[0].value).toContain("https://api.writeloop.kr/api/x ");
  });

  it("Error가 아닌 값은 내용을 보내지 않는다", async () => {
    const { captureWebException } = await load(DSN);
    captureWebException("learner sentence");

    expect(sentEnvelope().init.body).not.toContain("learner sentence");
  });

  it("같은 오류는 한 번만, 세션당 20건까지 보낸다", async () => {
    const { captureWebException } = await load(DSN);
    const error = new Error("same");
    captureWebException(error);
    captureWebException(error);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    for (let index = 0; index < 30; index += 1) {
      captureWebException(new Error(`different ${index}`));
    }
    expect(fetchMock).toHaveBeenCalledTimes(20);
  });

  it.each([
    ["거절", () => Promise.reject(new Error("offline"))],
    [
      "즉시 예외",
      () => {
        throw new Error("blocked");
      }
    ]
  ])("전송 실패(%s)를 밖으로 던지지 않는다", async (_name, implementation) => {
    fetchMock.mockImplementation(implementation);
    const { captureWebException } = await load(DSN);

    expect(() => captureWebException(new Error("boom"))).not.toThrow();
    await Promise.resolve();
  });
});
