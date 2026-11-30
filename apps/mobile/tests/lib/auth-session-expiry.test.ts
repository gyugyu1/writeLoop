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

    await expect(api.saveWritingDraft("prompt-1", DRAFT)).rejects.toMatchObject({ status: 401 });
    expect(hasTokens()).toBe(true);
    expect(expired).not.toHaveBeenCalled();
    const draftCalls = fetchMock.mock.calls.filter(([url]) => url.includes("/api/drafts"));
    expect(draftCalls).toHaveLength(1);
  });
});

it("로그인 상태 확인(/api/auth/me)이 401이면 만료를 알린다", async () => {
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
