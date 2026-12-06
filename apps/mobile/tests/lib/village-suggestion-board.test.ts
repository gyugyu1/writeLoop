import { applyArea, findPath, isFree, markInfo, VILLAGE_MARK_IDS, type PointerHit } from "@/lib/lobby3d/engine";
import { MARK_ZONE_RADIUS } from "@/lib/lobby3d/engine/zones";
import { DEFAULT_VILLAGE_DATA, DEFAULT_VILLAGE_LAYOUT, NON_DOOR_PLACE_IDS, SUGGESTION_BOARD_LOCAL, suggestionBoardSpot } from "@/lib/lobby3d/village";
import {
  BOARD_PULSE_MS,
  boardGlowLevel,
  boardMarkerBob,
  boardPulseScale,
  boardTapFlash,
  isSuggestionBoardHit,
  nearSuggestionBoard,
  SuggestionBoardVisit
} from "@/lib/lobby3d/suggestion-board";

// 시청 오른쪽 현관의 건의 게시판: 장소 데이터(좌표·서는 자리), 누르기 → 걸어가기 → 열기 흐름, 3D 단서의 움직임 규칙.

const board = DEFAULT_VILLAGE_DATA.places.suggestionBoard!;
const hall = DEFAULT_VILLAGE_LAYOUT.townHall.rect;

const hit = (over: Partial<PointerHit>): PointerHit => ({ point: { x: 0, z: 0 }, mark: null, onCharacter: false, ...over });

describe("건의 게시판 장소", () => {
  afterEach(() => applyArea("room"));

  it("게시판 가운데는 시청 모델 안 좌표 [3.79, 1.02, 2.19]를 시청 배치(가운데 x, 계단 끝 = 땅 앞)대로 옮긴 세계 좌표다", () => {
    const spot = suggestionBoardSpot(hall);
    expect(SUGGESTION_BOARD_LOCAL).toEqual([3.79, 1.02, 2.19]);
    // 시청 땅 가로 10.55 = 모델 가로라 배율 1
    expect(spot.scale).toBeCloseTo(1, 5);
    expect(spot.x).toBeCloseTo((hall[0] + hall[2]) / 2 + 3.79, 5);
    expect(spot.y).toBeCloseTo(1.02, 5);
    expect(spot.z).toBeCloseTo(hall[3] - 3.24 + 2.19, 5);
    // 기본 배치: (32.79, 1.02, 18.95)
    expect(spot.x).toBeCloseTo(32.79, 2);
    expect(spot.z).toBeCloseTo(18.95, 2);
  });

  it("마을 장소 목록에 있고, 게시판 정면 앞 광장(시청 땅 앞 0.9칸)에 서서 게시판을 본다", () => {
    expect(VILLAGE_MARK_IDS).toContain("suggestionBoard");
    expect(NON_DOOR_PLACE_IDS).toContain("suggestionBoard");
    expect(board.label).toBe("건의 게시판");
    expect(board.faceTo.x).toBeCloseTo(32.79, 2);
    expect(board.faceTo.z).toBeCloseTo(18.95, 2);
    expect(board.approach[0].x).toBeCloseTo(board.faceTo.x, 5);
    expect(board.approach[0].z).toBeCloseTo(hall[3] + 0.9, 5);
    // 떠 있는 표시 자리(이름표·말풍선)는 게시판 위
    expect(board.labelPoint.y).toBeGreaterThan(2);
    const info = markInfo("suggestionBoard");
    expect(info.buttonLabel).toBe("게시판 보기");
    expect(info.prompt).toContain("건의 게시판");
  });

  it("서는 자리는 걸어갈 수 있고 집 앞에서 길이 있으며, 시청 정문 장소 구역과 겹치지 않는다", () => {
    applyArea("village");
    const stand = board.approach[0];
    expect(isFree(stand.x, stand.z)).toBe(true);
    expect(findPath(DEFAULT_VILLAGE_DATA.places.home.approach[0], [stand])).not.toBeNull();
    const door = DEFAULT_VILLAGE_DATA.places.townHall.approach[0];
    expect(Math.hypot(stand.x - door.x, stand.z - door.z)).toBeGreaterThan(2 * MARK_ZONE_RADIUS);
  });
});

describe("건의 게시판 누르기 흐름", () => {
  it("게시판(누르기 상자 building·떠 있는 표시 mark)을 누른 것만 게시판으로 본다", () => {
    expect(isSuggestionBoardHit(hit({ building: "suggestionBoard" }))).toBe(true);
    expect(isSuggestionBoardHit(hit({ mark: "suggestionBoard" }))).toBe(true);
    expect(isSuggestionBoardHit(hit({ building: "townHall" }))).toBe(false);
    expect(isSuggestionBoardHit(null)).toBe(false);
  });

  it("멀리서 누르면 걸어가고, 게시판 앞에 도착해 멈출 때 한 번 연다", () => {
    const visit = new SuggestionBoardVisit();
    visit.down(hit({ building: "suggestionBoard" }));
    expect(visit.up("walk", () => false)).toBe("walk");
    expect(visit.walking).toBe(true);
    // 걷는 중이거나 다른 곳에 멈추면 열지 않는다
    expect(visit.frame(null, true)).toBeNull();
    expect(visit.frame("townHall", false)).toBeNull();
    expect(visit.frame("suggestionBoard", true)).toBeNull();
    expect(visit.frame("suggestionBoard", false)).toBe("open");
    expect(visit.frame("suggestionBoard", false)).toBeNull();
  });

  it("이미 가까우면 걸어가기를 기다리지 않고 바로 연다", () => {
    const visit = new SuggestionBoardVisit();
    visit.down(hit({ mark: "suggestionBoard" }));
    expect(visit.up("walk", () => true)).toBe("open");
    expect(visit.walking).toBe(false);
    expect(nearSuggestionBoard(board.approach[0], board.approach[0])).toBe(true);
    expect(nearSuggestionBoard({ x: board.approach[0].x + 3, z: board.approach[0].z }, board.approach[0])).toBe(false);
  });

  it("끌기·다른 곳 누르기·시청 정문 누르기는 게시판을 열지 않고, 거두면 도착해도 열지 않는다", () => {
    const visit = new SuggestionBoardVisit();
    visit.down(hit({ building: "suggestionBoard" }));
    expect(visit.up("drag-end", () => true)).toBeNull();
    visit.down(hit({ building: "townHall" }));
    expect(visit.up("walk", () => false)).toBeNull();
    visit.down(hit({ building: "suggestionBoard" }));
    expect(visit.up("walk", () => false)).toBe("walk");
    visit.cancel();
    expect(visit.frame("suggestionBoard", false)).toBeNull();
    // 새로 누르면(다른 곳) 가던 것을 잊는다
    visit.down(hit({ building: "suggestionBoard" }));
    visit.up("walk", () => false);
    visit.down(hit({}));
    expect(visit.frame("suggestionBoard", false)).toBeNull();
  });
});

describe("건의 게시판 3D 단서 움직임", () => {
  it("동작 줄이기면 떠 있는 표시가 흔들리지 않고 누른 뒤에도 커지지 않는다(빛 번쩍임만 짧게)", () => {
    expect(boardMarkerBob(1.3, true)).toBe(0);
    expect(Math.abs(boardMarkerBob(0.75, false))).toBeGreaterThan(0);
    expect(boardPulseScale(BOARD_PULSE_MS / 2, true)).toBe(1);
    expect(boardPulseScale(BOARD_PULSE_MS / 2, false)).toBeGreaterThan(1.1);
    expect(boardPulseScale(BOARD_PULSE_MS, false)).toBe(1);
    expect(boardTapFlash(0)).toBe(1);
    expect(boardTapFlash(BOARD_PULSE_MS)).toBe(0);
  });

  it("빛은 노을·밤(점등 세기)에 켜지고, 새 쪽지가 있으면 낮에도 은은하다", () => {
    expect(boardGlowLevel(0, false, 0)).toBe(0);
    expect(boardGlowLevel(1, false, 0)).toBe(1);
    expect(boardGlowLevel(0, true, 0)).toBeCloseTo(0.25);
    expect(boardGlowLevel(0, false, 1)).toBeCloseTo(0.5);
  });
});
