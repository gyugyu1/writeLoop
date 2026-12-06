// 방 가구 눕기·앉기의 몸 움직임(engine/furniture-use)과 클립(character-clips의 furnitureClip), 라룹이 펫 함께 쉬기(pet.setRest).
import {
  applyArea,
  applyLobbyLayout,
  furnitureLift,
  furnitureProgress,
  furnitureSpot,
  furnitureTilt,
  furniturePhaseSeconds,
  type FurnitureUseState
} from "@/lib/lobby3d/engine";
import { characterClipState, furnitureClip } from "@/lib/lobby3d/character-clips";
import { DEFAULT_LOBBY_LAYOUT } from "@/lib/lobby3d/lobby-layout";
import { PetSim, REST_SIT_AFTER_MS } from "@/lib/lobby3d/pet";

const LIE: Pick<FurnitureUseState, "kind" | "from" | "anchor"> = { kind: "lie", from: { x: 4.5, z: 7.5 }, anchor: { x: 6, z: 8.45, y: 0.82, heading: 0 } };
const DESK: Pick<FurnitureUseState, "kind" | "from" | "anchor"> = { kind: "desk", from: { x: 4.5, z: 2.5 }, anchor: { x: 4.5, z: 1.5, y: 0.67, heading: Math.PI } };

describe("눕기·앉기 진행도", () => {
  test("눕기: 진행도 0은 서는 자리에 서 있고, 1은 매트리스 높이에 반듯이 누워 있다(중간에 폴짝 오른다)", () => {
    expect(furnitureSpot(LIE, 0)).toEqual(LIE.from);
    expect(furnitureSpot(LIE, 1)).toEqual({ x: 6, z: 8.45 });
    expect(furnitureLift(LIE, 0)).toBe(0);
    expect(furnitureLift(LIE, 1)).toBeCloseTo(0.82, 6);
    expect(furnitureLift(LIE, 0.25)).toBeGreaterThan(0.82 * 0.5);
    // 동작 줄이기면 폴짝 호를 뺀다
    expect(furnitureLift(LIE, 0.25, false)).toBeLessThan(furnitureLift(LIE, 0.25, true));
    expect(furnitureTilt(LIE, 0.3)).toBe(0);
    expect(furnitureTilt(LIE, 1)).toBe(1);
  });

  test("책상: 앞 40% 동안 의자 앞으로 옮겨 가고(들리지 않음), 그 뒤 의자 높이로 올라앉는다. 눕히지 않는다", () => {
    expect(furnitureSpot(DESK, 0.4)).toEqual(DESK.anchor && { x: 4.5, z: 1.5 });
    expect(furnitureLift(DESK, 0.4)).toBe(0);
    expect(furnitureLift(DESK, 1)).toBeCloseTo(0.67, 6);
    expect(furnitureTilt(DESK, 1)).toBe(0);
  });

  test("나오기는 들어가기를 거꾸로 돈다: 시작 진행도에서 줄어 0이 되면 끝나고, 동작 줄이기면 바로 바뀐다", () => {
    expect(furnitureProgress("in", 0.55, 1.1)).toBeCloseTo(0.5, 6);
    expect(furnitureProgress("out", 0.45, 0.9, 1)).toBeCloseTo(0.5, 6);
    expect(furnitureProgress("out", 0.1, 0.9, 0.3)).toBeCloseTo(0.3 - 0.1 / 0.9, 6);
    expect(furnitureProgress("out", 5, 0.9, 1)).toBe(0);
    expect(furniturePhaseSeconds("lie", "in", true)).toBe(0);
    expect(furniturePhaseSeconds("desk", "out", true)).toBe(0);
    expect(furniturePhaseSeconds("lie", "in", false)).toBeGreaterThan(0);
    expect(furnitureProgress("in", 0, 0)).toBe(1);
    expect(furnitureProgress("out", 0, 0, 1)).toBe(0);
  });
});

describe("눕기·앉기 클립", () => {
  test("눕기는 sleep을 틀고(누워 있는 동안 반복), 다리·팔을 펴는 정도는 눕힌 정도와 같다", () => {
    expect(furnitureClip({ kind: "lie", phase: "hold", t: 4, k: 1 })).toEqual({ clip: "sleep", time: 1, weight: 1 });
    expect(furnitureClip({ kind: "lie", phase: "in", t: 0.1, k: 0.1 })).toBeNull();
    const state = characterClipState({ speed: 0, action: null, furniture: { kind: "lie", phase: "hold", t: 0.5, k: 1 } });
    expect(state).toMatchObject({ actionClip: "sleep", actionWeight: 1, restPose: 1 });
  });

  test("책상은 일기 책상 의자 클립: 올라앉기 → 앉아 있기 → 일어나기, 옮겨 가는 동안은 클립 없이 걷는다", () => {
    expect(furnitureClip({ kind: "desk", phase: "in", t: 0.2, k: 0.2 })).toBeNull();
    expect(furnitureClip({ kind: "desk", phase: "in", t: 0.7, k: 0.7 })).toMatchObject({ clip: "chair_sit_down" });
    expect(furnitureClip({ kind: "desk", phase: "hold", t: 3, k: 1 })).toEqual({ clip: "chair_sit_idle", time: 1, weight: 1 });
    expect(furnitureClip({ kind: "desk", phase: "out", t: 0.1, k: 0.9 })).toMatchObject({ clip: "chair_stand_up" });
    expect(furnitureClip({ kind: "desk", phase: "out", t: 0.8, k: 0.2 })).toBeNull();
    expect(characterClipState({ speed: 0, action: null, furniture: { kind: "desk", phase: "hold", t: 0, k: 1 } }).restPose).toBe(0);
  });

  test("가구로 걸어가는 중(approach)은 평소처럼 걷거나 동작한다", () => {
    const state = characterClipState({ speed: 2.4, action: { type: "wave", t: 0.5 }, furniture: { kind: "lie", phase: "approach", t: 0, k: 0 } });
    expect(state.actionClip).toBe("wave");
    expect(state.walkWeight).toBeGreaterThan(0);
    expect(state.restPose).toBe(0);
  });
});

describe("라룹이 펫 함께 쉬기", () => {
  beforeEach(() => {
    applyArea("room");
    applyLobbyLayout(DEFAULT_LOBBY_LAYOUT);
  });

  test("쉴 자리가 생기면 그곳으로 걸어가 누운 플레이어 쪽을 보고 곧 앉고, 자리를 거두면 일어난다", () => {
    const pet = new PetSim({ random: () => 0.5 });
    const leader = { x: 4.2, z: 8.5, heading: 0, moving: false };
    pet.placeBeside(leader, 0);
    const spot = { x: 6.5, z: 9.5 };
    pet.setRest(spot);
    expect(pet.resting).toBe(true);
    let now = 0;
    for (let i = 0; i < 300; i += 1) {
      now += 1000 / 30;
      pet.update(1 / 30, now, leader);
    }
    expect(Math.hypot(pet.x - spot.x, pet.z - spot.z)).toBeLessThan(0.1);
    expect(pet.posture?.kind).toBe("sitting");
    expect(REST_SIT_AFTER_MS).toBeLessThan(2000);
    pet.setRest(null);
    expect(pet.resting).toBe(false);
    expect(pet.posture?.kind).toBe("standing-up");
  });
});

afterAll(() => {
  applyLobbyLayout(DEFAULT_LOBBY_LAYOUT);
});
