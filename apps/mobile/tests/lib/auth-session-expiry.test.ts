// 모바일 로그인 만료(2026-11-30 검토 지적): 모바일은 로그인해야 쓸 수 있어(게스트 쓰기 없음), 인증이 끝나면
// - 토큰 갱신이 거절되면(만료) 토큰을 지우고 세션에 알린다(세션이 로그인 화면으로 보낸다)
// - 그 뒤 로그인할 때까지 로그인이 필요한 쓰기 요청(피드백 제출, 초안 저장 등)을 인증 없이 보내지 않는다.
//   기기에 예전 guestId가 있어도 서버가 게스트 요청으로 받지 않게 하려는 것이다
// - 네트워크 오류·서버 오류처럼 만료가 아닌 실패로는 토큰을 지우지도, 만료를 알리지도 않는다
// - 로그인 없이 쓰는 요청(의견 보내기)은 그대로 보낸다
// 토큰은 api 모듈 안에 캐시되므로 시험마다 모듈을 새로 불러온다.
type FakeResponse = { ok: boolean; status: number; headers: Headers; json: () => Promise<unknown>; text: () => Promise<string> };

const mockSecureStore = new Map<string, string>();

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async (key: string) => mockSecureStore.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockSecureStore.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockSecureStore.delete(key);
  })
}));

function respond(status: number, body?: unknown): FakeResponse {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "Content-Type": "application/json" }),
    json: async () => JSON.parse(JSON.stringify(body ?? {})),
    text: async () => (body === undefined ? "" : JSON.stringify(body))
  };
}

const fetchMock = jest.fn<Promise<FakeResponse>, [string, RequestInit?]>();
const originalFetch = globalThis.fetch;

beforeAll(() => {
  globalThis.fetch = fetchMock as unknown as typeof fetch;
});
afterAll(() => {
  globalThis.fetch = originalFetch;
});

type Api = typeof import("@/lib/api");

async function withFreshApi(run: (api: Api) => Promise<void>) {
  await jest.isolateModulesAsync(async () => {
    await run(require("@/lib/api"));
  });
}

function storeTokens() {
  mockSecureStore.set("writeloop_access_token", "access-old");
  mockSecureStore.set("writeloop_refresh_token", "refresh-old");
}

function hasTokens() {
  return mockSecureStore.has("writeloop_access_token") && mockSecureStore.has("writeloop_refresh_token");
}

function requestedUrls() {
  return fetchMock.mock.calls.map(([url]) => url);
}

const DRAFT = {
  draftType: "ANSWER" as const,
  selectedDifficulty: "A" as const,
  sessionId: "",
  answer: "I drink coffee.",
  rewrite: "",
  lastSubmittedAnswer: "",
  feedback: null,
  step: "answer" as const
};

beforeEach(() => {
  mockSecureStore.clear();
  fetchMock.mockReset();
});

it("토큰 갱신이 거절되면 토큰을 지우고 만료를 알리며, 그 뒤 피드백 제출은 인증 없이 보내지 않는다(예전 guestId가 있어도)", async () => {
  storeTokens();
  mockSecureStore.set("writeloop_guest_id", "guest-old");
  fetchMock.mockImplementation(async (url) => (url.includes("/api/auth/token/refresh") ? respond(401) : respond(401)));

  await withFreshApi(async (api) => {
    const expired = jest.fn();
    api.onAuthSessionExpired(expired);

    await expect(api.saveWritingDraft("prompt-1", DRAFT)).rejects.toMatchObject({ status: 401 });
    expect(hasTokens()).toBe(false);
    expect(expired).toHaveBeenCalledTimes(1);

    fetchMock.mockClear();
    await expect(
      api.submitFeedback({ promptId: "prompt-1", answer: "I drink coffee.", attemptType: "INITIAL" })
    ).rejects.toMatchObject({ status: 401, code: "LOGIN_REQUIRED" });
    expect(requestedUrls().some((url) => url.includes("/api/feedback"))).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

it("토큰이 없으면(앱을 다시 연 직후 등) 로그인이 필요한 쓰기 요청을 보내지 않는다", async () => {
  await withFreshApi(async (api) => {
    await expect(api.saveWritingDraft("prompt-1", DRAFT)).rejects.toMatchObject({ code: "LOGIN_REQUIRED" });
    await expect(api.completeFeedbackSession("session-1")).rejects.toMatchObject({ code: "LOGIN_REQUIRED" });
    await expect(
      api.createDiaryEntry({ entryDate: "2026-11-30", title: "", content: "Today I walked." } as never)
    ).rejects.toMatchObject({ code: "LOGIN_REQUIRED" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

it("로그인 없이 쓰는 요청(의견 보내기)은 토큰이 없어도 보낸다", async () => {
  fetchMock.mockResolvedValue(respond(200, { id: 1, saved: true }));

  await withFreshApi(async (api) => {
    await api.submitUserFeedback({ message: "좋아요", category: "OTHER" } as never).catch(() => undefined);
    expect(requestedUrls().some((url) => url.includes("/api/user-feedback"))).toBe(true);
  });
});

it("토큰 갱신이 네트워크 오류로 실패하면 토큰을 지우지 않고 만료를 알리지 않는다", async () => {
  storeTokens();
  fetchMock.mockImplementation(async (url) => {
    if (url.includes("/api/auth/token/refresh")) {
      throw new TypeError("Network request failed");
    }
    return respond(401);
  });

  await withFreshApi(async (api) => {
    const expired = jest.fn();
    api.onAuthSessionExpired(expired);

    await expect(api.saveWritingDraft("prompt-1", DRAFT)).rejects.toThrow();
    expect(hasTokens()).toBe(true);
    expect(expired).not.toHaveBeenCalled();
  });
});

it("토큰 갱신이 서버 오류(500)면 토큰을 지우지 않고 만료를 알리지 않으며, 인증 없이 다시 보내지 않는다", async () => {
  storeTokens();
  fetchMock.mockImplementation(async (url) => (url.includes("/api/auth/token/refresh") ? respond(500) : respond(401)));

  await withFreshApi(async (api) => {
    const expired = jest.fn();
    api.onAuthSessionExpired(expired);

    // 갱신 서버의 일시 오류는 만료(401)와 구별해 알린다(검토 지적 2)
    await expect(api.saveWritingDraft("prompt-1", DRAFT)).rejects.toMatchObject({ code: "AUTH_REFRESH_UNAVAILABLE" });
    expect(hasTokens()).toBe(true);
    expect(expired).not.toHaveBeenCalled();
    const draftCalls = fetchMock.mock.calls.filter(([url]) => url.includes("/api/drafts"));
    expect(draftCalls).toHaveLength(1);
  });
});

it("로그인 상태 확인(/api/auth/me)이 401이고 토큰 갱신이 거절되면 만료를 알린다", async () => {
  storeTokens();
  fetchMock.mockImplementation(async () => respond(401));

  await withFreshApi(async (api) => {
    const expired = jest.fn();
    api.onAuthSessionExpired(expired);

    await expect(api.getCurrentUser()).resolves.toBeNull();
    expect(hasTokens()).toBe(false);
    expect(expired).toHaveBeenCalled();
  });
});

// ---------- 다시 검토 지적(2026-11-30) ----------

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const USER = { id: 5, email: "expiry@example.com", displayName: "학습자", admin: false };

it("앱 시작 때 /api/auth/me가 401이고 토큰 갱신이 503이면 만료로 보지 않고 일시 오류로 알리며, 갱신 토큰을 지킨다", async () => {
  storeTokens();
  fetchMock.mockImplementation(async (url) => (url.includes("/api/auth/token/refresh") ? respond(503) : respond(401)));

  await withFreshApi(async (api) => {
    const expired = jest.fn();
    api.onAuthSessionExpired(expired);

    await expect(api.getCurrentUser()).rejects.toMatchObject({ code: "AUTH_REFRESH_UNAVAILABLE" });
    expect(hasTokens()).toBe(true);
    expect(mockSecureStore.get("writeloop_refresh_token")).toBe("refresh-old");
    expect(expired).not.toHaveBeenCalled();
  });
});

it("로그인하지 않은 기기(토큰 없음)에서 /api/auth/me가 401이면 만료를 알리지 않고 로그인 안 함(null)으로 끝낸다", async () => {
  fetchMock.mockResolvedValue(respond(401));

  await withFreshApi(async (api) => {
    const expired = jest.fn();
    api.onAuthSessionExpired(expired);

    await expect(api.getCurrentUser()).resolves.toBeNull();
    expect(expired).not.toHaveBeenCalled();
    expect(requestedUrls().some((url) => url.includes("/api/auth/token/refresh"))).toBe(false);
  });
});

// 2026-11-30 로그인 세대 규칙(사용자 승인)으로 바뀜: 계정이 바뀌는 사이의 결과는 새 토큰으로 다시 묻지 않고 버린다
it("옛 로그인 상태 조회를 보낸 뒤 다시 로그인하면, 늦게 온 401이 새 토큰을 지우지 않고 그 조회는 계정이 바뀌었다고 끝낸다", async () => {
  storeTokens();
  const lateMe = deferred<FakeResponse>();
  let meCalls = 0;
  fetchMock.mockImplementation(async (url, init) => {
    if (url.includes("/api/auth/token/login")) {
      return respond(200, { accessToken: "access-new", refreshToken: "refresh-new", user: USER });
    }
    if (url.includes("/api/auth/token/refresh")) {
      return respond(401);
    }
    if (url.includes("/api/auth/me")) {
      meCalls += 1;
      if (meCalls === 1) {
        return lateMe.promise;
      }
      const auth = new Headers(init?.headers).get("Authorization");
      return auth === "Bearer access-new" ? respond(200, USER) : respond(401);
    }
    return respond(404);
  });

  await withFreshApi(async (api) => {
    const expired = jest.fn();
    api.onAuthSessionExpired(expired);

    const oldCheck = api.getCurrentUser();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await api.login({ email: "expiry@example.com", password: "pw" });
    lateMe.resolve(respond(401));

    await expect(oldCheck).rejects.toMatchObject({ code: "ACCOUNT_CHANGED" });
    expect(meCalls).toBe(1);
    expect(mockSecureStore.get("writeloop_access_token")).toBe("access-new");
    expect(mockSecureStore.get("writeloop_refresh_token")).toBe("refresh-new");
    expect(expired).not.toHaveBeenCalled();
  });
});

it("옛 갱신 토큰의 갱신이 늦게 거절돼도, 그사이 새로 로그인했으면 새 토큰을 지우지 않고 만료를 알리지 않는다", async () => {
  storeTokens();
  const lateRefresh = deferred<FakeResponse>();
  fetchMock.mockImplementation(async (url) => {
    if (url.includes("/api/auth/token/login")) {
      return respond(200, { accessToken: "access-new", refreshToken: "refresh-new", user: USER });
    }
    if (url.includes("/api/auth/token/refresh")) {
      return lateRefresh.promise;
    }
    return respond(401);
  });

  await withFreshApi(async (api) => {
    const expired = jest.fn();
    api.onAuthSessionExpired(expired);

    const oldSave = api.saveWritingDraft("prompt-1", DRAFT).catch((error: unknown) => error);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await api.login({ email: "expiry@example.com", password: "pw" });
    lateRefresh.resolve(respond(401));
    await oldSave;

    expect(mockSecureStore.get("writeloop_access_token")).toBe("access-new");
    expect(mockSecureStore.get("writeloop_refresh_token")).toBe("refresh-new");
    expect(expired).not.toHaveBeenCalled();
  });
});

// ---------- 로그인 세대(2026-11-30 사용자 승인: 요청을 기다리는 사이 로그인 계정이 바뀌면 그 결과를 버린다) ----------

function loginResponder(extra: (url: string, init?: RequestInit) => Promise<FakeResponse>) {
  return async (url: string, init?: RequestInit) => {
    if (url.includes("/api/auth/token/login")) {
      return respond(200, { accessToken: "access-new", refreshToken: "refresh-new", user: USER });
    }
    return extra(url, init);
  };
}

function callsWithToken(token: string) {
  return fetchMock.mock.calls.filter(([, init]) => new Headers(init?.headers).get("Authorization") === `Bearer ${token}`);
}

it("A의 초안 저장을 기다리는 사이 B가 로그인하면, 늦게 온 401 뒤 A의 글을 B의 토큰으로 다시 보내지 않고 계정이 바뀌었다고 끝낸다", async () => {
  storeTokens();
  const lateSave = deferred<FakeResponse>();
  fetchMock.mockImplementation(
    loginResponder(async (url) => (url.includes("/api/drafts") ? lateSave.promise : respond(401)))
  );

  await withFreshApi(async (api) => {
    const expired = jest.fn();
    api.onAuthSessionExpired(expired);

    const save = api.saveWritingDraft("prompt-1", DRAFT).catch((error: unknown) => error);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await api.login({ email: "b@example.com", password: "pw" });
    lateSave.resolve(respond(401));

    await expect(save).resolves.toMatchObject({ code: "ACCOUNT_CHANGED" });
    expect(callsWithToken("access-new").filter(([url]) => url.includes("/api/drafts"))).toHaveLength(0);
    expect(mockSecureStore.get("writeloop_access_token")).toBe("access-new");
    expect(expired).not.toHaveBeenCalled();
  });
});

it("A의 토큰 갱신이 B 로그인 뒤 늦게 성공해도 B의 토큰을 덮어쓰지 않는다", async () => {
  storeTokens();
  const lateRefresh = deferred<FakeResponse>();
  fetchMock.mockImplementation(
    loginResponder(async (url) => (url.includes("/api/auth/token/refresh") ? lateRefresh.promise : respond(401)))
  );

  await withFreshApi(async (api) => {
    const save = api.saveWritingDraft("prompt-1", DRAFT).catch((error: unknown) => error);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await api.login({ email: "b@example.com", password: "pw" });
    lateRefresh.resolve(respond(200, { accessToken: "access-a2", refreshToken: "refresh-a2", user: USER }));

    await expect(save).resolves.toMatchObject({ code: "ACCOUNT_CHANGED" });
    expect(mockSecureStore.get("writeloop_access_token")).toBe("access-new");
    expect(mockSecureStore.get("writeloop_refresh_token")).toBe("refresh-new");
    expect(callsWithToken("access-a2")).toHaveLength(0);
  });
});

it("갱신한 토큰으로 다시 물은 로그인 상태 확인도 401이면 그 토큰을 지우고 만료를 알린다", async () => {
  storeTokens();
  fetchMock.mockImplementation(async (url) =>
    url.includes("/api/auth/token/refresh")
      ? respond(200, { accessToken: "access-a2", refreshToken: "refresh-a2", user: USER })
      : respond(401)
  );

  await withFreshApi(async (api) => {
    const expired = jest.fn();
    api.onAuthSessionExpired(expired);

    await expect(api.getCurrentUser()).resolves.toBeNull();
    expect(callsWithToken("access-a2").some(([url]) => url.includes("/api/auth/me"))).toBe(true);
    expect(hasTokens()).toBe(false);
    expect(expired).toHaveBeenCalledTimes(1);
  });
});

it("같은 로그인 안에서 다른 요청이 토큰만 갱신했으면 지금 토큰으로 한 번 다시 보낸다", async () => {
  storeTokens();
  const lateSave = deferred<FakeResponse>();
  let draftCalls = 0;
  fetchMock.mockImplementation(async (url, init) => {
    if (url.includes("/api/drafts")) {
      draftCalls += 1;
      if (draftCalls === 1) {
        return lateSave.promise;
      }
      return new Headers(init?.headers).get("Authorization") === "Bearer access-a2"
        ? respond(200, { promptId: "prompt-1", updatedAt: "2026-11-30T00:00:00Z", ...DRAFT })
        : respond(401);
    }
    if (url.includes("/api/auth/token/refresh")) {
      return respond(200, { accessToken: "access-a2", refreshToken: "refresh-a2", user: USER });
    }
    if (url.includes("/api/auth/me")) {
      return new Headers(init?.headers).get("Authorization") === "Bearer access-a2" ? respond(200, USER) : respond(401);
    }
    return respond(404);
  });

  await withFreshApi(async (api) => {
    const save = api.saveWritingDraft("prompt-1", DRAFT);
    await new Promise((resolve) => setTimeout(resolve, 0));
    // 다른 요청(로그인 상태 확인)이 같은 로그인의 토큰을 갱신했다
    await expect(api.getCurrentUser()).resolves.toEqual(USER);
    lateSave.resolve(respond(401));

    await expect(save).resolves.toMatchObject({ promptId: "prompt-1" });
    expect(callsWithToken("access-a2").filter(([url]) => url.includes("/api/drafts"))).toHaveLength(1);
  });
});

// ---------- 로그인 세대 취소 신호(2026-11-30 사용자 승인: 계정이 바뀔 때 진행 중인 요청을 모두 취소) ----------

/** 진짜 fetch처럼 취소 신호를 받으면 AbortError로 끝나는 응답 대기 */
function abortable(init: RequestInit | undefined, pending: Promise<FakeResponse>) {
  return new Promise<FakeResponse>((resolve, reject) => {
    const signal = init?.signal;
    if (signal?.aborted) {
      reject(Object.assign(new Error("Aborted"), { name: "AbortError" }));
      return;
    }
    signal?.addEventListener("abort", () => reject(Object.assign(new Error("Aborted"), { name: "AbortError" })));
    pending.then(resolve, reject);
  });
}

describe("인증 요청 시간 제한", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it("15초가 지나면 대기 중인 갱신을 취소하고 같은 세대의 다음 요청에서 다시 갱신한다", async () => {
    storeTokens();
    fetchMock
      .mockResolvedValueOnce(respond(401))
      .mockImplementationOnce((_, init) => abortable(init, deferred<FakeResponse>().promise))
      .mockResolvedValueOnce(respond(401))
      .mockResolvedValueOnce(respond(200, { accessToken: "access-new", refreshToken: "refresh-new" }))
      .mockResolvedValueOnce(respond(200, USER));

    await withFreshApi(async (api) => {
      const expired = jest.fn();
      api.onAuthSessionExpired(expired);
      const first = expect(api.getCurrentUser()).rejects.toThrow("서버 응답이 평소보다 늦어지고 있어요");
      await jest.advanceTimersByTimeAsync(14999);
      const [url, init] = fetchMock.mock.calls[1];
      expect(url).toContain("/api/auth/token/refresh");
      expect(init?.signal?.aborted).toBe(false);
      await jest.advanceTimersByTimeAsync(1);
      await first;
      expect(init?.signal?.aborted).toBe(true);
      expect(mockSecureStore.get("writeloop_refresh_token")).toBe("refresh-old");
      expect(expired).not.toHaveBeenCalled();

      await expect(api.getCurrentUser()).resolves.toEqual(USER);
      expect(requestedUrls().filter((url) => url.includes("/api/auth/token/refresh"))).toHaveLength(2);
      expect(mockSecureStore.get("writeloop_refresh_token")).toBe("refresh-new");
      expect(callsWithToken("access-new")).toHaveLength(1);
      expect(jest.getTimerCount()).toBe(0);
    });
  });

  it("갱신 응답의 본문만 멈춰도 15초 뒤 대기가 끝나고 늦게 온 토큰은 저장하지 않는다", async () => {
    storeTokens();
    const body = deferred<unknown>();
    fetchMock.mockResolvedValueOnce(respond(401)).mockResolvedValueOnce({ ...respond(200), json: () => body.promise });
    await withFreshApi(async (api) => {
      const first = expect(api.getCurrentUser()).rejects.toThrow("서버 응답이 평소보다 늦어지고 있어요");
      await jest.advanceTimersByTimeAsync(15000);
      await first;
      body.resolve({ accessToken: "late", refreshToken: "late" });
      await jest.advanceTimersByTimeAsync(0);
      expect(mockSecureStore.get("writeloop_refresh_token")).toBe("refresh-old");
    });
  });

  it("로그인은 기본 8초 뒤 한 번만 취소하고 토큰을 저장하지 않는다", async () => {
    // 네이티브 요청이 취소 신호를 무시해도 로그인 화면의 대기가 끝나야 한다.
    fetchMock.mockReturnValue(deferred<FakeResponse>().promise);
    await withFreshApi(async (api) => {
      const request = { email: USER.email, password: "pw" };
      const login = expect(api.login(request)).rejects.toThrow("서버 응답이 평소보다 늦어지고 있어요");
      await jest.advanceTimersByTimeAsync(7999);
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toContain("/api/auth/token/login");
      expect(init).toMatchObject({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request)
      });
      expect(init?.signal?.aborted).toBe(false);
      await jest.advanceTimersByTimeAsync(1);
      await login;
      expect(init?.signal?.aborted).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(mockSecureStore.size).toBe(0);
      expect(jest.getTimerCount()).toBe(0);
    });
  });
});

it("A의 요청 둘 중 하나가 먼저 세션을 만료시키고 B가 로그인해도, 늦게 온 다른 요청의 401 뒤 A의 초안을 B의 토큰으로 보내지 않는다", async () => {
  storeTokens();
  const lateSave = deferred<FakeResponse>();
  let draftCalls = 0;
  fetchMock.mockImplementation(async (url, init) => {
    if (url.includes("/api/auth/token/login")) {
      return respond(200, { accessToken: "access-new", refreshToken: "refresh-new", user: USER });
    }
    if (url.includes("/api/auth/token/refresh")) {
      return respond(401);
    }
    if (url.includes("/api/drafts")) {
      draftCalls += 1;
      return draftCalls === 1 ? abortable(init, lateSave.promise) : respond(401);
    }
    return respond(401);
  });

  await withFreshApi(async (api) => {
    // 순서: 늦은 저장(Y) 시작 → 다른 저장(X)이 401·갱신 거절로 세션 만료 → B 로그인 → Y의 401 도착
    const late = api.saveWritingDraft("prompt-1", DRAFT).catch((error: unknown) => error);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await api.saveWritingDraft("prompt-1", DRAFT).catch(() => undefined);
    expect(hasTokens()).toBe(false);
    await api.login({ email: "b@example.com", password: "pw" });
    lateSave.resolve(respond(401));

    await expect(late).resolves.toMatchObject({ code: "ACCOUNT_CHANGED" });
    expect(callsWithToken("access-new").filter(([url]) => url.includes("/api/drafts"))).toHaveLength(0);
    expect(mockSecureStore.get("writeloop_access_token")).toBe("access-new");
  });
});

it("피드백 제출이 기기의 게스트 ID를 읽는 사이 B가 로그인하면 A의 답을 B의 토큰으로 제출하지 않는다", async () => {
  storeTokens();
  const SecureStore = jest.requireMock("expo-secure-store");
  const guestIdRead = deferred<string | null>();
  const defaultGet = SecureStore.getItemAsync.getMockImplementation();
  SecureStore.getItemAsync.mockImplementation(async (key: string) =>
    key === "writeloop_guest_id" ? guestIdRead.promise : mockSecureStore.get(key) ?? null
  );
  fetchMock.mockImplementation(async (url) =>
    url.includes("/api/auth/token/login")
      ? respond(200, { accessToken: "access-new", refreshToken: "refresh-new", user: USER })
      : respond(200, {})
  );

  try {
    await withFreshApi(async (api) => {
      const submit = api
        .submitFeedback({ promptId: "prompt-1", answer: "A의 첫 답", attemptType: "INITIAL" })
        .catch((error: unknown) => error);
      await new Promise((resolve) => setTimeout(resolve, 0));
      await api.login({ email: "b@example.com", password: "pw" });
      guestIdRead.resolve("guest-old");

      await expect(submit).resolves.toMatchObject({ code: "ACCOUNT_CHANGED" });
      expect(requestedUrls().some((url) => url.includes("/api/feedback"))).toBe(false);
    });
  } finally {
    SecureStore.getItemAsync.mockImplementation(defaultGet);
  }
});

it("기록 한 건을 로그인 토큰으로 조회하고 차수의 해석과 지난 미션 결과를 보존한다", async () => {
  storeTokens();
  const mission = { status: "RESOLVED", message: "이유를 덧붙였어요." };
  const snapshot = { answerKo: "산책했어요.", previousMissionResult: mission };
  fetchMock.mockResolvedValueOnce(respond(200, {
    sessionId: "study/1", attempts: [{ attemptNo: 2, visibleFeedback: snapshot }]
  }));
  await withFreshApi(async (api) => {
    const session = await api.getAnswerHistorySession("study/1");
    expect(session?.attempts[0].visibleFeedback).toMatchObject(snapshot);
    const [url, init] = fetchMock.mock.calls[0];
    expect(new URL(url).pathname).toBe("/api/history/sessions/study%2F1");
    expect(init?.method ?? "GET").toBe("GET");
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer access-old");
  });
});

it.each([401, 404])("기록 한 건을 볼 수 없으면(%i) null을 돌려준다", async (status) => {
  fetchMock.mockResolvedValueOnce(respond(status));
  await withFreshApi(async (api) => {
    await expect(api.getAnswerHistorySession("gone")).resolves.toBeNull();
  });
});
