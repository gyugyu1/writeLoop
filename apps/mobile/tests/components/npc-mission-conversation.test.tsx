import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { minTouch } from "@/theme/loop-card";
import { NPC_HINT_NO_MEANING, NpcEpisodeNote, NpcExpressionHintRail, NpcExpressionHints, NpcMissionConversation, NpcTurnFeedback, npcExpressionHints, npcExpressionMeanings } from "@/components/npc-mission-conversation";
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

test("저장은 카드 머리 줄의 작은 '저장' 칩이다: 낮게 그리되 터치 영역은 48dp 이상이다", async () => {
  const onSave = jest.fn();
  const saves = { savedKeys: new Set<string>(), savingKeys: new Set<string>(), errors: {}, onSave };
  await render(<NpcMissionConversation session={personalizedDoubleReward.session} saves={saves} />);
  const button = screen.getByRole("button", { name: "keep in touch 표현 저장" });
  expect(within(screen.getByTestId("npc-suggestion-head")).getByRole("button", { name: "keep in touch 표현 저장" })).toBeOnTheScreen();
  expect(within(button).getByText("저장")).toBeOnTheScreen();
  expect(screen.queryByText("표현 저장")).toBeNull();
  const { minHeight } = StyleSheet.flatten(button.props.style);
  expect(minHeight).toBeLessThan(32);
  expect(Number(minHeight) + button.props.hitSlop.top + button.props.hitSlop.bottom).toBeGreaterThanOrEqual(48);
  await fireEvent.press(button);
  expect(onSave).toHaveBeenCalledTimes(1);
});

test("답장은 질문 힌트를 먼저 두고 겹치는 저장 표현은 한 번만 낸다. 기록은 저장 표현만 유지한다", () => {
  expect(npcExpressionHints(personalized)).toEqual(["keep in touch", "look forward to"]);
  expect(npcExpressionHints({ ...personalized, suggestedPhrases: [" near the ___ ", "Keep in touch", "keep  in TOUCH"] }, true))
    .toEqual(["near the ___", "Keep in touch", "look forward to"]);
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

test("상점 이웃의 미니 에피소드도 기록에 같은 연작 이야기 메모로 남는다(2026-12-11 L2)", async () => {
  await render(<NpcEpisodeNote session={{ ...cleared, npcId: "bruno", npcName: "브루노",
    episode: { key: "bruno-mini-bench", titleKo: "광장 벤치", day: 1, previewKo: null, completed: true } }} />);
  expect(screen.getByText("📖 광장 벤치")).toBeOnTheScreen();
  expect(screen.getByText("함께 나눈 이야기")).toBeOnTheScreen();
  expect(screen.queryByText(/Day|완주|\/\d/)).toBeNull();
});

describe("답장 표현 힌트 레일", () => {
  const hints = ["keep in touch", "look forward to", "right away"];
  const meanings = { "keep in touch": "연락을 이어가다", "look forward to": "기대하다" };

  function Rail({ savedTargets }: { savedTargets?: string[] }) {
    const [activeHint, onActiveHintChange] = useState<string | null>(null);
    return <NpcExpressionHintRail hints={hints} savedTargets={savedTargets} meanings={meanings} activeHint={activeHint} onActiveHintChange={onActiveHintChange} />;
  }

  test("저장한 표현은 대소문자와 공백 차이에도 테두리와 뜻 말풍선 라벨로 구분한다", async () => {
    await render(<Rail savedTargets={[" Keep  in TOUCH "]} />);
    const saved = screen.getByRole("button", { name: "keep in touch" });
    const regular = screen.getByRole("button", { name: "look forward to" });
    expect(saved).toHaveStyle({ borderWidth: 1 });
    expect(regular).not.toHaveStyle({ borderWidth: 1 });
    expect(screen.queryByText("저장한 표현")).toBeNull();
    await fireEvent.press(saved);
    expect(within(screen.getByTestId("npc-hint-meaning")).getByText("저장한 표현")).toBeOnTheScreen();
    await fireEvent.press(regular);
    expect(screen.queryByText("저장한 표현")).toBeNull();
  });

  test("가로 한 줄의 칩은 자체 크기로 터치 영역을 지키고 이웃 칩 쪽으로 영역을 넓히지 않는다", async () => {
    await render(<Rail />);
    const rail = screen.getByTestId("npc-phrase-strip");
    expect(rail.props.horizontal).toBe(true);
    expect(rail.props.keyboardShouldPersistTaps).toBe("always");
    expect(StyleSheet.flatten(rail.props.contentContainerStyle).columnGap).toBeGreaterThan(0);
    for (const name of hints.slice(0, 2)) {
      const chip = within(rail).getByRole("button", { name });
      expect(chip).toHaveStyle({ minHeight: minTouch, minWidth: minTouch });
      expect(chip.props.hitSlop).toBeUndefined();
      expect(within(chip).getByText(name).props.numberOfLines).toBe(1);
    }
    expect(screen.queryByRole("button", { name: "표현 힌트 펼치기" })).toBeNull();
    expect(screen.queryByText("꾹 누르면 한국어가 보여요")).toBeNull();
  });

  test("다른 칩을 탭하면 뜻이 바뀌고 같은 칩을 다시 탭하면 닫힌다", async () => {
    await render(<Rail />);
    const first = () => screen.getByRole("button", { name: "keep in touch" });
    const second = () => screen.getByRole("button", { name: "look forward to" });
    expect(first()).toBeCollapsed();
    expect(screen.queryByTestId("npc-hint-meaning")).toBeNull();
    await fireEvent.press(first());
    expect(first()).toBeExpanded();
    const bubble = screen.getByTestId("npc-hint-meaning");
    expect(bubble).toHaveStyle({ position: "absolute", bottom: "100%" });
    expect(within(bubble).getByText("연락을 이어가다")).toBeOnTheScreen();
    await fireEvent.press(second());
    expect(first()).toBeCollapsed();
    expect(second()).toBeExpanded();
    expect(screen.queryByText("연락을 이어가다")).toBeNull();
    expect(screen.getByText("기대하다")).toBeOnTheScreen();
    await fireEvent.press(second());
    expect(second()).toBeCollapsed();
    expect(screen.queryByTestId("npc-hint-meaning")).toBeNull();
  });

  // 뜻을 아직 받지 못한 칩도 눌리는 칩으로 두고, 누르면 뜻 풀이가 아직 없다고 짧게 알린다(무반응 칩 방지, 2026-12-11 M2-b-A)
  test("뜻 없는 칩도 탭하면 말풍선에 뜻 풀이가 아직 없다고 알리고 다시 탭하면 닫힌다", async () => {
    await render(<Rail />);
    const chip = () => screen.getByRole("button", { name: "right away" });
    expect(chip()).toBeCollapsed();
    await fireEvent.press(chip());
    expect(chip()).toBeExpanded();
    const bubble = within(screen.getByTestId("npc-hint-meaning"));
    expect(bubble.getByText("right away")).toBeOnTheScreen();
    expect(bubble.getByText(NPC_HINT_NO_MEANING)).toBeOnTheScreen();
    await fireEvent.press(chip());
    expect(screen.queryByTestId("npc-hint-meaning")).toBeNull();
  });

  test("서버가 준 타깃 표현 뜻(targetExpressionMeanings)을 가장 먼저 쓴다", () => {
    const base = personalizedDoubleReward.session;
    const withTarget = { ...base, targetExpressionMeanings: { "Keep in touch": "연락하고 지내다" },
      suggestedPhraseHints: [{ phraseEn: "keep in touch", meaningKo: "계속 연락하다" }] };
    expect(npcExpressionMeanings(withTarget)[normalizeExpressionKey("keep in touch")]).toBe("연락하고 지내다");
    expect(npcExpressionMeanings({ ...mission, suggestedPhraseHints: undefined, targetExpressionMeanings: { "right away": "바로" } })[normalizeExpressionKey("right away")]).toBe("바로");
  });

  test("서버 칩 뜻을 우선하고 없으면 NPC 턴의 추천 표현 뜻을 쓴다", () => {
    const base = personalizedDoubleReward.session;
    expect(npcExpressionMeanings({ ...base, suggestedPhraseHints: undefined })[normalizeExpressionKey("keep in touch")]).toBe("연락을 이어가다");
    const withHints = { ...base, suggestedPhraseHints: [{ phraseEn: "Keep in  touch", meaningKo: "계속 연락하다" }] };
    expect(npcExpressionMeanings(withHints)[normalizeExpressionKey("keep in touch")]).toBe("계속 연락하다");
    expect(npcExpressionMeanings({ ...mission, suggestedPhraseHints: undefined })).toEqual({});
  });
});

describe("추천 표현 카드", () => {
  const suggestion = { ...keepInTouch, exampleKo: "우리 계속 연락하자." };
  const session = (value: typeof keepInTouch & { exampleKo?: string | null } = suggestion) => {
    const base = personalizedDoubleReward.session;
    return { ...base, turns: base.turns.map((turn) => turn.suggestedExpression ? { ...turn, suggestedExpression: value } : turn) };
  };

  test("표현, 한국어 뜻, 영어 예문, 예문 해석이 조작 없이 순서대로 보인다", async () => {
    await render(<NpcMissionConversation session={session()} />);
    expect(screen.getAllByText(/^(추천 표현|keep in touch|연락을 이어가다|Let's keep in touch\.|우리 계속 연락하자\.)$/)
      .map((node) => node.props.children).filter((text) => typeof text === "string")).toEqual([
      "추천 표현", suggestion.expression, suggestion.meaningKo, suggestion.exampleEn, suggestion.exampleKo
    ]);
    expect(screen.queryByText(/뜻 [▾▴]/)).toBeNull();
  });

  test("한국어가 비어 있어도 표현과 예문은 그대로 보인다", async () => {
    await render(<NpcMissionConversation session={session({ ...suggestion, meaningKo: " ", exampleKo: null })} />);
    expect(screen.getByText(suggestion.expression)).toBeOnTheScreen();
    expect(screen.getByText(suggestion.exampleEn)).toBeOnTheScreen();
    expect(screen.queryByText(suggestion.meaningKo)).toBeNull();
    expect(screen.queryByText(suggestion.exampleKo)).toBeNull();
  });
});
