// 세션 확인(refreshSession)이 실패하면 홈 조회 캐시를 비워, 이어서 읽는 홈 정보가 5초 전 값에 머물지 않게 한다.
// 계정은 그대로(같은 사용자·같은 로그인 세대)라 setHomeReadUser로는 비워지지 않고 session.tsx의 catch가 비운다.
import { act, render } from "@testing-library/react-native";
import { getCurrentUser } from "@/lib/api";
import { readForHome } from "@/lib/api/home-read-cache";
import { SessionProvider, useSession } from "@/lib/session";
import type { AuthUser } from "@/lib/types";

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(() => Promise.resolve(null)),
  setItemAsync: jest.fn(() => Promise.resolve()),
  deleteItemAsync: jest.fn(() => Promise.resolve())
}));
jest.mock("@/lib/lobby3d/layout-storage", () => ({ forgetRememberedLayouts: jest.fn(() => Promise.resolve()) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getCurrentUser: jest.fn()
}));

const user: AuthUser = { id: 1, email: "user@example.com", displayName: "사용자", admin: false };
let refresh!: ReturnType<typeof useSession>["refreshSession"];

function Capture() {
  refresh = useSession().refreshSession;
  return null;
}

async function settle() {
  for (let index = 0; index < 5; index += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

it("세션 확인이 실패하면 홈 조회 캐시를 비워 다음 조회가 새로 읽는다", async () => {
  jest.mocked(getCurrentUser).mockResolvedValue(user);
  await render(
    <SessionProvider>
      <Capture />
    </SessionProvider>
  );
  await settle();

  const load = jest.fn().mockResolvedValueOnce("첫 값").mockResolvedValueOnce("새 값");
  await expect(readForHome("probe", load)).resolves.toBe("첫 값");
  await expect(readForHome("probe", load)).resolves.toBe("첫 값");
  expect(load).toHaveBeenCalledTimes(1);

  jest.mocked(getCurrentUser).mockRejectedValue(new Error("network"));
  await act(async () => {
    await expect(refresh()).resolves.toEqual(user);
  });

  await expect(readForHome("probe", load)).resolves.toBe("새 값");
  expect(load).toHaveBeenCalledTimes(2);
});
