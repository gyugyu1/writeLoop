import { act, fireEvent, render, screen } from "@testing-library/react-native";
import OfflineBanner from "@/components/offline-banner";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { reportNetworkOffline, reportNetworkOnline, resetNetworkStatusForTest } from "@/lib/network-status";

jest.mock("@/lib/env", () => ({ apiBaseUrl: "https://api.example.test" }));
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

const message = "인터넷 연결이 끊어졌어요 · 작성 내용은 기기에 보관돼요";

test("본문 위에 상태 표시줄을 피해 뜨고 버튼의 터치 영역은 48dp 이상이다", async () => {
  jest.mocked(useSafeAreaInsets).mockReturnValueOnce({ top: 32, bottom: 48, left: 0, right: 0 });
  reportNetworkOffline();
  await render(<OfflineBanner />);
  expect(screen.getByTestId("offline-banner")).toHaveStyle({ position: "absolute", top: 32 });
  expect(screen.getByTestId("offline-banner").props.pointerEvents).toBe("box-none");
  expect(screen.getByRole("button", { name: "닫기" })).toHaveStyle({ minHeight: 48, minWidth: 48 });
});

beforeEach(() => {
  resetNetworkStatusForTest();
});

afterEach(() => {
  jest.restoreAllMocks();
});

test("오프라인에 표시되고 닫은 뒤 새 연결 실패를 감지하면 다시 열린다", async () => {
  await render(<OfflineBanner />);
  expect(screen.queryByText(message)).toBeNull();

  await act(() => reportNetworkOffline());
  expect(screen.getByText(message)).toBeVisible();

  await fireEvent.press(screen.getByRole("button", { name: "닫기" }));
  expect(screen.queryByText(message)).toBeNull();

  await act(() => reportNetworkOffline());
  expect(screen.getByText(message)).toBeVisible();

  await act(() => reportNetworkOnline());
  expect(screen.queryByText(message)).toBeNull();
});

test("다시 확인하는 동안 중복 요청을 막고 응답이 오면 안내를 닫는다", async () => {
  let resolveFetch!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    resolveFetch = resolve;
  });
  const fetchMock = jest.spyOn(globalThis, "fetch").mockReturnValue(pending);

  reportNetworkOffline();
  await render(<OfflineBanner />);
  await fireEvent.press(screen.getByRole("button", { name: "다시 확인" }));

  const checkingButton = screen.getByRole("button", { name: "확인 중…" });
  expect(checkingButton).toBeDisabled();
  await fireEvent.press(checkingButton);
  expect(fetchMock).toHaveBeenCalledTimes(1);

  await act(() => resolveFetch(new Response()));
  expect(screen.queryByText(message)).toBeNull();
});

test("다시 확인에 실패하면 안내를 유지하고 다시 확인할 수 있다", async () => {
  const fetchMock = jest.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Network request failed"));

  reportNetworkOffline();
  await render(<OfflineBanner />);
  await fireEvent.press(screen.getByRole("button", { name: "다시 확인" }));

  expect(screen.getByText(message)).toBeVisible();
  expect(screen.getByRole("button", { name: "다시 확인" })).toBeEnabled();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
