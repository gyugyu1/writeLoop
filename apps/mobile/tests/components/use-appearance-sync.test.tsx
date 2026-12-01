// 홈 외모 맞추기(components/home/use-appearance-sync): 홈이 보일 때 서버 외모를 플레이어에 입히고, 처음 고르기가 필요하면
// 고르기 화면을 연다. 손님이면 기본 외모로 돌리고, 계정이 바뀐 뒤 늦게 온 앞 계정 응답은 버린다.
import { render, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { Text } from "react-native";
import { useAppearanceSync } from "@/components/home/use-appearance-sync";
import { getAppearance } from "@/lib/api";
import { currentPlayerAppearance, DEFAULT_APPEARANCE, setPlayerAppearance } from "@/lib/lobby3d/appearance";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("@/lib/api", () => ({ getAppearance: jest.fn() }));
// 화면 묶음 없이 돌리므로 '보일 때' 효과를 그릴 때 한 번 부르는 효과로 둔다
jest.mock("@react-navigation/native", () => {
  const { useEffect } = jest.requireActual("react");
  return { useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]) };
});

function Probe({ userId }: { userId: string | number | null }) {
  useAppearanceSync(userId);
  return <Text>home</Text>;
}

beforeEach(() => {
  jest.mocked(getAppearance).mockReset();
  jest.mocked(router.push).mockReset();
  setPlayerAppearance(null);
});

describe("홈 외모 맞추기", () => {
  it("로그인했으면 서버 외모를 입히고, 처음 고르기가 필요하면 고르기 화면을 연다", async () => {
    const look = { ...DEFAULT_APPEARANCE, hair: "bob" };
    jest.mocked(getAppearance).mockResolvedValue({ look, owned: [], needsFirstPick: true });
    await render(<Probe userId={7} />);
    await waitFor(() => expect(currentPlayerAppearance()).toEqual(look));
    expect(router.push).toHaveBeenCalledWith("/appearance-setup");
  });

  it("이미 골랐으면 외모만 입히고 고르기 화면은 열지 않는다", async () => {
    jest.mocked(getAppearance).mockResolvedValue({ look: DEFAULT_APPEARANCE, owned: [], needsFirstPick: false });
    await render(<Probe userId={7} />);
    await waitFor(() => expect(currentPlayerAppearance()).toEqual(DEFAULT_APPEARANCE));
    expect(router.push).not.toHaveBeenCalled();
  });

  it("손님이면 부르지 않고 기본 외모로 돌린다", async () => {
    setPlayerAppearance({ hair: "bob" });
    await render(<Probe userId={null} />);
    expect(getAppearance).not.toHaveBeenCalled();
    expect(currentPlayerAppearance()).toBeNull();
  });

  it("계정이 바뀐 뒤 늦게 온 앞 계정 응답은 버린다", async () => {
    let resolveFirst: (value: unknown) => void = () => undefined;
    jest.mocked(getAppearance)
      .mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)) as never)
      .mockResolvedValueOnce({ look: { ...DEFAULT_APPEARANCE, hair: "crop" }, owned: [], needsFirstPick: false });
    const view = await render(<Probe userId={1} />);
    await view.rerender(<Probe userId={2} />);
    await waitFor(() => expect(currentPlayerAppearance()).toMatchObject({ hair: "crop" }));
    resolveFirst({ look: { ...DEFAULT_APPEARANCE, hair: "bob" }, owned: [], needsFirstPick: true });
    await new Promise((r) => setTimeout(r, 0));
    expect(currentPlayerAppearance()).toMatchObject({ hair: "crop" });
    expect(router.push).not.toHaveBeenCalled();
  });

  it("불러오기가 실패해도 지금 외모 그대로다", async () => {
    setPlayerAppearance({ hair: "bob" });
    jest.mocked(getAppearance).mockRejectedValue(new Error("offline"));
    await render(<Probe userId={7} />);
    await new Promise((r) => setTimeout(r, 0));
    expect(currentPlayerAppearance()).toEqual({ hair: "bob" });
  });

  it("홈을 떠난(포커스를 잃었거나 사라진) 뒤 늦게 온 응답으로는 외모를 입히지도, 고르기 화면을 열지도 않는다", async () => {
    let resolve: (value: unknown) => void = () => undefined;
    jest.mocked(getAppearance).mockImplementationOnce(() => new Promise((r) => (resolve = r)) as never);
    const view = await render(<Probe userId={7} />);
    await view.unmount();
    resolve({ look: { ...DEFAULT_APPEARANCE, hair: "bob" }, owned: [], needsFirstPick: true });
    await new Promise((r) => setTimeout(r, 0));
    expect(currentPlayerAppearance()).toBeNull();
    expect(router.push).not.toHaveBeenCalled();
  });
});
