// 기록의 이웃 대화: 세션의 relationshipImpressionKo가 있으면 '현재' 관계 한 줄로 쓰고, 원본 대화·미션은 그대로 둔다.
import { render, screen } from "@testing-library/react-native";
import { RecordsNeighborsTab } from "@/components/records/records-neighbors-tab";
import { npcRelationImpression } from "@/lib/npc-friendship";
import type { NpcMissionSession } from "@/lib/types";
import { friendshipOf, cleared } from "../__fixtures__/npc-mission";

jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

const base: NpcMissionSession = { ...cleared, friendship: friendshipOf(3, "친한 이웃", 10, 15) };
const view = (session: NpcMissionSession) => render(
  <RecordsNeighborsTab groups={[[session.missionDate, [session]]]} loading={false} error="" refresh={jest.fn()} onOpenNotebook={jest.fn()} />
);

test("서버가 준 현재 인상 한 줄을 쓰고 기존 대화 기록은 그대로 보인다", async () => {
  await view({ ...base, relationshipTone: "reserved", relationshipImpressionKo: "늘 불러 주던 별명이 오늘은 들리지 않아요." });
  expect(screen.getByTestId(`records-neighbor-impression-${base.sessionId}`)).toHaveTextContent("늘 불러 주던 별명이 오늘은 들리지 않아요.");
  expect(screen.queryByText(npcRelationImpression(3))).toBeNull();
  expect(screen.getByText(base.missionTitleKo)).toBeOnTheScreen();
});

test("한 줄이 없는 서운한 세션은 기분별 대체 문구, 평소·옛 응답은 기존 친밀도 문구다", async () => {
  const first = await view({ ...base, relationshipTone: "distant" });
  expect(screen.getByTestId(`records-neighbor-impression-${base.sessionId}`)).toHaveTextContent("인사를 받아도 먼저 자리를 떠요.");
  await first.unmount();
  await view(base);
  expect(screen.getByTestId(`records-neighbor-impression-${base.sessionId}`)).toHaveTextContent(npcRelationImpression(3));
});
