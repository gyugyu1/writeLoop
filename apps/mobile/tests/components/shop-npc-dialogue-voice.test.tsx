// 가게 NPC 대화창(ShopNpcDialogue)의 글자별 '다다다다' 블립(2026-12-05): 열릴 때 그 NPC의 블립 플레이어를 미리 만들고, 영어 대사가 한 글자씩 찍힐 때마다
// 그 NPC의 블립을 요청하며(? ! 앞은 강조), 눌러서 한 번에 보이거나 페이지·대사가 바뀌거나 닫히거나 사라지면 켜진 소리를 바로 멈춘다.
// 소리 재생 모듈(npc-voice)은 가짜로 두고 어떤 NPC·글자·강조로 부르는지, 언제 거두는지만 본다.
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { ShopNpcDialogue, type ShopTalk } from "@/components/lobby3d/screen/shop-npc-dialogue";
import { cancelNpcVoice, playNpcCharBlip, preloadNpcVoice } from "@/lib/audio/npc-voice";

jest.mock("@/lib/audio/npc-voice", () => ({
  ...jest.requireActual<typeof import("@/lib/audio/npc-voice")>("@/lib/audio/npc-voice"),
  playNpcCharBlip: jest.fn(),
  cancelNpcVoice: jest.fn(),
  preloadNpcVoice: jest.fn()
}));

const blip = jest.mocked(playNpcCharBlip);
const typed = () => blip.mock.calls.map(([, char]) => char).join("");
const talk = (npc: ShopTalk["npc"], en: string, key = 1): ShopTalk => ({ npc, line: { en, ko: "번역" }, actionLabel: "계산하기", key });
const ui = (t: ShopTalk | null) => <ShopNpcDialogue talk={t} bottomInset={20} reduceMotion onAction={jest.fn()} onClose={jest.fn()} />;

async function typeChars(n: number) {
  for (let i = 0; i < n; i += 1) {
    await act(async () => {
      jest.advanceTimersByTime(200);
    });
  }
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
});
afterEach(() => jest.useRealTimers());

test("열릴 때 그 NPC의 블립 플레이어를 미리 만들고, 글자가 찍힐 때마다 그 NPC의 블립을 요청한다(? 앞 글자와 ?는 강조)", async () => {
  await render(ui(talk("arthur", "Ready?")));
  expect(preloadNpcVoice).toHaveBeenCalledWith("arthur");
  expect(blip).not.toHaveBeenCalled();
  await typeChars(1);
  expect(blip.mock.calls).toEqual([["arthur", "R", false]]);
  await typeChars(6);
  expect(typed()).toBe("Ready?");
  expect(blip.mock.calls.every(([npc]) => npc === "arthur")).toBe(true);
  expect(blip.mock.calls.filter(([, , emphasized]) => emphasized).map(([, char]) => char)).toEqual(["y", "?"]);
});

test.each(["chloe", "leo", "celine"] as const)("%s도 자기 블립을 요청한다", async (npc) => {
  await render(ui(talk(npc, "Hi")));
  expect(preloadNpcVoice).toHaveBeenCalledWith(npc);
  await typeChars(1);
  expect(blip.mock.calls).toEqual([[npc, "H", false]]);
});

test("타자 중 눌러서 한 번에 보이면 켜진 소리를 바로 멈추고 더 내지 않는다", async () => {
  await render(ui(talk("leo", "Welcome to the salon today")));
  await typeChars(3);
  const before = blip.mock.calls.length;
  jest.mocked(cancelNpcVoice).mockClear();
  await fireEvent.press(screen.getByRole("button", { name: "대사 모두 보기" }));
  expect(cancelNpcVoice).toHaveBeenCalled();
  await typeChars(30);
  expect(blip.mock.calls).toHaveLength(before);
});

test("새 대사(key가 바뀜)면 소리를 멈추고 새 대사를 처음부터 블립으로 친다", async () => {
  const view = await render(ui(talk("chloe", "Look at this", 1)));
  await typeChars(3);
  jest.mocked(cancelNpcVoice).mockClear();
  blip.mockClear();
  await view.rerender(ui(talk("chloe", "New one", 2)));
  expect(cancelNpcVoice).toHaveBeenCalled();
  await typeChars(2);
  expect(typed()).toBe("Ne");
});

test("대화가 닫히면(talk가 null) 소리를 멈추고 더 내지 않는다", async () => {
  const view = await render(ui(talk("celine", "Pick a color please")));
  await typeChars(2);
  jest.mocked(cancelNpcVoice).mockClear();
  const before = blip.mock.calls.length;
  await view.rerender(ui(null));
  expect(cancelNpcVoice).toHaveBeenCalled();
  await typeChars(10);
  expect(blip.mock.calls).toHaveLength(before);
});

test("대화창이 사라지면(언마운트) 켜진 소리를 멈춘다", async () => {
  const view = await render(ui(talk("arthur", "Hello there friend")));
  await typeChars(2);
  jest.mocked(cancelNpcVoice).mockClear();
  await view.unmount();
  expect(cancelNpcVoice).toHaveBeenCalled();
});
