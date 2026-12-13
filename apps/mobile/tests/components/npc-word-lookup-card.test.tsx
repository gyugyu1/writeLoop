import { fireEvent, render, screen } from "@testing-library/react-native";
import { NpcWordLookupCard, WORD_LOOKUP_LOADING } from "@/components/home/npc-word-lookup-card";
import type { NpcExpressionSaveState } from "@/components/home/use-npc-saved-expressions";

const request = { word: "low-key", sentenceEn: "A low-key day.", sentenceKo: "조용한 하루." };
const result = { expression: "low-key", partOfSpeechKo: "형용사", meaningKo: "차분한, 조용한",
  exampleEn: "We had a low-key party.", exampleKo: "우리는 조촐한 파티를 했어요." };
const saves = (over: Partial<NpcExpressionSaveState> = {}): NpcExpressionSaveState => ({
  savedKeys: new Set(), savingKeys: new Set(), errors: {}, onSave: jest.fn(), restoring: false, ...over
});
const handlers = () => ({ onRetry: jest.fn(), onClose: jest.fn() });

test("찾는 중에는 누른 단어와 안내만 보이고 저장 칩은 없다", async () => {
  const on = handlers();
  await render(<NpcWordLookupCard lookup={{ request }} saves={saves()} canSave {...on} />);
  expect(screen.getByText("low-key")).toBeOnTheScreen();
  expect(screen.getByText(WORD_LOOKUP_LOADING)).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "low-key 표현 저장" })).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "단어 풀이 닫기" }));
  expect(on.onClose).toHaveBeenCalledTimes(1);
});

test("풀이와 예문을 보이고 '내 표현'으로 저장한다", async () => {
  const state = saves();
  await render(<NpcWordLookupCard lookup={{ request, result }} saves={state} canSave {...handlers()} />);
  for (const text of [result.partOfSpeechKo, result.meaningKo, result.exampleEn, result.exampleKo]) {
    expect(screen.getByText(text)).toBeOnTheScreen();
  }
  await fireEvent.press(screen.getByRole("button", { name: "low-key 표현 저장" }));
  expect(state.onSave).toHaveBeenCalledWith({ expression: "low-key", meaningKo: result.meaningKo, exampleEn: result.exampleEn,
    exampleKo: result.exampleKo });
});

test("로그인하지 않으면 저장 칩이 없다", async () => {
  await render(<NpcWordLookupCard lookup={{ request, result }} saves={saves()} canSave={false} {...handlers()} />);
  expect(screen.getByText(result.meaningKo)).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "low-key 표현 저장" })).toBeNull();
});

test("실패하면 안내와 다시 시도를 보인다", async () => {
  const on = handlers();
  await render(<NpcWordLookupCard lookup={{ request, error: "오늘 단어 풀이는 여기까지예요." }} saves={saves()} canSave {...on} />);
  expect(screen.getByText("오늘 단어 풀이는 여기까지예요.")).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: "다시 시도" }));
  expect(on.onRetry).toHaveBeenCalledTimes(1);
});
