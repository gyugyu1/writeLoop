import { fireEvent, render, screen } from "@testing-library/react-native";
import { NpcEpisodeNote, NpcExpressionHints, NpcMissionConversation, NpcTurnFeedback, npcExpressionHints } from "@/components/npc-mission-conversation";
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
