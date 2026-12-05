// 라룹이를 직접 눌러 건 대화의 아래 대화창(PetDialogue): 다른 NPC와 같은 둥근 판·이름표에 한 글자씩 나오는 대사,
// 다 나오면 오른쪽 위 선택지 말풍선(행동 버튼이 있으면 그 버튼 + '지금은 안 할래', 없으면 '닫기').
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { TYPE_CHAR_MS } from "@/components/dialogue/typewriter";
import { PetDialogue, petDialogueChoices } from "@/components/lobby3d/screen/pet-dialogue";
import { createStore } from "@/components/lobby3d/screen/store";
import type { ViewState } from "@/components/lobby3d/screen/types";
import { cancelNpcVoice, playNpcCharBlip, preloadNpcVoice } from "@/lib/audio/npc-voice";
import { LAROOP_DIALOGUE_COLOR, dialogueTagColor } from "@/lib/npc-dialogue";

jest.mock("@/lib/audio/npc-voice", () => ({
  ...jest.requireActual<typeof import("@/lib/audio/npc-voice")>("@/lib/audio/npc-voice"),
  playNpcCharBlip: jest.fn(),
  cancelNpcVoice: jest.fn(),
  preloadNpcVoice: jest.fn()
}));
const blip = jest.mocked(playNpcCharBlip);
const typed = () => blip.mock.calls.map(([, char]) => char).join("");

const LINE = "쓰다 만 답이 있어. 마저 써 볼까?";
const base: ViewState = { bubbleText: "", bubbleButton: null, place: null, idleBubble: false, npcText: "", petText: "", petButton: null };

function setup(view: Partial<ViewState>, active = true) {
  const store = createStore<ViewState>({ ...base, ...view });
  const onButton = jest.fn();
  const onClose = jest.fn();
  const ui = (on: boolean) => (
    <PetDialogue viewStore={store} active={on} bottomInset={20} reduceMotion onButton={onButton} onClose={onClose} />
  );
  return { store, onButton, onClose, ui, mount: () => render(ui(active)) };
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
});
afterEach(() => jest.useRealTimers());

/** 정해진 글자 수만큼 타자를 친다(글자마다 상태가 바뀌어 다음 타이머가 걸린다) */
async function typeChars(n: number) {
  for (let i = 0; i < n; i += 1) {
    await act(async () => {
      jest.advanceTimersByTime(200);
    });
  }
}

test("대화창은 3D 화면 위에 배경 없이 화면 아래에 붙은 absolute 오버레이다(3D 화면을 밀어 올리거나 바탕색을 깔지 않는다)", async () => {
  const { mount } = setup({ petText: LINE, petButton: null });
  await mount();
  const root = StyleSheet.flatten(screen.getByTestId("pet-dialogue").props.style);
  expect(root).toMatchObject({ position: "absolute", left: 0, right: 0, bottom: 0 });
  expect(root.backgroundColor).toBeUndefined();
  const dock = StyleSheet.flatten(within(screen.getByTestId("pet-dialogue")).getByTestId("npc-dialogue-frame").parent?.props.style);
  expect(dock?.backgroundColor).toBeUndefined();
});

test("아래 대화창에 '라룹이' 이름표(짙은 주황·진갈색 테두리·흰 굵은 글자)와 대사를 두고, 대사는 40ms마다 한 글자씩 나온다", async () => {
  const { mount } = setup({ petText: LINE, petButton: { label: "이어 쓰기", kind: "resume" } });
  await mount();
  const dialog = screen.getByTestId("pet-dialogue");
  const tag = within(dialog).getByTestId("npc-dialogue-name-tag");
  expect(tag).toHaveStyle({ backgroundColor: LAROOP_DIALOGUE_COLOR, borderColor: "#3D1B0F", borderWidth: 2 });
  const tagText = within(tag).getByText("라룹이");
  const tagStyle = StyleSheet.flatten(tagText.props.style);
  expect(tagStyle.color).toBe("#FFFFFF");
  expect(tagStyle.fontWeight).toBeUndefined();
  expect(tagStyle.fontFamily).toBeTruthy();
  // 화면 읽기는 처음부터 문장 전체를 읽고, 보이는 글자는 0자부터 한 글자씩 는다
  const line = within(dialog).getByLabelText(LINE);
  const visible = () => (typeof line.props.children[0] === "string" ? line.props.children[0] : "");
  expect(visible()).toBe("");
  await act(async () => {
    jest.advanceTimersByTime(TYPE_CHAR_MS);
  });
  expect(visible()).toBe("쓰");
  await act(async () => {
    jest.advanceTimersByTime(TYPE_CHAR_MS);
  });
  expect(visible()).toBe("쓰다");
  // 타자 중에는 선택지가 없다
  expect(screen.queryByTestId("pet-dialogue-choices")).toBeNull();
  await typeChars(Array.from(LINE).length);
  expect(screen.getByTestId("pet-dialogue-choices")).toBeTruthy();
});

test("타자 중 대화창을 누르면 바로 다 보이고, 행동 버튼이 있으면 그 버튼(주)과 '지금은 안 할래'가 뜬다", async () => {
  const { mount, onButton, onClose } = setup({ petText: LINE, petButton: { label: "이어 쓰기", kind: "resume" } });
  await mount();
  await fireEvent.press(screen.getByRole("button", { name: "대사 모두 보기" }));
  const choices = within(screen.getByTestId("pet-dialogue-choices"));
  expect(choices.getAllByRole("button")).toHaveLength(2);
  await fireEvent.press(choices.getByRole("button", { name: "이어 쓰기" }));
  expect(onButton).toHaveBeenCalledWith("resume");
  await fireEvent.press(choices.getByRole("button", { name: "라룹이와 대화 닫기" }));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(choices.getByText("지금은 안 할래")).toBeTruthy();
});

test("행동 버튼이 없는 말(인사·팁)에는 '닫기' 선택지 하나만 뜬다", async () => {
  const { mount, onClose } = setup({ petText: "Thanks a lot! 은 고마움을 크게 말할 때 써." });
  await mount();
  await fireEvent.press(screen.getByRole("button", { name: "대사 모두 보기" }));
  const choices = within(screen.getByTestId("pet-dialogue-choices"));
  expect(choices.getAllByRole("button")).toHaveLength(1);
  expect(choices.getByText("닫기")).toBeTruthy();
  await fireEvent.press(choices.getByRole("button", { name: "라룹이와 대화 닫기" }));
  expect(onClose).toHaveBeenCalledTimes(1);
  // 라룹이 대사는 한국어라 번역 칩이 없다
  expect(screen.queryByRole("button", { name: "번역 보기" })).toBeNull();
});

test("새 대사(라룹이를 다시 누름)는 처음부터 다시 치고, 대화가 아니면(active false·말 없음) 대화창을 그리지 않는다", async () => {
  const { store, ui, mount } = setup({ petText: LINE, petButton: null });
  await mount();
  await fireEvent.press(screen.getByRole("button", { name: "대사 모두 보기" }));
  expect(screen.getByTestId("pet-dialogue-choices")).toBeTruthy();
  await act(async () => store.set({ ...store.get(), petText: "다음 한마디야." }));
  expect(screen.queryByTestId("pet-dialogue-choices")).toBeNull();
  expect(screen.getByRole("button", { name: "대사 모두 보기" })).toBeTruthy();
  await screen.rerender(ui(false));
  expect(screen.queryByTestId("pet-dialogue")).toBeNull();
  await screen.rerender(ui(true));
  await act(async () => store.set({ ...store.get(), petText: "" }));
  expect(screen.queryByTestId("pet-dialogue")).toBeNull();
});

test("긴 대사는 페이지로 나눠 ▼(다음 대사)로 넘긴다", async () => {
  const long = Array.from({ length: 8 }, (_, i) => `오늘 ${i + 1}번째 이야기를 길게 들려줄게.`).join(" ");
  const { mount } = setup({ petText: long });
  await mount();
  await fireEvent.press(screen.getByRole("button", { name: "대사 모두 보기" }));
  expect(screen.getByRole("button", { name: "다음 대사" })).toBeTruthy();
  expect(screen.queryByTestId("pet-dialogue-choices")).toBeNull();
});

test("선택지 묶음과 이름표 색 도우미", () => {
  const onButton = jest.fn();
  const onClose = jest.fn();
  const two = petDialogueChoices({ label: "질문 고르기", kind: "question" }, onButton, onClose);
  expect(two.map((c) => [c.label, Boolean(c.primary)])).toEqual([["질문 고르기", true], ["지금은 안 할래", false]]);
  two[0].onPress();
  expect(onButton).toHaveBeenCalledWith("question");
  expect(petDialogueChoices(null, onButton, onClose).map((c) => c.label)).toEqual(["닫기"]);
  expect(dialogueTagColor("laroop")).toBe(LAROOP_DIALOGUE_COLOR);
  expect(dialogueTagColor("oliver")).toBe("#2D6AA8");
});

describe("라룹이 대사 타이핑 블립(npc-voice)", () => {
  test("대화창이 열릴 때 라룹이 블립을 미리 만들고, 글자가 찍힐 때마다 라룹이 블립을 요청한다(공백·문장부호 거름은 npc-voice가 한다)", async () => {
    const { mount } = setup({ petText: "정말? 좋아!", petButton: null });
    await mount();
    expect(preloadNpcVoice).toHaveBeenCalledWith("laroop");
    expect(blip).not.toHaveBeenCalled();
    await typeChars(1);
    expect(blip.mock.calls).toEqual([["laroop", "정", false]]);
    await typeChars(Array.from("정말? 좋아!").length);
    expect(typed()).toBe("정말? 좋아!");
    expect(blip.mock.calls.every(([npc]) => npc === "laroop")).toBe(true);
    // ? ! 앞 글자와 ? ! 자리가 강조
    expect(blip.mock.calls.filter(([, , emphasized]) => emphasized).map(([, char]) => char)).toEqual(["말", "?", "아", "!"]);
  });

  test("타자 중 눌러서 한 번에 보이면 켜진 소리를 바로 멈추고 더 내지 않는다", async () => {
    const { mount } = setup({ petText: LINE, petButton: null });
    await mount();
    await typeChars(3);
    const before = blip.mock.calls.length;
    jest.mocked(cancelNpcVoice).mockClear();
    await fireEvent.press(screen.getByRole("button", { name: "대사 모두 보기" }));
    expect(cancelNpcVoice).toHaveBeenCalled();
    await typeChars(Array.from(LINE).length);
    expect(blip.mock.calls).toHaveLength(before);
  });

  test("새 대사(라룹이를 다시 누름)로 바뀌면 소리를 멈추고 새 대사를 처음부터 블립으로 친다", async () => {
    const { store, mount } = setup({ petText: LINE, petButton: null });
    await mount();
    await typeChars(3);
    jest.mocked(cancelNpcVoice).mockClear();
    blip.mockClear();
    await act(async () => store.set({ ...store.get(), petText: "다음 한마디야." }));
    expect(cancelNpcVoice).toHaveBeenCalled();
    await typeChars(2);
    expect(typed()).toBe("다음");
  });

  test("대화가 닫히면(active false) 소리를 멈추고 더 내지 않는다", async () => {
    const { ui, mount } = setup({ petText: LINE, petButton: null });
    await mount();
    await typeChars(2);
    jest.mocked(cancelNpcVoice).mockClear();
    const before = blip.mock.calls.length;
    await screen.rerender(ui(false));
    expect(cancelNpcVoice).toHaveBeenCalled();
    await typeChars(5);
    expect(blip.mock.calls).toHaveLength(before);
  });

  test("대화창이 사라지면(언마운트) 켜진 소리를 멈춘다", async () => {
    const { mount } = setup({ petText: LINE, petButton: null });
    const view = await mount();
    await typeChars(2);
    jest.mocked(cancelNpcVoice).mockClear();
    await view.unmount();
    expect(cancelNpcVoice).toHaveBeenCalled();
  });
});
