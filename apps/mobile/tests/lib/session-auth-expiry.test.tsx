// 로그인 만료를 모바일 세션 상태에 반영한다(2026-11-30 검토 지적): api가 만료를 알리면 세션의 사용자를 비워
// 쓰기 화면의 로그인 문이 로그인 화면으로 보내게 한다. 서버 로그아웃·기기 정리(이어 쓰기 상태 등)는 하지 않아
// 같은 계정으로 다시 로그인하면 쓰던 것을 이어 간다. 만료가 아닌 실패(네트워크)로는 사용자를 비우지 않는다.
import { act, render, renderHook, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { getCurrentUser, logout } from "@/lib/api";
import { advanceAuthGeneration, currentAuthGeneration, notifyAuthSessionExpired } from "@/lib/auth-expiry";
import { getPracticeFeedbackState, savePracticeFeedbackState } from "@/lib/practice-feedback-state";
import { SessionProvider, useSession } from "@/lib/session";
import { getActiveStorageOwnerScope } from "@/lib/storage-owner";
import type { AuthUser, Feedback } from "@/lib/types";

jest.mock("@/lib/api", () => ({
  getCurrentUser: jest.fn(),
  login: jest.fn(),
  loginWithApple: jest.fn(),
  loginWithSocial: jest.fn(),
  logout: jest.fn()
}));
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(() => Promise.resolve(null)),
  setItemAsync: jest.fn(() => Promise.resolve()),
  deleteItemAsync: jest.fn(() => Promise.resolve())
}));
jest.mock("@/lib/lobby3d/layout-storage", () => ({ forgetRememberedLayouts: jest.fn(() => Promise.resolve()) }));

const user: AuthUser = { id: 5, email: "expiry@example.com", displayName: "학습자", admin: false };

function Probe() {
  const { currentUser, isHydrating } = useSession();
  return <Text testID="probe">{isHydrating ? "hydrating" : currentUser ? `user:${currentUser.id}` : "signed-out"}</Text>;
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

beforeEach(() => {
  jest.mocked(getCurrentUser).mockReset().mockResolvedValue(user);
  jest.mocked(logout).mockReset();
});

it("서버 로그아웃을 기다리는 중에 세션을 다시 확인해도 앞 계정을 저장소 주인으로 되돌리지 않는다", async () => {
  let finishLogout!: () => void;
  jest.mocked(logout).mockReturnValueOnce(new Promise((resolve) => { finishLogout = resolve; }));
  const { result } = await renderHook(useSession, { wrapper: SessionProvider });
  expect(result.current.currentUser).toEqual(user);

  await act(async () => {
    const signedOut = result.current.signOut();
    try {
      await result.current.refreshSession();
      expect(await getActiveStorageOwnerScope()).toBe("guest");
    } finally {
      finishLogout();
      await signedOut;
    }
  });
});

it("api가 로그인 만료를 알리면 세션의 사용자를 비우고, 서버 로그아웃과 이어 쓰기 상태 정리는 하지 않는다", async () => {
  const feedback = { promptId: "prompt-1", sessionId: "s-1", attemptNo: 1 } as Feedback;
  await render(
    <SessionProvider>
      <Probe />
    </SessionProvider>
  );
  await flush();
  expect(screen.getByTestId("probe")).toHaveTextContent("user:5");
  savePracticeFeedbackState({
    difficulty: "A",
    prompt: { id: "prompt-1", topic: "", topicCategory: "", topicDetail: "", difficulty: "A", questionEn: "Q", questionKo: "질문", tip: "" },
    answer: "I drink coffee.",
    feedback
  });

  await act(async () => {
    // api가 토큰을 지우며 세대를 올린 뒤, 넘어간 세대를 붙여 알린다
    advanceAuthGeneration();
    notifyAuthSessionExpired(currentAuthGeneration());
  });

  expect(screen.getByTestId("probe")).toHaveTextContent("signed-out");
  expect(logout).not.toHaveBeenCalled();
  expect(getPracticeFeedbackState("A", "prompt-1")?.answer).toBe("I drink coffee.");
  // 화면을 떠나며 저장하는 기기 초안이 그 계정 것으로 남게 주인 범위는 바꾸지 않는다
  expect(await getActiveStorageOwnerScope()).toBe("user:5");
  // 다음에 앱을 열면 로그인 화면부터 보이게 기기에 기억한 사용자는 지운다
  expect(jest.requireMock("expo-secure-store").deleteItemAsync).toHaveBeenCalledWith("writeloop_session_user");
});

it("로그인 상태 확인이 네트워크 오류로 실패하면 사용자를 비우지 않는다", async () => {
  jest.mocked(getCurrentUser).mockRejectedValue(new Error("서버에 연결하지 못했어요."));
  // 기기에 남은 사용자로 시작한다
  const SecureStore = jest.requireMock("expo-secure-store");
  SecureStore.getItemAsync.mockImplementation(async (key: string) =>
    key === "writeloop_session_user" ? JSON.stringify(user) : null
  );
  await render(
    <SessionProvider>
      <Probe />
    </SessionProvider>
  );
  await flush();

  expect(screen.getByTestId("probe")).toHaveTextContent("user:5");
});
