import { fireEvent, render, screen } from "@testing-library/react-native";
import { PracticeReceipt, PracticeStamp, SavedExpressionHints } from "@/components/saved-expression-practice";
import { currentHomeReadOwner, setHomeReadUser } from "@/lib/api/home-read-cache";
import { replaceExpressions } from "@/lib/saved-expression-cache";
import type { SavedExpression } from "@/lib/types";

const item: SavedExpression = { id: 1, expression: "green thumb", meaningKo: "원예 솜씨", sourceType: "NPC_MISSION",
  saveCount: 1, lastSavedAt: "", createdAt: "" };
afterEach(() => setHomeReadUser(null));

test("칩은 접혀 있고 펼치면 미사용 두 표현의 뜻과 마을 출처를 읽을 수 있다", async () => {
  setHomeReadUser(1);
  replaceExpressions(currentHomeReadOwner(), [{ ...item, id: 3, expression: "used", practiceCount: 2 },
    item, { ...item, id: 2, expression: "a fresh start", sourceType: "VILLAGE_POSTCARD" }]);
  const reveal = jest.fn();
  await render(<SavedExpressionHints userId={1} onReveal={reveal} />);
  expect(reveal).not.toHaveBeenCalled();
  expect(screen.queryByText("green thumb")).toBeNull();
  await fireEvent.press(screen.getByRole("button"));
  expect(reveal).toHaveBeenCalledWith([1, 2]);
  expect(screen.getByText("green thumb")).toBeOnTheScreen();
  expect(screen.getByText("이웃과의 대화에서")).toBeOnTheScreen();
  expect(screen.getByText("아침 엽서에서")).toBeOnTheScreen();
  expect(screen.queryByText("used")).toBeNull();
  expect(screen.getAllByRole("button")).toHaveLength(1);
  await fireEvent.press(screen.getByRole("button"));
  expect(screen.queryByText("아침 엽서에서")).toBeNull();
  setHomeReadUser(2);
  await screen.rerender(<SavedExpressionHints userId={2} />);
  expect(screen.queryByText("모아둔 표현")).toBeNull();
});

test("직접 써봄 도장에 서울 날짜와 저장 출처와 다른 마지막 활동을 표시한다", async () => {
  await render(<PracticeStamp item={{ ...item, practiceCount: 1, lastPracticedAt: "2026-12-07T15:00:00Z", lastPracticedSourceType: "DIARY" }} />);
  expect(screen.getByText("직접 써봄")).toBeOnTheScreen();
  expect(screen.getByText("12/8 일기에서 써봄")).toBeOnTheScreen();
  await screen.rerender(<PracticeStamp item={item} />);
  expect(screen.queryByText("직접 써봄")).toBeNull();
});

test("같은 날 다시 썼을 때에는 사용 안내만 표시한다", async () => {
  await render(<PracticeReceipt practice={{ expressions: [item] }} />);
  expect(screen.getByText("아껴 둔 표현을 직접 써봤어요")).toBeOnTheScreen();
  expect(screen.queryByText(/답례/)).toBeNull();
});
