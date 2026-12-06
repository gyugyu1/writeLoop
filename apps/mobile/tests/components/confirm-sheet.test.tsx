// 공용 확인 시트(ConfirmSheet): 네이티브 Alert 대신 크림 판 시트로 확인을 받는다.
import { fireEvent, render, screen, within } from "@testing-library/react-native";
import ConfirmSheet from "@/components/loop-card/confirm-sheet";

jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context/jest/mock").default,
  useSafeAreaInsets: () => ({ top: 24, bottom: 48, left: 0, right: 0 })
}));

async function renderSheet(props: Partial<React.ComponentProps<typeof ConfirmSheet>> = {}) {
  const onConfirm = jest.fn();
  const onCancel = jest.fn();
  await render(
    <ConfirmSheet visible title="로그아웃할까요?" confirmLabel="로그아웃" onConfirm={onConfirm} onCancel={onCancel} testID="sheet" {...props} />
  );
  return { onConfirm, onCancel };
}

it("닫혀 있으면 아무것도 그리지 않는다", async () => {
  await renderSheet({ visible: false });
  expect(screen.queryByTestId("sheet")).toBeNull();
});

it("제목·설명과 취소·확인 버튼을 보이고 각각 알맞은 콜백을 부른다", async () => {
  const { onConfirm, onCancel } = await renderSheet({ message: "다시 로그인해야 해요." });
  expect(screen.getByRole("header", { name: "로그아웃할까요?" })).toBeOnTheScreen();
  expect(screen.getByText("다시 로그인해야 해요.")).toBeOnTheScreen();
  const sheet = within(screen.getByTestId("sheet"));
  await fireEvent.press(sheet.getByRole("button", { name: "취소" }));
  expect(onCancel).toHaveBeenCalledTimes(1);
  expect(onConfirm).not.toHaveBeenCalled();
  await fireEvent.press(sheet.getByRole("button", { name: "로그아웃" }));
  expect(onConfirm).toHaveBeenCalledTimes(1);
});

it("왼쪽 위 × 버튼은 취소와 같고, 아래 여백은 안전 영역 + 12다", async () => {
  const { onCancel } = await renderSheet();
  await fireEvent.press(within(screen.getByTestId("sheet")).getByRole("button", { name: "닫기" }));
  expect(onCancel).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId("sheet")).toHaveStyle({ paddingBottom: 60 });
});

it("취소 글을 바꿀 수 있고, 위험 동작이면 확인 버튼이 빨간 바탕이다", async () => {
  await renderSheet({ cancelLabel: "계속 쓰기", confirmLabel: "삭제", destructive: true });
  const sheet = within(screen.getByTestId("sheet"));
  expect(sheet.getByRole("button", { name: "계속 쓰기" })).toBeOnTheScreen();
  expect(sheet.getByRole("button", { name: "삭제" })).toHaveStyle({ backgroundColor: "#B3261E" });
});

it("확인이 도는 동안(loading) 확인 버튼은 눌러도 부르지 않는다", async () => {
  const { onConfirm } = await renderSheet({ loading: true });
  await fireEvent.press(within(screen.getByTestId("sheet")).getByRole("button", { name: "로그아웃" }));
  expect(onConfirm).not.toHaveBeenCalled();
});

it("onDismiss가 있으면 × 버튼은 그것을 부르고, 취소 버튼은 onCancel을 부른다", async () => {
  const onDismiss = jest.fn();
  const { onCancel } = await renderSheet({ onDismiss });
  const sheet = within(screen.getByTestId("sheet"));
  await fireEvent.press(sheet.getByRole("button", { name: "닫기" }));
  expect(onDismiss).toHaveBeenCalledTimes(1);
  expect(onCancel).not.toHaveBeenCalled();
  await fireEvent.press(sheet.getByRole("button", { name: "취소" }));
  expect(onCancel).toHaveBeenCalledTimes(1);
  expect(onDismiss).toHaveBeenCalledTimes(1);
});
