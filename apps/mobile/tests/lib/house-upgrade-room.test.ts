// 집 증축(인테리어 공방, 2026-12-06): 완공 단계마다 방이 8×11 → 9×12 → 10×14 → 11×15로, 가구 상한(방 + 보관함)이 40 → 60 → 80 → 110으로 넓어진다.
// 원점(뒷벽 왼쪽)·벽 방향·뒷벽 창문(along 4.8)은 그대로라 Lv.1 배치가 넓은 방에서도 그대로 놓인다.
// 배치 본문은 지금 방의 한도로 읽고(기본 Lv.1: 40개·8×11), 서버가 준 본문은 가장 큰 집의 한도(110개·11×15)로 읽는다.
import { activeLobbyLayout, applyLobbyLayout, applyRoom, MARKS } from "@/lib/lobby3d/engine";
import { LobbyEditor, fitLayoutToRoomBounds, isPlaceableLayout, layoutWithinRoom } from "@/lib/lobby3d/lobby-edit";
import { DEFAULT_LOBBY_LAYOUT, makeLayout, withFixedPlacements } from "@/lib/lobby3d/lobby-layout";
import { SERVER_LAYOUT_LIMITS, parseLobbyLayoutPayload, toLobbyLayoutPayload } from "@/lib/lobby3d/lobby-layout-payload";
import {
  BASIC_ROOM, BASIC_ROOM_CAPACITY, LARGEST_HOUSE_ROOM, ROOMS, currentRoom, houseRoomOfLevel, outsideExit, roomCapacity, roomEntrySpot, roomProblem
} from "@/lib/lobby3d/room";

type Item = Record<string, unknown>;

afterEach(() => {
  applyRoom(BASIC_ROOM);
  applyLobbyLayout(DEFAULT_LOBBY_LAYOUT);
});

/** 처음 배치(DEF)의 본문 가구. */
function defItems(): Item[] {
  return toLobbyLayoutPayload(DEFAULT_LOBBY_LAYOUT).items as unknown as Item[];
}

function body(items: Item[], stored: { id: string; type: string }[] = []): Record<string, unknown> {
  return JSON.parse(JSON.stringify(stored.length > 0 ? { version: 2, items, stored } : { version: 2, items }));
}

const wardrobes = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `s${i + 1}`, type: "wardrobe" }));

const LEVELS = [
  { level: 1, width: 8, depth: 11, capacity: 40 },
  { level: 2, width: 9, depth: 12, capacity: 60 },
  { level: 3, width: 10, depth: 14, capacity: 80 },
  { level: 4, width: 11, depth: 15, capacity: 110 }
] as const;

describe("집 단계의 방", () => {
  it.each(LEVELS)("Lv.$level 방은 $width×$depth, 가구 상한 $capacity개이고 입구 발판은 앞끝 가운데(폭 2·깊이 0.7)다", ({ level, width, depth, capacity }) => {
    const room = houseRoomOfLevel(level);
    expect([room.width, room.depth, roomCapacity(room)]).toEqual([width, depth, capacity]);
    expect(roomProblem(room)).toBeNull();
    expect(outsideExit(room)).toEqual({ kind: "outside", x: width / 2, width: 2, depth: 0.7 });
    // 벽 높이·두께·걸 수 있는 벽은 기본 방과 같다
    expect([room.wallHeight, room.wallThickness, room.hangWalls]).toEqual([BASIC_ROOM.wallHeight, BASIC_ROOM.wallThickness, BASIC_ROOM.hangWalls]);
    // 같은 단계는 같은 방 객체다(화면이 방이 바뀌었는지 객체로 본다)
    expect(houseRoomOfLevel(level)).toBe(room);
  });

  it("Lv.1 방은 기본 방 그 자체(구운 방 껍데기)이고, 범위 밖 단계도 기본 방이다", () => {
    expect(houseRoomOfLevel(1)).toBe(BASIC_ROOM);
    expect(houseRoomOfLevel(0)).toBe(BASIC_ROOM);
    expect(houseRoomOfLevel(9)).toBe(BASIC_ROOM);
    expect(roomCapacity(BASIC_ROOM)).toBe(BASIC_ROOM_CAPACITY);
    expect(ROOMS.map((room) => room.id)).toEqual(["basic", "house-2", "house-3", "house-4"]);
    expect(LARGEST_HOUSE_ROOM).toBe(houseRoomOfLevel(4));
  });

  it.each(LEVELS)("Lv.$level 방으로 바꾸면 엔진 방 크기·문 장소가 따라가고, 처음 배치(Lv.1 좌표·창문 4.8)가 그대로 놓인다", ({ level, width, depth }) => {
    const room = houseRoomOfLevel(level);
    applyRoom(room);
    expect(currentRoom()).toBe(room);
    // 밖으로 장소는 방 앞끝 너머 출구 통로 발판 가운데에 선다(2026-12-06 출구 통로). 들어서는 자리는 방 앞끝 바로 안쪽이다
    expect(MARKS.door.approach).toEqual([{ x: width / 2, z: depth + 0.65 }]);
    expect(roomEntrySpot(currentRoom())).toEqual({ x: width / 2, z: depth - 0.5 });
    const fitted = fitLayoutToRoomBounds(DEFAULT_LOBBY_LAYOUT, room);
    expect(fitted).toBe(DEFAULT_LOBBY_LAYOUT);
    expect(isPlaceableLayout(fitted, room)).toBe(true);
    expect(withFixedPlacements(fitted).items.find((item) => item.type === "window")?.wall).toEqual({ wall: "back", along: 4.8 });
  });
});

describe("배치 본문의 가구 상한과 좌표(지금 방)", () => {
  it("기본(Lv.1) 방은 예전처럼 40개까지 읽고 41개는 읽지 않는다", () => {
    const base = defItems();
    expect(parseLobbyLayoutPayload(body(base, wardrobes(40 - base.length)))).not.toBeNull();
    expect(parseLobbyLayoutPayload(body(base, wardrobes(41 - base.length)))).toBeNull();
  });

  it.each(LEVELS)("Lv.$level 방에서는 $capacity개까지 읽고 하나 더는 읽지 않는다", ({ level, capacity }) => {
    applyRoom(houseRoomOfLevel(level));
    const base = defItems();
    expect(parseLobbyLayoutPayload(body(base, wardrobes(capacity - base.length)))).not.toBeNull();
    expect(parseLobbyLayoutPayload(body(base, wardrobes(capacity + 1 - base.length)))).toBeNull();
  });

  it.each(LEVELS)("Lv.$level 방에서는 바닥 x 0~$width·z 0~$depth(끝 포함), 뒷벽 along 0~$width, 옆벽 along 0~$depth 안만 읽는다", ({ level, width, depth }) => {
    applyRoom(houseRoomOfLevel(level));
    const withPiece = (piece: Item) => parseLobbyLayoutPayload(body([...defItems(), piece]));
    const floor = (x: number, z: number) => ({ id: "w9", type: "wardrobe", floor: { x, z, facing: 0 } });
    const frame = (wall: string, along: number) => ({ id: "f9", type: "frame", wall: { wall, along } });
    expect(withPiece(floor(width, depth))).not.toBeNull();
    expect(withPiece(floor(width + 0.5, depth))).toBeNull();
    expect(withPiece(floor(width, depth + 0.5))).toBeNull();
    expect(withPiece(frame("back", width))).not.toBeNull();
    expect(withPiece(frame("back", width + 0.5))).toBeNull();
    expect(withPiece(frame("left", depth))).not.toBeNull();
    expect(withPiece(frame("right", depth + 0.5))).toBeNull();
  });

  it("서버가 준 본문은 계정 단계를 몰라도 가장 큰 집(11×15, 110개) 한도로 읽는다", () => {
    expect(currentRoom()).toBe(BASIC_ROOM);
    const base = defItems();
    const far = { id: "w9", type: "wardrobe", floor: { x: 10.5, z: 14.5, facing: 0 } };
    expect(parseLobbyLayoutPayload(body([...base, far]))).toBeNull();
    expect(parseLobbyLayoutPayload(body([...base, far]), SERVER_LAYOUT_LIMITS)).not.toBeNull();
    expect(parseLobbyLayoutPayload(body(base, wardrobes(110 - base.length)), SERVER_LAYOUT_LIMITS)).not.toBeNull();
    expect(parseLobbyLayoutPayload(body(base, wardrobes(111 - base.length)), SERVER_LAYOUT_LIMITS)).toBeNull();
    expect(parseLobbyLayoutPayload(body([...base, { id: "w9", type: "wardrobe", floor: { x: 11.5, z: 3, facing: 0 } }]), SERVER_LAYOUT_LIMITS)).toBeNull();
  });
});

describe("받은 배치를 지금 방에 맞추기", () => {
  it("넓은 방 좌표의 배치를 기본 방에 맞추면 방 밖 가구만 보관함으로 가고 나머지는 제자리다", () => {
    const far = { id: "wardrobe-2", type: "wardrobe", floor: { x: 9.5, z: 13.5, facing: 0 as const } };
    const wide = makeLayout([...DEFAULT_LOBBY_LAYOUT.items, far], []);
    expect(layoutWithinRoom(wide, houseRoomOfLevel(4))).toBe(true);
    expect(layoutWithinRoom(wide, BASIC_ROOM)).toBe(false);
    const fitted = fitLayoutToRoomBounds(wide, BASIC_ROOM);
    expect(fitted.items.map((item) => item.id)).toEqual(DEFAULT_LOBBY_LAYOUT.items.map((item) => item.id));
    expect(fitted.stored).toEqual([{ id: "wardrobe-2", type: "wardrobe" }]);
    // 넓은 방에서는 그대로다
    expect(fitLayoutToRoomBounds(wide, houseRoomOfLevel(4))).toBe(wide);
  });
});

describe("꾸미기의 가구 상한", () => {
  it.each(LEVELS)("Lv.$level 방에서는 방과 보관함이 $capacity개면 더 더할 수 없다", ({ level, capacity }) => {
    applyRoom(houseRoomOfLevel(level));
    applyLobbyLayout(DEFAULT_LOBBY_LAYOUT);
    const base = activeLobbyLayout();
    const under = new LobbyEditor(makeLayout(base.items, wardrobes(capacity - 1 - base.items.length)));
    expect(under.addNew("plant")).not.toBe("limit");
    const full = new LobbyEditor(makeLayout(base.items, wardrobes(capacity - base.items.length)));
    expect(full.addNew("plant")).toBe("limit");
  });
});
