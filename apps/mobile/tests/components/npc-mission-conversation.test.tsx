import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { colors } from "@/theme/loop-card";
import { NpcEpisodeNote, NpcExpressionHints, NpcMissionConversation, NpcTurnFeedback, npcExpressionHints, npcExpressionMeanings } from "@/components/npc-mission-conversation";
import { normalizeExpressionKey } from "@/components/diary-entry/diary-entry-helpers";
import { cleared, episodeDay, episodeFinale, keepInTouch, mission, personalized, personalizedDoubleReward } from "../__fixtures__/npc-mission";

test("'✓ 저장됨'은 글자 속성이 아니라 감싼 상자로 세로 가운데에 놓는다", async () => {
  const session = personalizedDoubleReward.session;
  const saves = {
    savedKeys: new Set([normalizeExpressionKey(keepInTouch.expression)]), savingKeys: new Set<string>(), errors: {}, onSave: jest.fn()
  };
  await render(<NpcMissionConversation session={session} saves={saves} />);
  const label = screen.getByText("✓ 저장됨");
  expect(label).not.toHaveStyle({ textAlignVertical: "center" });
  expect(label.parent).toHaveStyle({ minHeight: 24, justifyContent: "center", alignItems: "center" });
});

test("저장은 카드 머리 줄의 작은 '저장' 칩이다: 낮게 그리되 터치 영역은 48dp 이상이고, 탭 영역 밖에 있다", async () => {
  const onSave = jest.fn();
  const saves = { savedKeys: new Set<string>(), savingKeys: new Set<string>(), errors: {}, onSave };
  await render(<NpcMissionConversation session={personalizedDoubleReward.session} saves={saves} holdToReveal />);
  const button = screen.getByRole("button", { name: "keep in touch 표현 저장" });
  expect(within(screen.getByTestId("npc-suggestion-head")).getByRole("button", { name: "keep in touch 표현 저장" })).toBeOnTheScreen();
  expect(within(screen.getByTestId("npc-suggestion-toggle")).queryByRole("button", { name: "keep in touch 표현 저장" })).toBeNull();
  expect(within(button).getByText("저장")).toBeOnTheScreen();
  expect(screen.queryByText("표현 저장")).toBeNull();
  const { minHeight } = StyleSheet.flatten(button.props.style);
  expect(minHeight).toBeLessThan(32);
  expect(Number(minHeight) + button.props.hitSlop.top + button.props.hitSlop.bottom).toBeGreaterThanOrEqual(48);
  // 머리 줄이 아래 탭 영역보다 위에 있어, 겹치는 넓힌 터치 영역은 저장이 받는다
  expect(StyleSheet.flatten(screen.getByTestId("npc-suggestion-head").props.style).zIndex).toBeGreaterThan(0);
  await fireEvent.press(button);
  expect(onSave).toHaveBeenCalledTimes(1);
  expect(screen.queryByTestId("npc-suggestion-ko")).toBeNull();
});

test("표현 힌트는 타깃 표현을 앞에, 추천 표현을 뒤에 두고 겹치는 것은 한 번만 낸다", () => {
  expect(npcExpressionHints(personalized)).toEqual(["keep in touch", "look forward to"]);
  expect(npcExpressionHints(personalized, true)).toEqual(["keep in touch", "look forward to", "It is for my friend."]);
  expect(npcExpressionHints(mission)).toEqual([]);
});

test("표현 힌트는 기본 접힘이고, 누르면 펼쳐지며 다시 누르면 접힌다(보너스·성공 표시 없음)", async () => {
  await render(<NpcExpressionHints hints={["keep in touch", "look forward to"]} />);
  expect(screen.getByText("표현 힌트")).toBeOnTheScreen();
  expect(screen.queryByText("keep in touch")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "표현 힌트 펼치기" }));
  expect(screen.getByText("keep in touch")).toBeOnTheScreen();
  expect(screen.getByText("look forward to")).toBeOnTheScreen();
  expect(screen.queryByText(/보너스|✓|실전 활용|타깃 표현|맞춤 미션/)).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "표현 힌트 접기" }));
  expect(screen.queryByText("keep in touch")).toBeNull();
});

test("보낸 답장의 표현 팁(tipKo)은 접힌 '표현 메모' 안에 있고 실전 활용 배지는 없다", async () => {
  const turn = personalizedDoubleReward.session.turns[personalizedDoubleReward.session.turns.length - 2];
  await render(<NpcTurnFeedback turn={{ ...turn, tipKo: "for 뒤에 받는 사람을 써요." }} />);
  expect(screen.queryByText("for 뒤에 받는 사람을 써요.")).toBeNull();
  expect(screen.queryByText("표현 힌트")).toBeNull();
  await fireEvent.press(screen.getByText("표현 메모"));
  expect(screen.getByText("for 뒤에 받는 사람을 써요.")).toBeOnTheScreen();
  expect(screen.queryByText(/실전 활용|표현 팁/)).toBeNull();
  await render(<NpcTurnFeedback turn={{ ...turn, tipKo: null }} />);
});

test("기록의 연작 이야기는 제목과 자연스러운 상태만 보이고 Day·완주·예고 라벨은 없다", async () => {
  await render(<NpcEpisodeNote session={episodeDay(2, { status: "CLEARED" })} />);
  expect(screen.getByText("📖 잃어버린 편지")).toBeOnTheScreen();
  expect(screen.getByText("이어지는 이야기")).toBeOnTheScreen();
  expect(screen.getByText("이어질 이야기")).toBeOnTheScreen();
  expect(screen.getByText("내일은 편지 속 비밀이 밝혀져요.")).toBeOnTheScreen();
  expect(screen.queryByText(/Day|완주|예고|\/3/)).toBeNull();
  await render(<NpcEpisodeNote session={episodeFinale.session} />);
  expect(screen.getByText("함께 나눈 이야기")).toBeOnTheScreen();
  await render(<NpcEpisodeNote session={cleared} />);
});

describe("써 볼 표현 칩: 직접 쓰기, 꾹 눌러 한국어 뜻 보기", () => {
  const meanings = { [normalizeExpressionKey("keep in touch")]: "연락을 이어가다" };

  async function openChips() {
    await render(<NpcExpressionHints hints={["keep in touch", "look forward to"]} meanings={meanings} />);
    await fireEvent.press(screen.getByRole("button", { name: "표현 힌트 펼치기" }));
  }

  test("'꾹 누르면 한국어가 보여요' 안내는 칩이 펼쳐져 있을 때만 보인다", async () => {
    await render(<NpcExpressionHints hints={["keep in touch"]} meanings={meanings} />);
    expect(screen.queryByText("꾹 누르면 한국어가 보여요")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "표현 힌트 펼치기" }));
    expect(screen.getByText("꾹 누르면 한국어가 보여요")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "표현 힌트 접기" }));
    expect(screen.queryByText("꾹 누르면 한국어가 보여요")).toBeNull();
  });

  test("뜻이 하나도 없으면 안내도 없다", async () => {
    await render(<NpcExpressionHints hints={["look forward to"]} meanings={{}} />);
    await fireEvent.press(screen.getByRole("button", { name: "표현 힌트 펼치기" }));
    expect(screen.queryByText("꾹 누르면 한국어가 보여요")).toBeNull();
  });

  test("칩은 버튼이 아니라 읽는 표현 태그다(버튼 역할·'눌러서 넣기' 안내가 없다)", async () => {
    await openChips();
    expect(screen.queryByRole("button", { name: /keep in touch|look forward to/ })).toBeNull();
    expect(screen.queryByText(/탭해서|눌러서 넣|답장 칸에 넣/)).toBeNull();
    expect(screen.getByText("keep in touch")).toBeOnTheScreen();
    expect(screen.getByText("look forward to")).toBeOnTheScreen();
  });

  test("칩은 테두리·밑줄 없는 읽기용 태그이고(링크처럼 보이지 않는다), 뜻이 있는 칩은 넓힌 터치 영역을 가진다", async () => {
    await openChips();
    const holdable = screen.getByLabelText("keep in touch. 연락을 이어가다");
    const holdableStyle = StyleSheet.flatten(holdable.props.style);
    expect(holdableStyle.borderWidth).toBeUndefined();
    expect(holdableStyle.backgroundColor).toBe(colors.sunken);
    expect(holdableStyle.minHeight).toBeUndefined();
    expect(holdable.props.hitSlop).toMatchObject({ top: 14, bottom: 14 });
    expect(StyleSheet.flatten(screen.getByText("keep in touch").props.style).textDecorationLine).toBeUndefined();
    // 뜻이 없는 표현도 같은 모양의 정적 태그다
    const plain = screen.getByLabelText("look forward to");
    expect(StyleSheet.flatten(plain.props.style).borderWidth).toBeUndefined();
    expect(StyleSheet.flatten(screen.getByText("look forward to").props.style).textDecorationLine).toBeUndefined();
  });

  test("짧게 탭해도 아무 일도 없고 뜻도 뜨지 않는다", async () => {
    await openChips();
    await fireEvent.press(screen.getByText("keep in touch"));
    await fireEvent.press(screen.getByText("look forward to"));
    expect(screen.queryByText("연락을 이어가다")).toBeNull();
    expect(screen.queryByTestId("npc-hint-meaning")).toBeNull();
  });

  test("뜻이 있는 칩은 꾹 누르는 동안 한국어 뜻이 보이고, 손을 떼면 사라진다", async () => {
    await openChips();
    const chip = screen.getByLabelText("keep in touch. 연락을 이어가다");
    await fireEvent(chip, "longPress");
    expect(screen.getByText("연락을 이어가다")).toBeOnTheScreen();
    await fireEvent(chip, "pressOut");
    expect(screen.queryByText("연락을 이어가다")).toBeNull();
  });

  describe("실기기(안드로이드) 꾹 누름 안정성", () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    test("onLongPress가 안 와도 터치 시작 160ms 뒤에 뜻이 뜨고, 손을 떼면 사라진다", async () => {
      await openChips();
      const chip = screen.getByLabelText("keep in touch. 연락을 이어가다");
      await fireEvent(chip, "pressIn");
      expect(screen.queryByTestId("npc-hint-meaning")).toBeNull();
      await act(async () => { jest.advanceTimersByTime(170); });
      expect(screen.getByTestId("npc-hint-meaning")).toBeOnTheScreen();
      expect(screen.getByText("연락을 이어가다")).toBeOnTheScreen();
      await fireEvent(chip, "pressOut");
      expect(screen.queryByTestId("npc-hint-meaning")).toBeNull();
    });

    test("짧은 탭(눌렀다 바로 뗌)은 뜻도 입력도 없고, 늦게 온 타이머가 뜻을 띄우지도 않는다", async () => {
      await openChips();
      const chip = screen.getByLabelText("keep in touch. 연락을 이어가다");
      await fireEvent(chip, "pressIn");
      await act(async () => { jest.advanceTimersByTime(60); });
      await fireEvent(chip, "pressOut");
      await fireEvent.press(chip);
      await act(async () => { jest.advanceTimersByTime(500); });
      expect(screen.queryByTestId("npc-hint-meaning")).toBeNull();
      expect(screen.queryByText("연락을 이어가다")).toBeNull();
    });

    test("뜻 말풍선은 칩 줄 아래가 아니라 위에 겹쳐 뜨고, 칩 줄을 밀지 않는다", async () => {
      await openChips();
      await fireEvent(screen.getByLabelText("keep in touch. 연락을 이어가다"), "longPress");
      const bubble = StyleSheet.flatten(screen.getByTestId("npc-hint-meaning").props.style);
      expect(bubble).toMatchObject({ position: "absolute", bottom: "100%", left: 0, right: 0 });
      expect(bubble.zIndex).toBeGreaterThan(0);
    });

    test("키보드 위 가로 줄도 같다: 꾹 누르는 동안 줄 스크롤이 잠기고 뜻이 칩 줄 위에 뜬다(탭은 항상 받는다)", async () => {
      await render(<NpcExpressionHints strip open hints={["keep in touch", "look forward to"]} meanings={meanings} />);
      const strip = screen.getByTestId("npc-phrase-strip");
      expect(strip.props.keyboardShouldPersistTaps).toBe("always");
      expect(strip.props.scrollEnabled).toBe(true);
      const chip = screen.getByLabelText("keep in touch. 연락을 이어가다");
      await fireEvent(chip, "pressIn");
      await act(async () => { jest.advanceTimersByTime(170); });
      expect(screen.getByText("연락을 이어가다")).toBeOnTheScreen();
      expect(screen.getByTestId("npc-phrase-strip").props.scrollEnabled).toBe(false);
      expect(StyleSheet.flatten(screen.getByTestId("npc-hint-meaning").props.style)).toMatchObject({ position: "absolute", bottom: "100%" });
      await fireEvent(chip, "pressOut");
      expect(screen.getByTestId("npc-phrase-strip").props.scrollEnabled).toBe(true);
      expect(screen.queryByText("연락을 이어가다")).toBeNull();
    });

    test("추천 표현 카드는 꾹 누름 타이머가 아니라 짧은 탭으로 뜻을 펼친다(누르고 있는 시간과 무관)", async () => {
      const base = personalizedDoubleReward.session;
      const withKo = { ...base, turns: base.turns.map((turn) => turn.suggestedExpression ? { ...turn, suggestedExpression: { ...keepInTouch, exampleKo: "우리 계속 연락하자." } } : turn) };
      await render(<NpcMissionConversation session={withKo} holdToReveal />);
      const toggle = screen.getByTestId("npc-suggestion-toggle");
      expect(toggle.props.onLongPress).toBeUndefined();
      await fireEvent(toggle, "pressIn");
      await act(async () => { jest.advanceTimersByTime(300); });
      expect(screen.queryByText("연락을 이어가다")).toBeNull();
      await fireEvent.press(toggle);
      expect(screen.getByText("연락을 이어가다")).toBeOnTheScreen();
    });
  });

  test("뜻이 없는 칩은 터치에 반응하지 않는 정적 표시다(꾹 눌러도 말풍선이 뜨지 않는다)", async () => {
    await openChips();
    const chip = screen.getByLabelText("look forward to");
    expect(chip.props.onLongPress).toBeUndefined();
    expect(chip.props.onResponderGrant).toBeUndefined();
    await fireEvent(chip, "longPress");
    expect(screen.queryByTestId("npc-hint-meaning")).toBeNull();
  });

  test("뜻은 서버 칩 뜻(suggestedPhraseHints)을 먼저, 없으면 NPC 턴의 추천 표현 뜻을 쓰고 옛 서버 응답도 안전하다", () => {
    const base = personalizedDoubleReward.session;
    expect(npcExpressionMeanings({ ...base, suggestedPhraseHints: undefined })[normalizeExpressionKey("keep in touch")]).toBe("연락을 이어가다");
    const withHints = { ...base, suggestedPhraseHints: [{ phraseEn: "Keep in  touch", meaningKo: "계속 연락하다" }] };
    expect(npcExpressionMeanings(withHints)[normalizeExpressionKey("keep in touch")]).toBe("계속 연락하다");
    expect(npcExpressionMeanings({ ...mission, suggestedPhraseHints: undefined })).toEqual({});
  });
});

describe("추천 표현 카드: 탭해서 한국어 펼치기", () => {
  const suggestion = { ...keepInTouch, exampleKo: "우리 계속 연락하자." };
  const session = (value = suggestion) => {
    const base = personalizedDoubleReward.session;
    return { ...base, turns: base.turns.map((turn) => turn.suggestedExpression ? { ...turn, suggestedExpression: value } : turn) };
  };

  test("평소에는 한국어를 접어 두고 '뜻 ▾'만 보이며, 탭하면 카드 안에 뜻과 예문 번역이 펼쳐지고 다시 탭하면 접힌다", async () => {
    await render(<NpcMissionConversation session={session()} holdToReveal />);
    expect(screen.getByText("추천 표현")).toBeOnTheScreen();
    expect(screen.queryByText("꾹 누르면 한국어가 보여요")).toBeNull();
    expect(screen.getByText("keep in touch")).toBeOnTheScreen();
    expect(screen.getByText("Let's keep in touch.")).toBeOnTheScreen();
    expect(screen.queryByText("연락을 이어가다")).toBeNull();
    expect(screen.getByText("뜻 ▾")).toBeOnTheScreen();
    const toggle = screen.getByTestId("npc-suggestion-toggle");
    expect(toggle.props.accessibilityState).toEqual({ expanded: false });
    await fireEvent.press(toggle);
    expect(screen.getByText("연락을 이어가다")).toBeOnTheScreen();
    expect(screen.getByText("우리 계속 연락하자.")).toBeOnTheScreen();
    expect(screen.getByText("뜻 ▴")).toBeOnTheScreen();
    expect(screen.getByTestId("npc-suggestion-toggle").props.accessibilityState).toEqual({ expanded: true });
    await fireEvent.press(screen.getByTestId("npc-suggestion-toggle"));
    expect(screen.queryByText("연락을 이어가다")).toBeNull();
    expect(screen.queryByText("우리 계속 연락하자.")).toBeNull();
    expect(screen.getByText("뜻 ▾")).toBeOnTheScreen();
  });

  test("추천 표현이 바뀌면 펼침은 접힘으로 돌아간다", async () => {
    const view = await render(<NpcMissionConversation session={session()} holdToReveal />);
    await fireEvent.press(screen.getByTestId("npc-suggestion-toggle"));
    expect(screen.getByText("연락을 이어가다")).toBeOnTheScreen();
    const next = { ...suggestion, expression: "catch up", meaningKo: "근황을 나누다", exampleEn: "Let's catch up soon.", exampleKo: "곧 만나서 얘기하자." };
    await view.rerender(<NpcMissionConversation session={session(next)} holdToReveal />);
    expect(screen.getByText("catch up")).toBeOnTheScreen();
    expect(screen.queryByText("근황을 나누다")).toBeNull();
    expect(screen.getByText("뜻 ▾")).toBeOnTheScreen();
  });

  test("표현 저장은 탭 영역과 따로 짧게 탭해 저장되고, 뜻은 펼쳐지지 않는다", async () => {
    const onSave = jest.fn();
    const saves = { savedKeys: new Set<string>(), savingKeys: new Set<string>(), errors: {}, onSave };
    await render(<NpcMissionConversation session={session()} saves={saves} holdToReveal />);
    await fireEvent.press(screen.getByRole("button", { name: "keep in touch 표현 저장" }));
    expect(onSave).toHaveBeenCalledWith(suggestion);
    expect(screen.queryByTestId("npc-suggestion-ko")).toBeNull();
  });

  test("기록 화면처럼 holdToReveal이 없으면 기존대로 뜻이 바로 보이고 안내·토글은 없다", async () => {
    await render(<NpcMissionConversation session={session()} />);
    expect(screen.getByText("연락을 이어가다")).toBeOnTheScreen();
    expect(screen.queryByText("꾹 누르면 한국어가 보여요")).toBeNull();
    expect(screen.queryByTestId("npc-suggestion-toggle")).toBeNull();
    expect(screen.queryByText("뜻 ▾")).toBeNull();
  });

  test("한국어가 없는 추천 표현은 안내도 탭 영역도 없다", async () => {
    const base = personalizedDoubleReward.session;
    const bare = { ...base, turns: base.turns.map((turn) => turn.suggestedExpression ? { ...turn, suggestedExpression: { ...suggestion, meaningKo: "", exampleKo: null } } : turn) };
    await render(<NpcMissionConversation session={bare} holdToReveal />);
    expect(screen.queryByText("꾹 누르면 한국어가 보여요")).toBeNull();
    expect(screen.queryByTestId("npc-suggestion-toggle")).toBeNull();
  });
});
