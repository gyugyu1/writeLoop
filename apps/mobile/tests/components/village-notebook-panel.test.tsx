import * as http from "@/lib/api/http";
import { getVillageNotebook as fetchNotebook } from "@/lib/api/village";
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import VillageNotebookSheet from "@/components/village-notebook/village-notebook-sheet";
import { claimVillageStampReward, getLoopPoints, getSavedExpressions, getVillageNotebook, saveExpression } from "@/lib/api";
import { setHomeReadUser } from "@/lib/api/home-read-cache";
import { npcRelationImpression } from "@/lib/npc-friendship";
import { npcRelationshipTone, resetNpcRelationships } from "@/lib/npc-relationship-cache";
import { getWeeklyLetterArchive, getWeeklyLetter, openWeeklyLetter } from "@/lib/api";
import type { VillageNotebook } from "@/lib/types";
import { completedStamps, nineStamps, notebook, tenStamps } from "../__fixtures__/village-notebook";

jest.mock("@/lib/auth-expiry", () => ({ currentAuthGeneration: () => 1 }));
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/api", () => ({
  getWeeklyLetterArchive: jest.fn(), getWeeklyLetter: jest.fn(), openWeeklyLetter: jest.fn(),
  ApiError: jest.requireActual("@/lib/api/http").ApiError,
  getVillageNotebook: jest.fn(), claimVillageStampReward: jest.fn(), getSavedExpressions: jest.fn(),
  saveExpression: jest.fn(), getLoopPoints: jest.fn()
}));

const onClose = jest.fn();
const onBalance = jest.fn();
const sheet = (userId: number | null = 7, visible = true) => (
  <VillageNotebookSheet visible={visible} userId={userId} onClose={onClose} onBalance={onBalance} />
);
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};
const reward = { activity: "villageStampCollection" as const, earned: 50, balance: 250, dailyLimitReached: false };

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getVillageNotebook).mockReset().mockResolvedValue(notebook());
  jest.mocked(claimVillageStampReward).mockReset();
  jest.mocked(getSavedExpressions).mockReset().mockResolvedValue([]);
  jest.mocked(saveExpression).mockReset();
  jest.mocked(getLoopPoints).mockReset();
});

async function openTab(name: string) {
  await fireEvent.press(screen.getByRole("tab", { name }));
}

test("주간 편지함은 읽기 전용 상세에서 추천 표현을 바로 저장한다", async () => {
  const week = "2026-11-30";
  jest.mocked(getWeeklyLetterArchive).mockResolvedValue([{ weekStartDate: week, headlineKo: "정원 이야기" }]);
  const suggestedExpression = { expression: "in bloom", meaningKo: "꽃이 핀", exampleEn: "The roses are in bloom." };
  jest.mocked(getWeeklyLetter).mockResolvedValue({ weekStartDate: week, opened: true, headlineKo: "정원 이야기",
    greetingKo: "반가워요.", bestLines: [], gentleHabitKo: "", gentleHabitExampleEn: "",
    masteredExpressions: ["walk home"], suggestedExpression, closingKo: "또 만나요.", loopReward: null });
  const saving = deferred<Awaited<ReturnType<typeof saveExpression>>>();
  jest.mocked(saveExpression).mockReturnValue(saving.promise);
  await render(sheet());
  await openTab("받은 엽서함");
  expect(getWeeklyLetterArchive).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText("주간 편지함"));
  await fireEvent.press(await screen.findByText("정원 이야기"));
  expect(getWeeklyLetter).toHaveBeenCalledWith(week);
  expect(openWeeklyLetter).not.toHaveBeenCalled();
  expect(screen.getByText("walk home")).toBeOnTheScreen();
  const save = screen.getByLabelText("in bloom 표현 저장");
  await fireEvent.press(save);
  await fireEvent.press(save);
  expect(saveExpression).toHaveBeenCalledTimes(1);
  expect(saveExpression).toHaveBeenCalledWith({ ...suggestedExpression, sourceType: "WEEKLY_LETTER" });
  await act(() => saving.resolve({} as never));
  expect(screen.getByText("✓ 저장됨")).toBeOnTheScreen();
});

test("열면 수첩을 한 번 조회하고 이웃 도감·우표북·받은 엽서함 세 탭을 보인다(도감이 먼저)", async () => {
  await render(sheet());
  expect(await screen.findByTestId("notebook-neighbors")).toBeOnTheScreen();
  expect(getVillageNotebook).toHaveBeenCalledTimes(1);
  expect(screen.getAllByRole("tab").map((tab) => tab.props.accessibilityLabel)).toEqual(["이웃 도감", "우표북", "받은 엽서함"]);
  expect(screen.getByRole("tab", { name: "이웃 도감" })).toBeSelected();
});

test("이웃 카드에 성격 라벨·한 줄 소개를 보이고, 없는 이웃(옛 서버 응답·상점 이웃)은 자연스럽게 생략한다", async () => {
  await render(sheet());
  await screen.findByTestId("notebook-neighbors");
  expect(screen.getByTestId("notebook-neighbor-personality-oliver")).toHaveTextContent("다정한 사색가");
  expect(screen.getByTestId("notebook-neighbor-personality-summary-oliver"))
    .toHaveTextContent("하늘과 바람을 천천히 살피며 따뜻한 시선으로 이야기를 건네는 이웃");
  // 헤이즐·상점 이웃은 성격 필드가 없다: 카드는 그대로 그려지고 성격 줄만 없다
  expect(screen.getByTestId("notebook-neighbor-hazel")).toBeOnTheScreen();
  expect(screen.queryByTestId("notebook-neighbor-personality-hazel")).toBeNull();
  expect(screen.queryByTestId("notebook-neighbor-personality-summary-hazel")).toBeNull();
  expect(screen.queryByTestId("notebook-neighbor-personality-arthur")).toBeNull();
  expect(screen.getByText("버섯을 길러요.")).toBeOnTheScreen();
});

/** 엽서함 카드마다 접어 둔 '표현 힌트'를 모두 연다(위에서부터) */
async function openAllHints() {
  for (let i = 0; i < 4 && screen.queryAllByRole("button", { name: "표현 힌트 펼치기" }).length > 0; i += 1) {
    await fireEvent.press(screen.getAllByRole("button", { name: "표현 힌트 펼치기" })[0]);
  }
}

test("이웃 도감은 6명을 정해진 순서로 보이고 대화 이웃은 관계 인상·연작 이야기를, 상점 이웃은 소개·엽서 수를 숫자 지표 없이 보인다", async () => {
  // 서버 순서가 뒤섞여도 올리버·헤이즐·아서·클로이·레오·셀린 순이다
  const shuffled = notebook();
  jest.mocked(getVillageNotebook).mockResolvedValue({ ...shuffled, neighbors: [...shuffled.neighbors].reverse() });
  await render(sheet());
  const list = await screen.findByTestId("notebook-neighbors");
  const names = within(list).getAllByRole("header").map((header) => header.children.join(""));
  expect(names).toEqual([
    "올리버 · 구름 우체부", "헤이즐 · 버섯 온실 원예가", "아서 · 가구점 주인", "클로이 · 옷집 점원", "레오 · 미용실 헤어 디자이너", "셀린 · 메이크업 아티스트"
  ]);

  const oliver = within(screen.getByTestId("notebook-neighbor-oliver"));
  expect(oliver.getByText("구름 위에서 편지를 배달해요.")).toBeOnTheScreen();
  expect(oliver.getByTestId("notebook-neighbor-impression-oliver")).toHaveTextContent(npcRelationImpression(2));
  expect(oliver.queryByText(/Lv\.|\d+ \/ \d+|MAX/)).toBeNull();
  expect(oliver.queryByText(/미션 클리어|실전 활용/)).toBeNull();
  expect(oliver.getByText("📖 사라진 편지")).toBeOnTheScreen();
  expect(oliver.getByText("이어지는 이야기")).toBeOnTheScreen();
  expect(oliver.getByText("📖 구름 배달길")).toBeOnTheScreen();
  expect(oliver.getAllByText("함께 나눈 이야기")).toHaveLength(1);
  expect(oliver.queryByText(/Day|에피소드 완주/)).toBeNull();
  expect(oliver.getByText("개봉한 엽서 3통 · 우표 수집 완료")).toBeOnTheScreen();

  const hazel = within(screen.getByTestId("notebook-neighbor-hazel"));
  expect(hazel.getByTestId("notebook-neighbor-impression-hazel")).toHaveTextContent(npcRelationImpression(5));
  expect(hazel.queryByText(/Lv\.|MAX/)).toBeNull();
  // 시작하지 않은 '첫 번째 싹'은 보이지 않고, 겪은 '두 번째 싹'만 보인다
  expect(hazel.getAllByText("이어지는 이야기")).toHaveLength(1);
  expect(hazel.queryByText("📖 첫 번째 싹")).toBeNull();
  expect(hazel.queryByText(/Day|에피소드 완주/)).toBeNull();

  const arthur = within(screen.getByTestId("notebook-neighbor-arthur"));
  expect(arthur.getByText("아서의 가게 소개")).toBeOnTheScreen();
  expect(arthur.getByText("개봉한 엽서 1통 · 우표 수집 완료")).toBeOnTheScreen();
  expect(arthur.queryByText(/미션 클리어/)).toBeNull();
  expect(arthur.queryByText(/Day/)).toBeNull();
  expect(arthur.queryByTestId("notebook-neighbor-impression-arthur")).toBeNull();
  expect(within(screen.getByTestId("notebook-neighbor-chloe")).getByText("개봉한 엽서 0통")).toBeOnTheScreen();
});

describe("에피소드 추억 노트", () => {
  const oliverCard = () => within(screen.getByTestId("notebook-neighbor-oliver"));

  test("겪은 에피소드는 제목·함께한 날짜·상태만 접힌 카드로 보이고, 장면 기록은 펼치기 전에는 숨는다", async () => {
    await render(sheet());
    await screen.findByTestId("notebook-neighbors");
    const lost = within(screen.getByTestId("notebook-episode-oliver-oliver-lost-letter"));
    expect(lost.getByText("📖 사라진 편지")).toBeOnTheScreen();
    expect(lost.getByText("12월 3일 ~ 12월 4일")).toBeOnTheScreen();
    expect(lost.getByText("이어지는 이야기")).toBeOnTheScreen();
    // 여러 날에 걸친 기록은 첫날~마지막 날(같은 날 장면이 둘이어도 날짜는 처음과 끝만 적는다)
    const route = within(screen.getByTestId("notebook-episode-oliver-oliver-cloud-route"));
    expect(route.getByText("11월 30일 ~ 12월 1일")).toBeOnTheScreen();
    expect(route.getByText("함께 나눈 이야기")).toBeOnTheScreen();
    // 버튼 이름에 날짜 범위와 상태가 함께 담겨 화면 낭독기가 카드 내용을 읽는다
    const toggle = oliverCard().getByRole("button", { name: "사라진 편지, 12월 3일 ~ 12월 4일, 이어지는 이야기, 기록 펼치기" });
    expect(toggle).toBeCollapsed();
    expect(oliverCard().getByRole("button", { name: "구름 배달길, 11월 30일 ~ 12월 1일, 함께 나눈 이야기, 기록 펼치기" })).toBeCollapsed();
    expect(screen.queryByTestId("notebook-episode-entries-oliver-oliver-lost-letter")).toBeNull();
    expect(screen.queryByText("12월 3일 · 안개 속 봉투")).toBeNull();
  });

  test("카드를 누르면 장면별 날짜 · 소제목과 한 줄 기록이 순서대로 펼쳐지고, 다시 누르면 접힌다", async () => {
    await render(sheet());
    await screen.findByTestId("notebook-neighbors");
    await fireEvent.press(oliverCard().getByRole("button", { name: "사라진 편지, 12월 3일 ~ 12월 4일, 이어지는 이야기, 기록 펼치기" }));
    const entries = within(screen.getByTestId("notebook-episode-entries-oliver-oliver-lost-letter"));
    expect(entries.getByText("12월 3일 · 안개 속 봉투")).toBeOnTheScreen();
    expect(entries.getByText("I found an old envelope near the mailbox.")).toBeOnTheScreen();
    expect(entries.getByText("12월 4일 · 우체통 옆 발자국")).toBeOnTheScreen();
    expect(entries.getByText("We followed small footprints to the post office.")).toBeOnTheScreen();
    const heads = screen.getAllByText(/^12월 \d일 · /).map((node) => node.children.join(""));
    expect(heads).toEqual(["12월 3일 · 안개 속 봉투", "12월 4일 · 우체통 옆 발자국"]);
    const toggle = oliverCard().getByRole("button", { name: "사라진 편지, 12월 3일 ~ 12월 4일, 이어지는 이야기, 기록 접기" });
    expect(toggle).toBeExpanded();
    // 다른 에피소드 카드는 그대로 접혀 있다
    expect(screen.queryByTestId("notebook-episode-entries-oliver-oliver-cloud-route")).toBeNull();
    await fireEvent.press(toggle);
    expect(screen.queryByTestId("notebook-episode-entries-oliver-oliver-lost-letter")).toBeNull();
    expect(screen.queryByText("12월 3일 · 안개 속 봉투")).toBeNull();
  });

  test("시작하지 않은 에피소드는 보이지 않고, 겪은 에피소드가 없는 이웃은 에피소드 칸이 없다", async () => {
    const view = await render(sheet());
    await screen.findByTestId("notebook-neighbors");
    expect(screen.queryByText("📖 첫 번째 싹")).toBeNull();
    expect(screen.queryByTestId("notebook-episode-hazel-hazel-a")).toBeNull();
    expect(screen.getAllByTestId(/^notebook-episode-[a-z]+-[a-z-]+$/).map((node) => node.props.testID)).toEqual([
      "notebook-episode-oliver-oliver-lost-letter", "notebook-episode-oliver-oliver-cloud-route", "notebook-episode-hazel-hazel-b"
    ]);
    // 서버가 진행 일수 0이어도 기록이 있으면(드문 불일치) 겪은 이야기로 보인다
    const base = notebook();
    const hazel = { ...base.neighbors[1], episodes: [{
      key: "hazel-a", titleKo: "첫 번째 싹", clearedDays: 0, completed: false,
      entries: [{ date: "2026-12-05", sceneTitleKo: "작은 화분", note: "A tiny sprout appeared." }]
    }] };
    jest.mocked(getVillageNotebook).mockResolvedValue({ ...base, neighbors: [base.neighbors[0], hazel, ...base.neighbors.slice(2)] });
    await view.rerender(sheet(8));
    expect(await screen.findByText("12월 5일")).toBeOnTheScreen();
    expect(screen.getByText("📖 첫 번째 싹")).toBeOnTheScreen();
  });

  test("상점 이웃 미니 에피소드와 주민 시즌 2 에피소드도 같은 추억 노트로 보인다(이웃 종류로 거르지 않는다, 2026-12-11 L2)", async () => {
    const base = notebook();
    const oliver = { ...base.neighbors[0], episodes: [...base.neighbors[0].episodes, {
      key: "oliver-s2-sky-map", titleKo: "하늘 지도", clearedDays: 1, completed: false,
      entries: [{ date: "2026-12-10", sceneTitleKo: "접힌 지도", note: "We unfolded an old sky map." }]
    }] };
    const arthur = { ...base.neighbors.find((neighbor) => neighbor.id === "arthur")!, episodes: [{
      key: "arthur-mini-oak-chair", titleKo: "참나무 의자", clearedDays: 2, completed: true,
      entries: [{ date: "2026-12-08", sceneTitleKo: "나뭇결 고르기", note: "We picked a warm oak board." },
        { date: "2026-12-09", sceneTitleKo: "마지막 사포질", note: "The chair felt smooth at last." }]
    }] };
    const bruno = { id: "bruno", nameKo: "브루노", roleKo: "건축 장인", introKo: "", hasDialogue: true, openedPostcardCount: 0, stampCollected: false,
      friendship: null, clearedMissionCount: 0, practicedExpressionCount: 0, episodes: [{
        key: "bruno-mini-bench", titleKo: "광장 벤치", clearedDays: 1, completed: false, entries: []
      }] };
    jest.mocked(getVillageNotebook).mockResolvedValue({ ...base, neighbors: [oliver, ...base.neighbors.slice(1).map((neighbor) =>
      neighbor.id === "arthur" ? arthur : neighbor), bruno] });
    await render(sheet());
    await screen.findByTestId("notebook-neighbors");
    expect(within(screen.getByTestId("notebook-episode-oliver-oliver-s2-sky-map")).getByText("📖 하늘 지도")).toBeOnTheScreen();
    const chair = within(screen.getByTestId("notebook-episode-arthur-arthur-mini-oak-chair"));
    expect(chair.getByText("📖 참나무 의자")).toBeOnTheScreen();
    expect(chair.getByText("12월 8일 ~ 12월 9일")).toBeOnTheScreen();
    expect(chair.getByText("함께 나눈 이야기")).toBeOnTheScreen();
    await fireEvent.press(within(screen.getByTestId("notebook-neighbor-arthur"))
      .getByRole("button", { name: "참나무 의자, 12월 8일 ~ 12월 9일, 함께 나눈 이야기, 기록 펼치기" }));
    expect(within(screen.getByTestId("notebook-episode-entries-arthur-arthur-mini-oak-chair")).getByText("12월 9일 · 마지막 사포질")).toBeOnTheScreen();
    const bench = within(screen.getByTestId("notebook-episode-bruno-bruno-mini-bench"));
    expect(bench.getByText("📖 광장 벤치")).toBeOnTheScreen();
    expect(bench.getByText("이어지는 이야기")).toBeOnTheScreen();
    expect(screen.queryByText(/Day|에피소드 완주/)).toBeNull();
  });

  test("entries가 없거나 비어 있는 옛 서버 응답은 깨지지 않고 제목·상태만 보이며 펼치기 버튼이 없다", async () => {
    const view = await render(sheet());
    await screen.findByTestId("notebook-neighbors");
    const legacy = within(screen.getByTestId("notebook-episode-hazel-hazel-b"));
    expect(legacy.getByText("📖 두 번째 싹")).toBeOnTheScreen();
    expect(legacy.getByText("이어지는 이야기")).toBeOnTheScreen();
    expect(legacy.queryByRole("button")).toBeNull();
    expect(legacy.queryByText(/\d월 \d일/)).toBeNull();

    const base = notebook();
    const empty = { ...base.neighbors[1], episodes: [{ key: "hazel-b", titleKo: "두 번째 싹", clearedDays: 1, completed: true, entries: [] }] };
    jest.mocked(getVillageNotebook).mockResolvedValue({ ...base, neighbors: [base.neighbors[0], empty, ...base.neighbors.slice(2)] });
    await view.rerender(sheet(9));
    const done = within(screen.getByTestId("notebook-episode-hazel-hazel-b"));
    expect(await done.findByText("함께 나눈 이야기")).toBeOnTheScreen();
    expect(done.queryByRole("button")).toBeNull();
  });

  test("진행 일수·완주·예고·남은 일수 같은 게임 지표는 접어도 펼쳐도 보이지 않는다", async () => {
    await render(sheet());
    await screen.findByTestId("notebook-neighbors");
    const meta = /Day|\d\s*\/\s*3|완주|예고|다음 이야기|남은|클리어|\d+일째|\d+일차/;
    expect(screen.queryByText(meta)).toBeNull();
    for (const name of [
      "사라진 편지, 12월 3일 ~ 12월 4일, 이어지는 이야기, 기록 펼치기",
      "구름 배달길, 11월 30일 ~ 12월 1일, 함께 나눈 이야기, 기록 펼치기"
    ]) {
      await fireEvent.press(screen.getByRole("button", { name }));
    }
    expect(screen.getByTestId("notebook-episode-entries-oliver-oliver-cloud-route")).toBeOnTheScreen();
    expect(screen.queryByText(meta)).toBeNull();
  });
});

test("우표북은 수집한 우표는 소인(개봉 수)·한 줄 첫 수집 날짜로, 못 모은 우표는 잠금·힌트로 보인다", async () => {
  await render(sheet());
  await screen.findByTestId("notebook-neighbors");
  await openTab("우표북");
  expect(screen.getByRole("tab", { name: "우표북" })).toBeSelected();
  expect(screen.getByText("우표 2/6")).toBeOnTheScreen();
  expect(screen.getByText("모든 이웃의 엽서를 열면 우표북이 완성되고, 마을이 작은 답례를 준비해 둬요.")).toBeOnTheScreen();
  expect(screen.queryByText(/\+\d+룹/)).toBeNull();
  expect(screen.queryByTestId("notebook-stamp-complete-badge")).toBeNull();
  expect(screen.queryByTestId("notebook-claim-button")).toBeNull();
  const oliver = within(screen.getByTestId("notebook-stamp-oliver"));
  expect(oliver.getByTestId("notebook-stamp-postmark-oliver")).toBeOnTheScreen();
  expect(oliver.getByText("3통")).toBeOnTheScreen();
  expect(oliver.getByText("NO.01")).toBeOnTheScreen();
  expect(oliver.getByText("올리버")).toBeOnTheScreen();
  // 날짜는 한 텍스트·한 줄(2026.11.30)이라 '일'만 다음 줄로 끊기지 않는다
  const date = oliver.getByText("첫 수집 2026.11.30");
  expect(date.props.numberOfLines).toBe(1);
  expect(screen.getByLabelText("올리버 우표 수집 완료, 엽서 3통 개봉")).toBeOnTheScreen();
  const hazel = within(screen.getByTestId("notebook-stamp-hazel"));
  expect(hazel.queryByTestId("notebook-stamp-postmark-hazel")).toBeNull();
  expect(hazel.queryByText("?")).toBeNull();
  expect(hazel.getByText("🔒")).toBeOnTheScreen();
  expect(hazel.getByText("NO.02")).toBeOnTheScreen();
  expect(hazel.getByText("헤이즐")).toBeOnTheScreen();
  expect(hazel.getByText("엽서 개봉 시 수집")).toBeOnTheScreen();
  expect(screen.getByLabelText("헤이즐 우표, 아직 모으지 못했어요")).toBeOnTheScreen();
  expect(screen.getAllByTestId(/^notebook-stamp-(oliver|hazel|arthur|chloe|leo|celine)$/)).toHaveLength(6);
});

test("우표 6칸은 올리버·헤이즐·아서·클로이·레오·셀린 순으로 NO.01~NO.06 번호를 달고, 서버 순서가 뒤섞여도 같다", async () => {
  const done = completedStamps(true);
  jest.mocked(getVillageNotebook).mockResolvedValue(notebook({ stamps: { ...done, items: [...done.items].reverse() } }));
  await render(sheet());
  await screen.findByTestId("notebook-neighbors");
  await openTab("우표북");
  const cells = screen.getAllByTestId(/^notebook-stamp-(oliver|hazel|arthur|chloe|leo|celine)$/);
  expect(cells.map((cell) => cell.props.testID.replace("notebook-stamp-", ""))).toEqual(["oliver", "hazel", "arthur", "chloe", "leo", "celine"]);
  ["NO.01", "NO.02", "NO.03", "NO.04", "NO.05", "NO.06"].forEach((number, index) => {
    expect(within(cells[index]).getByText(number)).toBeOnTheScreen();
    expect(within(cells[index]).getByText("첫 수집 " + ["2026.11.30", "2026.12.01", "2026.12.02", "2026.12.03", "2026.12.04", "2026.12.05"][index])).toBeOnTheScreen();
  });
  expect(within(cells[5]).getByText("2통")).toBeOnTheScreen();
});

test("이웃 도감 카드 머리에 우표와 같은 일러스트의 미니 초상화가 6명 모두 붙는다", async () => {
  await render(sheet());
  const list = await screen.findByTestId("notebook-neighbors");
  expect(within(list).getAllByTestId(/^notebook-neighbor-portrait-/)).toHaveLength(6);
  expect(within(screen.getByTestId("notebook-neighbor-leo")).getByTestId("notebook-neighbor-portrait-leo")).toBeOnTheScreen();
});

test("6종을 모았지만 보상을 못 받았으면 완성 배지와 보상 버튼이 보이고, 눌러 받으면 마을 답례 배너·잔액 교체가 한 번 일어난다", async () => {
  jest.mocked(getVillageNotebook).mockResolvedValue(notebook({ stamps: completedStamps(false) }));
  jest.mocked(claimVillageStampReward).mockResolvedValue(reward);
  await render(sheet());
  await screen.findByTestId("notebook-neighbors");
  await openTab("우표북");
  expect(screen.getByTestId("notebook-stamp-complete-badge")).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: "답례 받기" }));
  expect(claimVillageStampReward).toHaveBeenCalledTimes(1);
  expect(await screen.findByTestId("notebook-claim-banner")).toBeOnTheScreen();
  expect(screen.getByText("우표가 모여 마을 답례가 도착했어요.")).toBeOnTheScreen();
  expect(screen.queryByText(/\+\d+룹|쌓였어요/)).toBeNull();
  expect(onBalance).toHaveBeenCalledTimes(1);
  expect(onBalance).toHaveBeenCalledWith(250);
  expect(screen.queryByRole("button", { name: "답례 받기" })).toBeNull();
  expect(getLoopPoints).not.toHaveBeenCalled();
});

test("보상 버튼을 연달아 눌러도 수령 요청은 한 번이다", async () => {
  const pending = deferred<typeof reward>();
  jest.mocked(getVillageNotebook).mockResolvedValue(notebook({ stamps: completedStamps(false) }));
  jest.mocked(claimVillageStampReward).mockReturnValue(pending.promise);
  await render(sheet());
  await screen.findByTestId("notebook-neighbors");
  await openTab("우표북");
  const button = screen.getByRole("button", { name: "답례 받기" });
  await fireEvent.press(button);
  await fireEvent.press(button);
  expect(claimVillageStampReward).toHaveBeenCalledTimes(1);
  await act(async () => pending.resolve(reward));
  expect(onBalance).toHaveBeenCalledTimes(1);
});

test("이미 받은 계정이면 버튼이 없고 수령 완료 안내만 보인다. 수령 응답이 reward null이어도 잔액·배너는 바뀌지 않는다", async () => {
  jest.mocked(getVillageNotebook).mockResolvedValue(notebook({ stamps: completedStamps(true) }));
  await render(sheet());
  await screen.findByTestId("notebook-neighbors");
  await openTab("우표북");
  expect(screen.getByTestId("notebook-stamp-complete-badge")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "답례 받기" })).toBeNull();
  expect(screen.getByText("우표북 완성 답례를 받았어요.")).toBeOnTheScreen();
});

test("수령 응답이 reward null(다른 기기에서 이미 받음)이면 배너·잔액 없이 버튼만 사라진다", async () => {
  jest.mocked(getVillageNotebook).mockResolvedValue(notebook({ stamps: completedStamps(false) }));
  jest.mocked(claimVillageStampReward).mockResolvedValue(null);
  await render(sheet());
  await screen.findByTestId("notebook-neighbors");
  await openTab("우표북");
  await fireEvent.press(screen.getByRole("button", { name: "답례 받기" }));
  expect(await screen.findByText("우표북 완성 답례를 받았어요.")).toBeOnTheScreen();
  expect(screen.queryByTestId("notebook-claim-banner")).toBeNull();
  expect(onBalance).not.toHaveBeenCalled();
});

test("수령 요청이 실패하면 안내하고 수첩을 다시 읽어 받은 상태면 잔액을 서버에서 다시 읽는다", async () => {
  jest.mocked(getVillageNotebook).mockResolvedValueOnce(notebook({ stamps: completedStamps(false) }))
    .mockResolvedValueOnce(notebook({ stamps: completedStamps(true) }));
  jest.mocked(claimVillageStampReward).mockRejectedValue(new Error("연결이 끊겼어요."));
  jest.mocked(getLoopPoints).mockResolvedValue({ balance: 300 } as never);
  await render(sheet());
  await screen.findByTestId("notebook-neighbors");
  await openTab("우표북");
  await fireEvent.press(screen.getByRole("button", { name: "답례 받기" }));
  expect(await screen.findByText("우표북 완성 답례를 받았어요.")).toBeOnTheScreen();
  expect(onBalance).toHaveBeenCalledWith(300);
  expect(screen.queryByText("연결이 끊겼어요.")).toBeNull();
});

test("수령이 실패하고 아직 못 받았으면 오류 안내를 남기고 다시 누를 수 있다", async () => {
  jest.mocked(getVillageNotebook).mockResolvedValue(notebook({ stamps: completedStamps(false) }));
  jest.mocked(claimVillageStampReward).mockRejectedValueOnce(new Error("서버가 바빠요.")).mockResolvedValueOnce(reward);
  await render(sheet());
  await screen.findByTestId("notebook-neighbors");
  await openTab("우표북");
  await fireEvent.press(screen.getByRole("button", { name: "답례 받기" }));
  expect(await screen.findByText("서버가 바빠요.")).toBeOnTheScreen();
  expect(onBalance).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "답례 받기" }));
  expect(await screen.findByTestId("notebook-claim-banner")).toBeOnTheScreen();
  expect(onBalance).toHaveBeenCalledTimes(1);
});

test("받은 엽서함은 최신순으로 영어 본문을 보이고 번역은 처음 숨겨 토글한다", async () => {
  await render(sheet());
  await screen.findByTestId("notebook-neighbors");
  await openTab("받은 엽서함");
  const list = screen.getByTestId("notebook-postcards");
  expect(within(list).getAllByRole("header").map((header) => header.children.join(""))).toEqual(["아서 · 가구점 주인", "올리버 · 구름 우체부"]);
  expect(screen.getByText("The new sofa is in. Come and see!")).toBeOnTheScreen();
  // 추천 표현은 카드마다 접힌 '표현 힌트' 안에 있다('오늘의 표현' 머리글 없음)
  expect(screen.getAllByRole("button", { name: "표현 힌트 펼치기" })).toHaveLength(2);
  expect(screen.queryByText("Come and see")).toBeNull();
  expect(screen.queryByText("오늘의 표현")).toBeNull();
  expect(screen.getByText("2026년 12월 4일")).toBeOnTheScreen();
  expect(screen.queryByText("새 소파가 들어왔어. 와서 봐!")).toBeNull();
  const toggles = screen.getAllByRole("button", { name: "번역 보기" });
  expect(toggles).toHaveLength(2);
  expect(toggles[0]).toBeCollapsed();
  await fireEvent.press(toggles[0]);
  expect(screen.getByText("새 소파가 들어왔어. 와서 봐!")).toBeOnTheScreen();
  expect(screen.queryByText("구름 위에서 좋은 아침!")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "번역 숨기기" }));
  expect(screen.queryByText("새 소파가 들어왔어. 와서 봐!")).toBeNull();
});

test("추천 표현은 한 번 누르면 VILLAGE_POSTCARD 출처로 저장되고 저장 중에는 한 번만 요청한다", async () => {
  const pending = deferred<never>();
  jest.mocked(saveExpression).mockReturnValue(pending.promise);
  await render(sheet());
  await screen.findByTestId("notebook-neighbors");
  await openTab("받은 엽서함");
  await openAllHints();
  const button = screen.getByRole("button", { name: "Come and see 표현 저장" });
  await fireEvent.press(button);
  await fireEvent.press(button);
  expect(saveExpression).toHaveBeenCalledTimes(1);
  expect(saveExpression).toHaveBeenCalledWith({
    expression: "Come and see", meaningKo: "와서 봐", exampleEn: "Come and see my room.", sourceType: "VILLAGE_POSTCARD"
  });
  await act(async () => pending.resolve({} as never));
  expect(await screen.findByText("✓ 저장됨")).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Good morning 표현 저장" })).toBeOnTheScreen();
});

test("이미 내 표현함에 있는 표현은 정규화해 대조해 저장됨으로 복원한다", async () => {
  jest.mocked(getSavedExpressions).mockResolvedValue([{ expression: "  good   MORNING " }] as never);
  await render(sheet());
  await screen.findByTestId("notebook-neighbors");
  await openTab("받은 엽서함");
  await openAllHints();
  expect(await screen.findByText("✓ 저장됨")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Good morning 표현 저장" })).toBeNull();
  expect(screen.getByRole("button", { name: "Come and see 표현 저장" })).toBeOnTheScreen();
});

test("저장에 실패하면 그 카드 안에 안내하고 다시 누를 수 있다", async () => {
  jest.mocked(saveExpression).mockRejectedValueOnce(new Error("서버가 바빠요.")).mockResolvedValueOnce({} as never);
  await render(sheet());
  await screen.findByTestId("notebook-neighbors");
  await openTab("받은 엽서함");
  await openAllHints();
  await fireEvent.press(screen.getByRole("button", { name: "Come and see 표현 저장" }));
  expect(await screen.findByText("표현을 저장하지 못했어요. 서버가 바빠요.")).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: "Come and see 표현 저장" }));
  expect(await screen.findByText("✓ 저장됨")).toBeOnTheScreen();
  expect(screen.queryByText(/저장하지 못했어요/)).toBeNull();
});

test("열어 본 엽서가 없으면 빈 상태 안내를 보인다", async () => {
  jest.mocked(getVillageNotebook).mockResolvedValue(notebook({ postcards: [] }));
  await render(sheet());
  await screen.findByTestId("notebook-neighbors");
  await openTab("받은 엽서함");
  expect(screen.getByTestId("notebook-postcards-empty")).toBeOnTheScreen();
  expect(screen.getByText("아직 열어 본 엽서가 없어요")).toBeOnTheScreen();
});

test("불러오기에 실패하면 안내와 다시 불러오기 버튼을 보이고, 다시 누르면 이어서 보인다", async () => {
  jest.mocked(getVillageNotebook).mockRejectedValueOnce(new Error("offline"));
  await render(sheet());
  expect(await screen.findByText("offline")).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: "다시 불러오기" }));
  expect(await screen.findByTestId("notebook-neighbors")).toBeOnTheScreen();
  expect(screen.queryByText("offline")).toBeNull();
});

test("닫기 버튼은 onClose를 부르고, 닫혀 있거나 손님이면 아무것도 부르지 않는다", async () => {
  const view = await render(sheet());
  await screen.findByTestId("notebook-neighbors");
  await fireEvent.press(screen.getByRole("button", { name: "닫기" }));
  expect(onClose).toHaveBeenCalledTimes(1);
  jest.mocked(getVillageNotebook).mockClear();
  await view.rerender(sheet(7, false));
  await view.rerender(sheet(null, true));
  expect(screen.queryByTestId("village-notebook")).toBeNull();
  expect(getVillageNotebook).not.toHaveBeenCalled();
});

test("계정이 바뀌면 앞 계정의 수첩·저장 상태를 지우고 새 계정으로 다시 불러온다", async () => {
  jest.mocked(saveExpression).mockResolvedValue({} as never);
  const view = await render(sheet(7));
  await screen.findByTestId("notebook-neighbors");
  await openTab("받은 엽서함");
  await openAllHints();
  await fireEvent.press(screen.getByRole("button", { name: "Come and see 표현 저장" }));
  await screen.findByText("✓ 저장됨");
  const other: VillageNotebook = notebook({ postcards: [], neighbors: [{ ...notebook().neighbors[0], introKo: "다른 계정의 올리버" }] });
  jest.mocked(getVillageNotebook).mockResolvedValue(other);
  await view.rerender(sheet(8));
  expect(await screen.findByText("다른 계정의 올리버")).toBeOnTheScreen();
  expect(screen.getByRole("tab", { name: "이웃 도감" })).toBeSelected();
  expect(screen.queryByText("✓ 저장됨")).toBeNull();
  expect(getVillageNotebook).toHaveBeenCalledTimes(2);
});

test("계정이 바뀐 뒤에 도착한 앞 계정의 수첩·수령 응답은 버린다(잔액도 바꾸지 않는다)", async () => {
  const lateNotebook = deferred<VillageNotebook>();
  jest.mocked(getVillageNotebook).mockReturnValueOnce(lateNotebook.promise);
  const view = await render(sheet(7));
  jest.mocked(getVillageNotebook).mockResolvedValue(notebook({ postcards: [] }));
  await view.rerender(sheet(8));
  await act(async () => lateNotebook.resolve(notebook({ neighbors: [{ ...notebook().neighbors[0], introKo: "앞 계정" }] })));
  expect(screen.queryByText("앞 계정")).toBeNull();
  expect(screen.getByText("구름 위에서 편지를 배달해요.")).toBeOnTheScreen();

  // 수령 응답이 계정이 바뀐 뒤에 도착해도 잔액을 바꾸지 않는다
  const lateClaim = deferred<typeof reward>();
  jest.mocked(getVillageNotebook).mockResolvedValue(notebook({ stamps: completedStamps(false) }));
  jest.mocked(claimVillageStampReward).mockReturnValue(lateClaim.promise);
  await view.rerender(sheet(9));
  await screen.findByTestId("notebook-neighbors");
  await openTab("우표북");
  await fireEvent.press(screen.getByRole("button", { name: "답례 받기" }));
  jest.mocked(getVillageNotebook).mockResolvedValue(notebook({ postcards: [] }));
  await view.rerender(sheet(10));
  await act(async () => lateClaim.resolve(reward));
  expect(onBalance).not.toHaveBeenCalled();
  expect(screen.queryByTestId("notebook-claim-banner")).toBeNull();
});

// ---------- 9종 단계식 우표북(2026-12-05: 6종 +50룹은 그대로, 9종 +80룹을 더함) ----------
describe("9종 단계식 우표북", () => {
  const milestone = (count: number) => within(screen.getByTestId(`notebook-stamp-milestone-${count}`));

  test("우표 9칸은 마일로·루나·카일이 NO.07~NO.09로 뒤에 붙고, 단계 줄에 6종 받음·9종 진행이 보인다", async () => {
    jest.mocked(getVillageNotebook).mockResolvedValue(notebook({ stamps: nineStamps(7, { six: true, nine: false }) }));
    await render(sheet());
    await screen.findByTestId("notebook-neighbors");
    await openTab("우표북");
    expect(screen.getByText("우표 7/9")).toBeOnTheScreen();
    for (const [id, number] of [["milo", "NO.07"], ["luna", "NO.08"], ["kyle", "NO.09"]]) {
      expect(within(screen.getByTestId(`notebook-stamp-${id}`)).getByText(number)).toBeOnTheScreen();
    }
    expect(milestone(6).getByText("받음")).toBeOnTheScreen();
    expect(milestone(9).getByText("7/9")).toBeOnTheScreen();
    expect(screen.getByText("모든 이웃의 엽서를 열면 우표북이 완성되고, 마을이 작은 답례를 준비해 둬요.")).toBeOnTheScreen();
    expect(screen.queryByTestId("notebook-stamp-complete-badge")).toBeNull();
    expect(screen.queryByTestId("notebook-claim-button")).toBeNull();
    expect(screen.queryByText("우표북 완성 답례를 받았어요.")).toBeNull();
  });

  test("6종을 모아 아직 못 받았으면 +50룹 버튼으로 6종 단계를 받고, 9종 단계는 진행 중으로 남는다", async () => {
    jest.mocked(getVillageNotebook).mockResolvedValue(notebook({ stamps: nineStamps(6, { six: false, nine: false }) }));
    jest.mocked(claimVillageStampReward).mockResolvedValue(reward);
    await render(sheet());
    await screen.findByTestId("notebook-neighbors");
    await openTab("우표북");
    expect(milestone(6).getByText("받을 수 있어요")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "답례 받기" }));
    expect(await screen.findByText("우표가 모여 마을 답례가 도착했어요.")).toBeOnTheScreen();
    expect(screen.getByText("우표 6종을 모았어요.")).toBeOnTheScreen();
    expect(onBalance).toHaveBeenCalledWith(250);
    expect(milestone(6).getByText("받음")).toBeOnTheScreen();
    expect(milestone(9).getByText("6/9")).toBeOnTheScreen();
    expect(screen.queryByTestId("notebook-claim-button")).toBeNull();
  });

  test("9종을 다 모으면 완성 배지와 +80룹 버튼이 보이고, 받으면 9종 보너스 배너가 뜬다", async () => {
    jest.mocked(getVillageNotebook).mockResolvedValue(notebook({ stamps: nineStamps(9, { six: true, nine: false }) }));
    jest.mocked(claimVillageStampReward).mockResolvedValue({ ...reward, earned: 80, balance: 330 });
    await render(sheet());
    await screen.findByTestId("notebook-neighbors");
    await openTab("우표북");
    expect(screen.getByTestId("notebook-stamp-complete-badge")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "답례 받기" }));
    expect(claimVillageStampReward).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("우표가 모여 마을 답례가 도착했어요.")).toBeOnTheScreen();
    expect(screen.getByText("우표 9종을 모았어요.")).toBeOnTheScreen();
    expect(onBalance).toHaveBeenCalledWith(330);
    expect(milestone(9).getByText("받음")).toBeOnTheScreen();
    expect(screen.queryByTestId("notebook-claim-button")).toBeNull();
  });

  test("두 단계를 모두 받았으면 버튼 없이 완성 배지와 수령 완료 안내만 보인다", async () => {
    jest.mocked(getVillageNotebook).mockResolvedValue(notebook({ stamps: nineStamps(9, { six: true, nine: true }) }));
    await render(sheet());
    await screen.findByTestId("notebook-neighbors");
    await openTab("우표북");
    expect(screen.getByTestId("notebook-stamp-complete-badge")).toBeOnTheScreen();
    expect(screen.queryByTestId("notebook-claim-button")).toBeNull();
    expect(screen.getByText("우표북 완성 답례를 받았어요.")).toBeOnTheScreen();
  });

  test("옛 서버(단계 필드 없음)는 단계 줄 없이 예전처럼 전체 완성 안내를 보인다", async () => {
    await render(sheet());
    await screen.findByTestId("notebook-neighbors");
    await openTab("우표북");
    expect(screen.queryByTestId("notebook-stamp-milestones")).toBeNull();
    expect(screen.getByText("모든 이웃의 엽서를 열면 우표북이 완성되고, 마을이 작은 답례를 준비해 둬요.")).toBeOnTheScreen();
  });

  test("수령 응답을 잃었을 때 다시 읽은 수첩에서 그 단계(6종)를 받았으면 잔액을 서버에서 다시 읽는다", async () => {
    jest.mocked(getVillageNotebook).mockResolvedValueOnce(notebook({ stamps: nineStamps(6, { six: false, nine: false }) }))
      .mockResolvedValueOnce(notebook({ stamps: nineStamps(6, { six: true, nine: false }) }));
    jest.mocked(claimVillageStampReward).mockRejectedValue(new Error("연결이 끊겼어요."));
    jest.mocked(getLoopPoints).mockResolvedValue({ balance: 300 } as never);
    await render(sheet());
    await screen.findByTestId("notebook-neighbors");
    await openTab("우표북");
    await fireEvent.press(screen.getByRole("button", { name: "답례 받기" }));
    expect(await within(await screen.findByTestId("notebook-stamp-milestone-6")).findByText("받음")).toBeOnTheScreen();
    await act(async () => { await Promise.resolve(); });
    expect(onBalance).toHaveBeenCalledWith(300);
    expect(screen.queryByText("연결이 끊겼어요.")).toBeNull();
  });
});

describe("받은 애장품 기념 카드", () => {
  const keepsake = {
    key: "oliver-cloud-compass", nameKo: "올리버의 구름 나침반", nameEn: "Oliver's Cloud Compass",
    descriptionKo: "구름 위에서도 길을 잃지 않게 해 주는 나침반이에요.", receivedDate: "2026-12-06", futureFurnitureItemId: null
  };
  const withKeepsake = (patch: Partial<VillageNotebook["neighbors"][number]>) => {
    const base = notebook();
    return { ...base, neighbors: base.neighbors.map((neighbor) => (neighbor.id === "oliver" ? { ...neighbor, ...patch } : neighbor)) };
  };

  test("애장품을 받은 이웃 카드에는 이름·사연 한 줄·받은 날짜(M월 D일)가 따뜻한 기념 카드로 보인다", async () => {
    jest.mocked(getVillageNotebook).mockResolvedValue(withKeepsake({ keepsake }));
    await render(sheet());
    const card = within(await screen.findByTestId("notebook-keepsake-oliver"));
    expect(card.getByText("올리버의 구름 나침반")).toBeOnTheScreen();
    expect(card.getByText("구름 위에서도 길을 잃지 않게 해 주는 나침반이에요.")).toBeOnTheScreen();
    expect(card.getByText("12월 6일에 받았어요")).toBeOnTheScreen();
    // 카드는 올리버의 이웃 카드 안에만 있고, 점수·레벨 같은 게임 지표는 없다
    expect(within(screen.getByTestId("notebook-neighbor-oliver")).getByTestId("notebook-keepsake-oliver")).toBeOnTheScreen();
    expect(card.queryByText(/Lv\.|\d+ \/ \d+|[+＋]\s*\d|점수/)).toBeNull();
  });

  test("아직 애장품이 없는 이웃(null·필드 없음)에게는 빈 슬롯도 잠금 표시도 없다", async () => {
    jest.mocked(getVillageNotebook).mockResolvedValue(withKeepsake({ keepsake: null }));
    await render(sheet());
    await screen.findByTestId("notebook-neighbors");
    expect(screen.queryByTestId("notebook-keepsake-oliver")).toBeNull();
    expect(screen.queryByTestId("notebook-keepsake-hazel")).toBeNull(); // 필드 자체가 없는 이웃(옛 서버 응답)
    expect(screen.queryByText(/애장품/)).toBeNull();
    expect(screen.queryByText("🔒")).toBeNull();
  });

  test("받은 날짜나 사연이 비어 있어도 깨지지 않고 있는 것만 보인다", async () => {
    jest.mocked(getVillageNotebook).mockResolvedValue(withKeepsake({ keepsake: { ...keepsake, descriptionKo: "", receivedDate: "" } }));
    await render(sheet());
    const card = within(await screen.findByTestId("notebook-keepsake-oliver"));
    expect(card.getByText("올리버의 구름 나침반")).toBeOnTheScreen();
    expect(card.queryByText(/에 받았어요/)).toBeNull();
  });
});

// ---------- 브루노 10종 우표북(2026-12-07) ----------
describe("브루노 10종 우표북", () => {
  const brunoNeighbor = {
    id: "bruno", nameKo: "브루노", roleKo: "건축 장인", introKo: "나무를 다듬어요.", hasDialogue: false, openedPostcardCount: 1,
    stampCollected: true, friendship: null, clearedMissionCount: 0, practicedExpressionCount: 0, episodes: []
  };

  test("우표 10칸은 브루노가 NO.10으로 마지막에 붙고 그림·번호·이름이 보인다", async () => {
    jest.mocked(getVillageNotebook).mockResolvedValue(notebook({ stamps: tenStamps(10, { six: true, nine: true, ten: false }) }));
    await render(sheet());
    await screen.findByTestId("notebook-neighbors");
    await openTab("우표북");
    expect(screen.getByText("우표 10/10")).toBeOnTheScreen();
    const bruno = within(screen.getByTestId("notebook-stamp-bruno"));
    expect(bruno.getByText("NO.10")).toBeOnTheScreen();
    expect(bruno.getByText("브루노")).toBeOnTheScreen();
    expect(bruno.getByText("1통")).toBeOnTheScreen();
  });

  test("9/10에서는 완성 배지가 없고 10종 단계는 9/10으로 보인다", async () => {
    jest.mocked(getVillageNotebook).mockResolvedValue(notebook({ stamps: tenStamps(9, { six: true, nine: true, ten: false }) }));
    await render(sheet());
    await screen.findByTestId("notebook-neighbors");
    await openTab("우표북");
    expect(screen.getByText("우표 9/10")).toBeOnTheScreen();
    expect(screen.queryByTestId("notebook-stamp-complete-badge")).toBeNull();
    expect(within(screen.getByTestId("notebook-stamp-milestone-10")).getByText("9/10")).toBeOnTheScreen();
  });

  test("10/10이면 완성 배지가 보인다", async () => {
    jest.mocked(getVillageNotebook).mockResolvedValue(notebook({ stamps: tenStamps(10, { six: true, nine: true, ten: false }) }));
    await render(sheet());
    await screen.findByTestId("notebook-neighbors");
    await openTab("우표북");
    expect(screen.getByTestId("notebook-stamp-complete-badge")).toBeOnTheScreen();
  });

  test("서버가 마지막 단계를 9종으로만 보내도 9/10에서는 완성 배지가 없다", async () => {
    const stamps = { ...tenStamps(9, { six: true, nine: true, ten: false }), milestones: nineStamps(9, { six: true, nine: true }).milestones };
    jest.mocked(getVillageNotebook).mockResolvedValue(notebook({ stamps }));
    await render(sheet());
    await screen.findByTestId("notebook-neighbors");
    await openTab("우표북");
    expect(screen.queryByTestId("notebook-stamp-complete-badge")).toBeNull();
  });

  test("이웃 도감은 브루노를 맨 뒤에 두고 엽서함에는 브루노 이름으로 보인다", async () => {
    const base = notebook();
    jest.mocked(getVillageNotebook).mockResolvedValue({
      ...base, neighbors: [brunoNeighbor, ...base.neighbors],
      postcards: [{ postcardDate: "2026-12-07", senderId: "bruno", messageEn: "I made a new shelf.", messageKo: "새 선반을 만들었어요.",
        suggestedExpression: { expression: "made a new shelf", meaningKo: "새 선반을 만들었다", exampleEn: "I made a new shelf." } }]
    });
    await render(sheet());
    const list = await screen.findByTestId("notebook-neighbors");
    const names = within(list).getAllByRole("header").map((header) => header.children.join(""));
    expect(names[names.length - 1]).toBe("브루노 · 건축 장인");
    expect(screen.getByTestId("notebook-neighbor-portrait-bruno")).toBeOnTheScreen();
    await openTab("받은 엽서함");
    expect(screen.getByText("브루노 · 건축 장인")).toBeOnTheScreen();
  });
});

test("상점 이웃의 우정 인상은 서버가 보낸 문구로 표시한다", async () => {
  const book = notebook();
  const arthur = book.neighbors.find(neighbor => neighbor.id === "arthur")!;
  arthur.hasDialogue = true;
  arthur.friendship = { level: 3, titleKo: "이웃", points: 8, nextLevelPoints: 15, impressionKo: "나무 향처럼 익숙한 사이예요." };
  jest.mocked(getVillageNotebook).mockResolvedValue(book);
  await render(sheet());
  expect(await screen.findByTestId("notebook-neighbor-impression-arthur")).toHaveTextContent(arthur.friendship.impressionKo!);
});

test("서운하거나 냉랭한 이웃의 인상은 서버 문구가 먼저이고, 비면 기분별 대체 문구이며 숫자·단계명은 없다", async () => {
  const book = notebook();
  const oliver = book.neighbors.find(neighbor => neighbor.id === "oliver")!;
  const hazel = book.neighbors.find(neighbor => neighbor.id === "hazel")!;
  const arthur = book.neighbors.find(neighbor => neighbor.id === "arthur")!;
  oliver.relationshipTone = "reserved";
  oliver.friendship = { level: 2, titleKo: "단골 손님", points: 30, nextLevelPoints: 60, impressionKo: "말을 건네면 조금 거리를 둬요." };
  hazel.relationshipTone = "distant";
  hazel.friendship = { level: 5, titleKo: "단짝", points: 90, nextLevelPoints: null };
  arthur.hasDialogue = true;
  arthur.relationshipTone = "reserved";
  arthur.friendship = { level: 4, titleKo: "이웃", points: 20, nextLevelPoints: 30 };
  jest.mocked(getVillageNotebook).mockResolvedValue(book);
  await render(sheet());
  expect(await screen.findByTestId("notebook-neighbor-impression-oliver")).toHaveTextContent("말을 건네면 조금 거리를 둬요.");
  expect(screen.getByTestId("notebook-neighbor-impression-hazel")).toHaveTextContent("인사를 받아도 먼저 자리를 떠요.");
  expect(screen.getByTestId("notebook-neighbor-impression-arthur")).toHaveTextContent("늘 불러 주던 별명이 오늘은 들리지 않아요.");
  expect(screen.queryByText(npcRelationImpression(5))).toBeNull();
  expect(screen.queryByText(/서운함|냉랭|(^|\s)-[12](\s|$)|게이지|경고/)).toBeNull();
});

describe("수첩 최신 목록 → 이웃 관계 캐시(2026-12-10)", () => {
  beforeEach(() => {
    resetNpcRelationships();
    setHomeReadUser(7);
    jest.mocked(getVillageNotebook).mockImplementation(fetchNotebook);
  });
  afterEach(() => { setHomeReadUser(null); jest.restoreAllMocks(); });

  test("수첩을 열어 받은 이웃별 관계 톤을 상점·시설 응대 캐시에도 바로 반영한다(평소로 돌아온 이웃은 지운다)", async () => {
    const base = notebook();
    const withTone = (tones: Record<string, "reserved" | "distant" | undefined>) => notebook({
      neighbors: base.neighbors.map((neighbor) => ({ ...neighbor, relationshipTone: tones[neighbor.id] }))
    });
    const fetch = jest.spyOn(http, "apiFetch").mockResolvedValue({ ok: true, json: async () => withTone({ oliver: "distant", celine: "reserved" }) } as Response);
    const view = await render(sheet());
    await screen.findByRole("tab", { name: "우표북" });
    expect(npcRelationshipTone("oliver")).toBe("distant");
    expect(npcRelationshipTone("celine")).toBe("reserved");
    expect(npcRelationshipTone("leo")).toBeNull();
    // 다른 기기에서 화해해 평소로 돌아온 뒤 수첩을 다시 열면 캐시도 평소로 돌아온다
    fetch.mockResolvedValue({ ok: true, json: async () => withTone({ celine: "reserved" }) } as Response);
    await view.rerender(sheet(7, false));
    await view.rerender(sheet(7, true));
    await screen.findByRole("tab", { name: "우표북" });
    expect(npcRelationshipTone("oliver")).toBeNull();
    expect(npcRelationshipTone("celine")).toBe("reserved");
  });

  test("다른 계정의 늦은 수첩 응답은 현재 계정의 캐시를 바꾸지 않는다", async () => {
    const base = notebook();
    const pending = deferred<Response>();
    jest.spyOn(http, "apiFetch").mockReturnValue(pending.promise);
    await render(sheet(7));
    setHomeReadUser(8);
    await act(async () => pending.resolve({ ok: true, json: async () => notebook({
      neighbors: base.neighbors.map((neighbor) => ({ ...neighbor, relationshipTone: "distant" as const }))
    }) } as Response));
    await screen.findByRole("tab", { name: "우표북" });
    expect(npcRelationshipTone("oliver")).toBeNull();
  });
});
