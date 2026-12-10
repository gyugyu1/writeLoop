// 로비 화면의 라룹이 펫(src/components/lobby3d/lobby3d-screen.tsx): 화면이 펫을 3D에 넘겨 매 프레임 플레이어를 따라가게 하고,
// 펫을 톡 누르면 학습 상태에 맞는 말풍선이 펫 머리 위에 뜨며, 말풍선 버튼으로 쓰기(질문 고르기·이어 쓰기)로 간다.
// 3D 그리기(lobby3d-canvas)는 가짜로 두고, 가짜가 받은 onFrame·onPointer·onOverlayFrame으로 사용자 조작을 흉내 낸다.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { BackHandler } from "react-native";
import type { Lobby3dCanvasProps } from "@/components/lobby3d/lobby3d-canvas";
import Lobby3dScreen, { type Lobby3dScreenProps } from "@/components/lobby3d/lobby3d-screen";
import { MARKS, headingTo, isFree, type FloorPoint, type PointerHit } from "@/lib/lobby3d/engine";
import type { LearningStatus } from "@/lib/lobby3d/lobby-greeting";
import { PET_TIPS } from "@/lib/lobby3d/pet-lines";
import { DEFAULT_VILLAGE_DATA } from "@/lib/lobby3d/village";

const mockCanvas: { props: Lobby3dCanvasProps | null } = { props: null };

jest.mock("@/components/lobby3d/lobby3d-canvas", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  function MockLobby3dCanvas(props: Lobby3dCanvasProps) {
    mockCanvas.props = props;
    const onRoomShown = props.onRoomShown;
    const sent = React.useRef(false);
    React.useEffect(() => {
      if (sent.current || !onRoomShown) return;
      sent.current = true;
      onRoomShown();
    }, [onRoomShown]);
    return React.createElement("Lobby3dCanvasMock");
  }
  return { __esModule: true, default: MockLobby3dCanvas };
});
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

const NOW = new Date("2026-11-30T03:00:00.000Z");
const STATUS: LearningStatus = {
  ready: true,
  answerSessions: 10,
  diaryEntries: 2,
  hasIncomplete: false,
  completedToday: false,
  streakDays: 0,
  lastWritingDate: null,
  historyKnown: false,
  today: "2026-11-30"
};
const WRITE_LINE = "오늘은 아직 안 썼지? 나랑 한 문장만 써 보자!";

function canvas() {
  expect(mockCanvas.props).not.toBeNull();
  return mockCanvas.props!;
}

function pet() {
  const p = canvas().pet;
  expect(p).toBeTruthy();
  return p!;
}

async function frames(seconds: number) {
  for (let index = 0; index < Math.round(seconds / 0.05); index += 1) {
    await act(async () => {
      jest.advanceTimersByTime(50);
      canvas().onFrame(0.05, Date.now());
    });
  }
}

async function enter(props: Partial<Lobby3dScreenProps> = {}) {
  await render(<Lobby3dScreen devPanel={false} {...props} />);
  await act(async () => {
    await Promise.resolve();
  });
  await frames(0.25);
}

async function tap(hit: PointerHit) {
  await act(async () => {
    canvas().onPointer("down", hit, 200, 300);
  });
  await act(async () => {
    jest.advanceTimersByTime(100);
    canvas().onPointer("up", null, 200, 300);
  });
  await frames(0.1);
}

const tapPet = () => tap({ point: null, mark: null, onCharacter: false, onPet: true });
/** 라룹이 대화창에서 타자 중인 대사를 눌러 바로 다 보이고(다음 페이지가 있으면 넘겨) 오른쪽 위 선택지 말풍선이 뜨게 한다 */
async function revealPet() {
  for (let i = 0; i < 10; i += 1) {
    const panel = screen.queryByRole("button", { name: "대사 모두 보기" }) ?? screen.queryByRole("button", { name: "다음 대사" });
    if (!panel) return;
    await fireEvent.press(panel);
  }
}
const tapFloor = (point: FloorPoint) => tap({ point, mark: null, onCharacter: false });

const playerToPet = () => Math.hypot(pet().x - canvas().sim.x, pet().z - canvas().sim.z);

beforeEach(async () => {
  jest.useFakeTimers({ now: NOW });
  await AsyncStorage.clear();
  mockCanvas.props = null;
});

afterEach(() => {
  jest.useRealTimers();
});

describe("라룹이 펫 따라다니기(화면)", () => {
  it("로비에 들어오면 3D에 펫을 넘기고, 첫 프레임부터 펫이 플레이어 옆 설 수 있는 자리에 선다", async () => {
    await enter();
    expect(canvas().petShown).toBe(true);
    expect(isFree(pet().x, pet().z)).toBe(true);
    expect(playerToPet()).toBeGreaterThan(0.9);
    expect(playerToPet()).toBeLessThanOrEqual(1.2);
  });

  it("바닥을 눌러 플레이어가 걸어가면 펫이 뒤따라와 플레이어 곁(1.25칸 안)에 선다", async () => {
    await enter();
    await tapFloor({ x: 6.5, z: 3.5 });
    await frames(6);
    expect(canvas().sim.walking).toBe(false);
    expect(playerToPet()).toBeLessThanOrEqual(1.25);
    expect(isFree(pet().x, pet().z)).toBe(true);
  });

  it("시험판에서 구역을 '마을'로 바꾸면 펫도 마을의 플레이어 옆에 다시 선다", async () => {
    await enter({ devPanel: true });
    await fireEvent.press(screen.getByText("시험판 펴기"));
    await fireEvent.press(screen.getByRole("button", { name: "마을" }));
    await frames(0.1);
    expect(Math.hypot(canvas().sim.x - DEFAULT_VILLAGE_DATA.plazaSpawn.x, canvas().sim.z - DEFAULT_VILLAGE_DATA.plazaSpawn.z)).toBeLessThan(1e-6);
    expect(isFree(pet().x, pet().z)).toBe(true);
    expect(playerToPet()).toBeLessThanOrEqual(1.2);
  });

  it("시험판의 '라룹이 펫' 버튼으로 펫을 숨기고 다시 보인다(초당 프레임 견주기)", async () => {
    await enter({ devPanel: true });
    await fireEvent.press(screen.getByText("시험판 펴기"));
    await fireEvent.press(screen.getByRole("button", { name: "라룹이 펫 보이기" }));
    expect(canvas().petShown).toBe(false);
    await fireEvent.press(screen.getByRole("button", { name: "라룹이 펫 보이기" }));
    expect(canvas().petShown).toBe(true);
  });
});

describe("라룹이 펫 말풍선(화면)", () => {
  it("모달과 NPC 말풍선이 끝나면 질문 팻말을 가리키고 이어 쓰기를 연결한다", async () => {
    const onResume = jest.fn();
    const props = { devPanel: false, petStatus: { ...STATUS, hasIncomplete: true }, idleButton: { label: "이어 쓰기", onPress: onResume } };
    await enter({ ...props, inputBlocked: true });
    await frames(1);
    expect(pet().bubble(Date.now())).toBeNull();
    canvas().sim.sayNpc("안녕!", Date.now());
    await screen.rerender(<Lobby3dScreen {...props} />);
    await frames(2);
    expect(pet().bubble(Date.now())).toBeNull();
    await frames(3);
    expect(screen.getByText("저 팻말에 오늘의 질문이 있어. 한 문장 써 볼래?")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "이어 쓰기" }));
    expect(onResume).toHaveBeenCalledTimes(1);
    await frames(1);
    expect(pet().bubble(Date.now())).toBeNull();
  });

  it("마을에 들어가면 미개봉 엽서를 안내하고 기존 엽서 창을 바로 연다", async () => {
    await AsyncStorage.setItem("writeloop.village-guide.v1", "1");
    const onOpenPostcard = jest.fn();
    await enter({ devPanel: true, postcardDate: STATUS.today, postcardUnopened: true, onOpenPostcard });
    await tap({ point: MARKS.door.approach[0], mark: "door", onCharacter: false });
    await frames(6);
    await fireEvent.press(screen.getByRole("button", { name: "나가기" }));
    await frames(0.6);
    await act(async () => { canvas().onVillageReady?.(); });
    await frames(1);
    expect(screen.getByText("집으로 들어갈까?")).toBeTruthy();
    expect(screen.queryByText("저기 우체통 봐. 네 이름이 적힌 엽서야!")).toBeNull();
    await tapFloor(DEFAULT_VILLAGE_DATA.plazaSpawn);
    for (let i = 0; i < 24 && !screen.queryByText("저기 우체통 봐. 네 이름이 적힌 엽서야!"); i++) await frames(0.5);
    expect(screen.getByText("저기 우체통 봐. 네 이름이 적힌 엽서야!")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "엽서 열기" }));
    expect(onOpenPostcard).toHaveBeenCalledTimes(1);
  });

  it("펫을 톡 누르면 아래 '라룹이' 대화창에 학습 상태 말이 한 글자씩 나오고, 다 나오면 오른쪽 위 선택지 '쓰러 가기'로 질문 고르기('question')를 연다", async () => {
    const onMenu = jest.fn();
    await enter({ petStatus: STATUS, onMenu });
    await frames(0.7);
    // 대화를 걸지 않은 평소 자동 안내는 펫 머리 위 말풍선 그대로다
    expect(screen.getByText("저 팻말에 오늘의 질문이 있어. 한 문장 써 볼래?")).toBeTruthy();
    expect(screen.getByTestId("lobby-pet-bubble")).toBeTruthy();
    await tapPet();
    // 직접 말을 걸면 머리 위 말풍선 대신 NPC와 같은 아래 대화창이 뜬다
    expect(screen.queryByTestId("lobby-pet-bubble")).toBeNull();
    const dialog = within(screen.getByTestId("pet-dialogue"));
    expect(dialog.getByText("라룹이")).toBeTruthy();
    expect(dialog.getByLabelText(WRITE_LINE)).toBeTruthy();
    // 타자 중에는 선택지가 없고, 대화창을 누르면 바로 다 보인 뒤 선택지가 뜬다
    expect(screen.queryByTestId("pet-dialogue-choices")).toBeNull();
    expect(screen.getByRole("button", { name: "대사 모두 보기" })).toBeTruthy();
    // 플레이어는 걷지 않고(펫을 누른 것은 걸어갈 곳이 아니다) 펫이 말한다
    expect(canvas().sim.walking).toBe(false);
    await revealPet();
    const choices = within(screen.getByTestId("pet-dialogue-choices"));
    expect(choices.getByRole("button", { name: "쓰러 가기" })).toBeTruthy();
    expect(choices.getByRole("button", { name: "라룹이와 대화 닫기" })).toBeTruthy();
    expect(choices.getByText("지금은 안 할래")).toBeTruthy();

    await fireEvent.press(choices.getByRole("button", { name: "쓰러 가기" }));
    expect(onMenu).toHaveBeenCalledWith("question");
    expect(onMenu).toHaveBeenCalledTimes(1);
    await frames(0.3);
    expect(screen.queryByTestId("pet-dialogue")).toBeNull();
    expect(screen.queryByTestId("lobby-pet-bubble")).toBeNull();
  });

  it("쓰다 만 답이 있으면 '이어 쓰기' 버튼이 홈의 이어 쓰기(idleButton)를 부른다", async () => {
    const onMenu = jest.fn();
    const onResume = jest.fn();
    await enter({ petStatus: { ...STATUS, hasIncomplete: true }, onMenu, idleButton: { label: "이어 쓰기", onPress: onResume } });
    // 들어올 때 인사가 없으므로 이어 쓰기 버튼은 펫 말풍선의 것 하나뿐이다
    await tapPet();
    expect(screen.getByLabelText("쓰다 만 답이 있어. 마저 써 볼까?")).toBeTruthy();
    await revealPet();
    await fireEvent.press(within(screen.getByTestId("pet-dialogue-choices")).getByRole("button", { name: "이어 쓰기" }));
    expect(onResume).toHaveBeenCalledTimes(1);
    expect(onMenu).not.toHaveBeenCalled();
  });

  it("다시 누르면 영어 한마디 팁을 하고, 그다음에는 상태 말로 돌아온다", async () => {
    await enter({ petStatus: STATUS });
    await tapPet();
    expect(screen.getByText(WRITE_LINE)).toBeTruthy();
    await tapPet();
    expect(PET_TIPS.filter(tip => screen.queryByText(tip))).toHaveLength(1);
    expect(screen.queryByText(WRITE_LINE)).toBeNull();
    await tapPet();
    expect(screen.getByText(WRITE_LINE)).toBeTruthy();
  });

  it("바닥을 누르면 말풍선을 거두고, 다른 창(시험판)이 열려 있을 때 누른 말풍선은 확대 없이 6초 뒤에 사라진다", async () => {
    await enter({ petStatus: STATUS, devPanel: true });
    await tapPet();
    expect(screen.getByTestId("pet-dialogue")).toBeTruthy();
    await tapFloor({ x: 4.5, z: 6.5 });
    await frames(0.3);
    expect(screen.queryByTestId("pet-dialogue")).toBeNull();
    expect(screen.queryByTestId("lobby-pet-bubble")).toBeNull();

    await fireEvent.press(screen.getByText("시험판 펴기"));
    await tapPet();
    // 확대 대화가 아니면 예전처럼 머리 위 말풍선이다(아래 대화창은 뜨지 않는다)
    expect(screen.getByTestId("lobby-pet-bubble")).toBeTruthy();
    expect(screen.queryByTestId("pet-dialogue")).toBeNull();
    expect(canvas().sim.dialogue).toBeNull();
    await frames(6.2);
    expect(screen.queryByTestId("lobby-pet-bubble")).toBeNull();
  });

  it("학습 상태를 받지 않은 화면(개발 화면)에서도 쓰기를 권하고, 홈 메뉴가 없으면 안내만 띄운다", async () => {
    await enter();
    await tapPet();
    expect(screen.getByLabelText(WRITE_LINE)).toBeTruthy();
    await revealPet();
    await fireEvent.press(screen.getByRole("button", { name: "쓰러 가기" }));
    await frames(0.1);
    expect(screen.getByText("질문에 답하기 화면으로 가요")).toBeTruthy();
  });

  it("3D가 알려 주는 펫 머리 위 화면 자리로 말풍선을 옮기고(자리가 멈추면 다시 그려 버튼 자리를 맞춘다), 펫이 숨으면 투명하다", async () => {
    // 머리 위 말풍선은 확대 대화가 아닐 때(다른 창이 열려 있을 때)의 누른 말풍선이다
    await enter({ petStatus: STATUS, devPanel: true });
    await fireEvent.press(screen.getByText("시험판 펴기"));
    await tapPet();
    const flatStyle = () => {
      const style = screen.getByTestId("lobby-pet-bubble").props.style;
      return Array.isArray(style) ? Object.assign({}, ...style.flat()) : style;
    };
    await act(async () => {
      canvas().onOverlayFrame?.({ x: 200, y: 300 }, {}, null, { x: 180, y: 420 });
      jest.advanceTimersByTime(200);
    });
    const shown = flatStyle();
    expect(shown.opacity).toBe(1);
    const translate = (shown.transform as Record<string, number>[]).map((t) => Object.values(t)[0]);
    expect(translate.slice(0, 2)).toEqual([180, 420]);

    await act(async () => {
      canvas().onOverlayFrame?.({ x: 200, y: 300 }, {}, null, null);
    });
    // 다시 눌러 말이 바뀌면(다시 그림) 그때의 보임 값이 그대로 보인다
    await tapPet();
    expect(flatStyle().opacity).toBe(0);
  });
});

describe("라룹이 터치 대화 2인 확대 구도(화면)", () => {
  // HUD는 활동이 끝나고 0.4초 뒤에 돌아온다(ActivityHudProvider)
  const signShown = () => screen.queryByText("질문에 답하기") !== null;
  const facing = (from: { x: number; z: number; heading: number }, to: FloorPoint) => Math.cos(from.heading - headingTo(from, to));

  it("라룹이를 누르면 라룹이가 상대인 대화가 되어 둘이 마주 보고, HUD를 숨기며 6초가 지나도 닫히지 않는다", async () => {
    await enter({ petStatus: STATUS });
    expect(signShown()).toBe(true);
    await tapPet();
    const talk = canvas().sim.dialogue;
    expect(talk?.npc.pet).toBe(true);
    expect(Math.hypot(talk!.npc.x - pet().x, talk!.npc.z - pet().z)).toBeLessThan(1e-6);
    expect(signShown()).toBe(false);
    await frames(7);
    expect(screen.getByTestId("pet-dialogue")).toBeTruthy();
    expect(screen.queryByTestId("lobby-pet-bubble")).toBeNull();
    expect(canvas().sim.dialogue?.npc.pet).toBe(true);
    expect(facing(canvas().sim, pet())).toBeGreaterThan(0.99);
    expect(facing(pet(), canvas().sim)).toBeGreaterThan(0.99);
    // 붙든 말풍선만으로는 그리기를 이어 가지 않는다(로비 FPS·배터리)
    expect(pet().hasRenderActivity(Date.now())).toBe(false);
  });

  it("확대 중 라룹이를 다시 누르면 확대를 유지한 채 다음 대사로 바뀌고, 쓰러 가기를 누르면 대화가 닫힌다", async () => {
    const onMenu = jest.fn();
    await enter({ petStatus: STATUS, onMenu });
    await tapPet();
    expect(screen.getByLabelText(WRITE_LINE)).toBeTruthy();
    await tapPet();
    expect(PET_TIPS.filter(tip => screen.queryByLabelText(tip))).toHaveLength(1);
    expect(screen.queryByLabelText(WRITE_LINE)).toBeNull();
    expect(canvas().sim.dialogue?.npc.pet).toBe(true);
    await tapPet();
    await revealPet();
    await fireEvent.press(screen.getByRole("button", { name: "쓰러 가기" }));
    expect(onMenu).toHaveBeenCalledWith("question");
    await frames(0.6);
    expect(canvas().sim.dialogue).toBeNull();
    expect(signShown()).toBe(true);
  });

  it("선택지 '지금은 안 할래'를 누르면 대화창이 닫히고 대화 카메라와 HUD가 돌아온다", async () => {
    await enter({ petStatus: STATUS });
    await tapPet();
    await revealPet();
    await fireEvent.press(screen.getByRole("button", { name: "라룹이와 대화 닫기" }));
    await frames(0.6);
    expect(canvas().sim.dialogue).toBeNull();
    expect(screen.queryByTestId("pet-dialogue")).toBeNull();
    expect(screen.queryByTestId("lobby-pet-bubble")).toBeNull();
    expect(signShown()).toBe(true);
  });

  it("바닥을 누르면 대화를 닫고 그 자리로 바로 걸어간다", async () => {
    await enter({ petStatus: STATUS });
    await tapPet();
    await tapFloor({ x: 6.5, z: 3.5 });
    expect(canvas().sim.dialogue).toBeNull();
    expect(canvas().sim.walking).toBe(true);
  });

  it("Android 뒤로 키는 라룹이 대화를 먼저 닫는다", async () => {
    const handlers: (() => boolean | null | undefined)[] = [];
    jest.spyOn(BackHandler, "addEventListener").mockImplementation((eventName, handler) => {
      if (eventName === "hardwareBackPress") handlers.push(handler);
      return { remove: () => handlers.splice(handlers.indexOf(handler), 1) };
    });
    await enter({ petStatus: STATUS });
    await tapPet();
    let handled: boolean | null | undefined = false;
    await act(async () => {
      handled = handlers[handlers.length - 1]?.();
    });
    await frames(0.6);
    expect(handled).toBe(true);
    expect(canvas().sim.dialogue).toBeNull();
    expect(signShown()).toBe(true);
    jest.restoreAllMocks();
  });

  it("다른 화면이 위에 올라오면(쓰기·엽서·다른 화면) 대화를 닫는다", async () => {
    await enter({ petStatus: STATUS });
    await tapPet();
    expect(canvas().sim.dialogue?.npc.pet).toBe(true);
    await screen.rerender(<Lobby3dScreen devPanel={false} petStatus={STATUS} paused />);
    await frames(0.1);
    expect(canvas().sim.dialogue).toBeNull();
    expect(pet().bubble(Date.now())).toBeNull();
  });

  it("시험판에서 구역을 바꾸면 대화를 닫고 플레이어와 라룹이가 새 구역에서 평소대로 선다", async () => {
    await enter({ petStatus: STATUS, devPanel: true });
    await tapPet();
    expect(canvas().sim.dialogue?.npc.pet).toBe(true);
    await fireEvent.press(screen.getByText("시험판 펴기"));
    await frames(0.1);
    expect(canvas().sim.dialogue).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "마을" }));
    await frames(0.5);
    expect(canvas().sim.dialogue).toBeNull();
    expect(pet().heldTalkSpot()).toBeNull();
  });
});
