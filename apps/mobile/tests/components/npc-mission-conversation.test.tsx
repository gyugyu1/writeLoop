import { fireEvent, render, screen } from "@testing-library/react-native";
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
  expect(label.parent).toHaveStyle({ minHeight: 48, justifyContent: "center", alignItems: "center" });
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

test("표현 힌트를 눌러 답장 칸에 넣는 보조는 유지된다(비활성이면 막힌다)", async () => {
  const onPick = jest.fn();
  await render(<NpcExpressionHints hints={["keep in touch"]} onPick={onPick} />);
  await fireEvent.press(screen.getByText("표현 힌트"));
  await fireEvent.press(screen.getByRole("button", { name: "keep in touch" }));
  expect(onPick).toHaveBeenCalledWith("keep in touch");
});

test("보낸 답장의 표현 팁(tipKo)은 접힌 '표현 힌트' 안에 있고 실전 활용 배지는 없다", async () => {
  const turn = personalizedDoubleReward.session.turns[personalizedDoubleReward.session.turns.length - 2];
  await render(<NpcTurnFeedback turn={{ ...turn, tipKo: "for 뒤에 받는 사람을 써요." }} />);
  expect(screen.queryByText("for 뒤에 받는 사람을 써요.")).toBeNull();
  await fireEvent.press(screen.getByText("표현 힌트"));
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

describe("써 볼 표현 칩: 꾹 눌러 한국어 뜻 보기", () => {
  const meanings = { [normalizeExpressionKey("keep in touch")]: "연락을 이어가다" };

  async function openChips(onPick = jest.fn()) {
    await render(<NpcExpressionHints hints={["keep in touch", "look forward to"]} onPick={onPick} meanings={meanings} />);
    await fireEvent.press(screen.getByRole("button", { name: "표현 힌트 펼치기" }));
    return onPick;
  }

  test("뜻이 있으면 머리 옆에 '꾹 누르면 한국어가 보여요' 안내가 보인다", async () => {
    await render(<NpcExpressionHints hints={["keep in touch"]} onPick={jest.fn()} meanings={meanings} />);
    expect(screen.getByText("꾹 누르면 한국어가 보여요")).toBeOnTheScreen();
  });

  test("뜻이 하나도 없으면 안내도 없다", async () => {
    await render(<NpcExpressionHints hints={["look forward to"]} onPick={jest.fn()} meanings={{}} />);
    expect(screen.queryByText("꾹 누르면 한국어가 보여요")).toBeNull();
  });

  test("짧게 탭하면 입력창에 넣고 뜻은 보이지 않는다", async () => {
    const onPick = await openChips();
    await fireEvent.press(screen.getByRole("button", { name: "keep in touch" }));
    expect(onPick).toHaveBeenCalledWith("keep in touch");
    expect(screen.queryByText("연락을 이어가다")).toBeNull();
  });

  test("꾹 누르는 동안 한국어 뜻이 보이고, 손을 떼면 사라지며, 입력창에는 들어가지 않는다", async () => {
    const onPick = await openChips();
    const chip = screen.getByRole("button", { name: "keep in touch" });
    await fireEvent(chip, "pressIn");
    await fireEvent(chip, "longPress");
    expect(screen.getByText("연락을 이어가다")).toBeOnTheScreen();
    await fireEvent(chip, "pressOut");
    // 손을 뗄 때 따라오는 탭은 입력창에 넣지 않는다
    await fireEvent.press(chip);
    expect(screen.queryByText("연락을 이어가다")).toBeNull();
    expect(onPick).not.toHaveBeenCalled();
    // 다음 짧은 탭은 다시 정상으로 넣는다
    await fireEvent.press(chip);
    expect(onPick).toHaveBeenCalledWith("keep in touch");
  });

  test("뜻이 없는 칩은 꾹 눌러도 빈 말풍선이 뜨지 않는다", async () => {
    const onPick = await openChips();
    const chip = screen.getByRole("button", { name: "look forward to" });
    await fireEvent(chip, "longPress");
    expect(screen.queryByTestId("npc-hint-meaning")).toBeNull();
    await fireEvent(chip, "pressOut");
    expect(onPick).not.toHaveBeenCalled();
  });

  test("뜻이 없는 칩은 onLongPress가 없어 꾹 누름 뒤에도 탭이 막히지 않아 입력창에 들어간다 (뜻이 있는 칩만 꾹 누름을 가로챈다)", async () => {
    const onPick = await openChips();
    const withoutMeaning = screen.getByRole("button", { name: "look forward to" });
    // 뜻이 없는 칩은 onLongPress가 없다: 꾹 누름 이벤트가 와도 반응하지 않아, 이어지는 탭(onPress)이 막히지 않는다
    await fireEvent(withoutMeaning, "pressIn");
    await fireEvent(withoutMeaning, "longPress");
    await fireEvent(withoutMeaning, "pressOut");
    await fireEvent.press(withoutMeaning);
    expect(onPick).toHaveBeenCalledWith("look forward to");
  });

  test("뜻은 서버 칩 뜻(suggestedPhraseHints)을 먼저, 없으면 NPC 턴의 추천 표현 뜻을 쓰고 옛 서버 응답도 안전하다", () => {
    const base = personalizedDoubleReward.session;
    expect(npcExpressionMeanings({ ...base, suggestedPhraseHints: undefined })[normalizeExpressionKey("keep in touch")]).toBe("연락을 이어가다");
    const withHints = { ...base, suggestedPhraseHints: [{ phraseEn: "Keep in  touch", meaningKo: "계속 연락하다" }] };
    expect(npcExpressionMeanings(withHints)[normalizeExpressionKey("keep in touch")]).toBe("계속 연락하다");
    expect(npcExpressionMeanings({ ...mission, suggestedPhraseHints: undefined })).toEqual({});
  });
});

describe("추천 표현 카드: 꾹 눌러 한국어 보기", () => {
  const suggestion = { ...keepInTouch, exampleKo: "우리 계속 연락하자." };
  const session = () => {
    const base = personalizedDoubleReward.session;
    return { ...base, turns: base.turns.map((turn) => turn.suggestedExpression ? { ...turn, suggestedExpression: suggestion } : turn) };
  };

  test("평소에는 한국어를 숨기고 안내만 보이며, 꾹 누르는 동안 뜻과 예문 번역이 보이고 손을 떼면 사라진다", async () => {
    await render(<NpcMissionConversation session={session()} holdToReveal />);
    expect(screen.getByText("추천 표현")).toBeOnTheScreen();
    expect(screen.getByText("꾹 누르면 한국어가 보여요")).toBeOnTheScreen();
    expect(screen.getByText("keep in touch")).toBeOnTheScreen();
    expect(screen.getByText("Let's keep in touch.")).toBeOnTheScreen();
    expect(screen.queryByText("연락을 이어가다")).toBeNull();
    const hold = screen.getByTestId("npc-suggestion-hold");
    // 화면 읽기 사용자는 꾹 누르지 않아도 한국어 뜻을 들을 수 있다
    expect(hold.props.accessibilityLabel).toContain("연락을 이어가다");
    expect(hold.props.accessibilityLabel).toContain("우리 계속 연락하자.");
    await fireEvent(hold, "longPress");
    expect(screen.getByText("연락을 이어가다")).toBeOnTheScreen();
    expect(screen.getByText("우리 계속 연락하자.")).toBeOnTheScreen();
    await fireEvent(hold, "pressOut");
    expect(screen.queryByText("연락을 이어가다")).toBeNull();
    expect(screen.queryByText("우리 계속 연락하자.")).toBeNull();
  });

  test("표현 저장은 꾹 누름 영역과 따로 짧게 탭해 저장된다", async () => {
    const onSave = jest.fn();
    const saves = { savedKeys: new Set<string>(), savingKeys: new Set<string>(), errors: {}, onSave };
    await render(<NpcMissionConversation session={session()} saves={saves} holdToReveal />);
    await fireEvent.press(screen.getByRole("button", { name: "keep in touch 표현 저장" }));
    expect(onSave).toHaveBeenCalledWith(suggestion);
  });

  test("기록 화면처럼 holdToReveal이 없으면 기존대로 뜻이 바로 보이고 안내는 없다", async () => {
    await render(<NpcMissionConversation session={session()} />);
    expect(screen.getByText("연락을 이어가다")).toBeOnTheScreen();
    expect(screen.queryByText("꾹 누르면 한국어가 보여요")).toBeNull();
  });

  test("한국어가 없는 추천 표현은 안내도 꾹 누름 영역도 없다", async () => {
    const base = personalizedDoubleReward.session;
    const bare = { ...base, turns: base.turns.map((turn) => turn.suggestedExpression ? { ...turn, suggestedExpression: { ...suggestion, meaningKo: "", exampleKo: null } } : turn) };
    await render(<NpcMissionConversation session={bare} holdToReveal />);
    expect(screen.queryByText("꾹 누르면 한국어가 보여요")).toBeNull();
    expect(screen.queryByTestId("npc-suggestion-hold")).toBeNull();
  });
});
