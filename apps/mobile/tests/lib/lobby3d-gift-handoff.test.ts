// 이웃 선물 건네기 3D 효과(2026-12-08): 양방향 시작·끝점(앉은 이웃·바닥 높이), 포물선 좌표·크기·회전, 팝·스파클,
// 요청 id·대화 여부에 따른 재생/무시, 도착 소리 한 번, 끝난 뒤 정리, near 안전 값, 그림 재사용과 dispose.
import * as THREE from "three";

// three·three 예제 모듈은 ESM이라 다른 3D 시험처럼 Node 기본 require로 진짜를 불러온다
jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const nodePath = (process as unknown as { getBuiltinModule: (id: string) => typeof import("path") }).getBuiltinModule("path");
  const file = nodePath.join(nodePath.dirname(require.resolve("three")), "three.module.js");
  return nodeModule.createRequire(file)(file);
});
jest.mock("three/examples/jsm/geometries/RoundedBoxGeometry.js", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const nodePath = (process as unknown as { getBuiltinModule: (id: string) => typeof import("path") }).getBuiltinModule("path");
  const file = nodePath.join(nodePath.dirname(require.resolve("three")), "..", "examples", "jsm", "geometries", "RoundedBoxGeometry.js");
  return nodeModule.createRequire(file)(file);
});
import { buildGiftHandoff } from "@/components/lobby3d/gift-handoff-fx";
import { dialogueCameraPose, guardDialogueCamera, DIALOGUE_SHEET_COVER } from "@/lib/lobby3d/engine/camera";
import {
  GIFT_HANDOFF,
  GIFT_HANDOFF_TOTAL_MS,
  GiftHandoffFx,
  giftBoxPoseAt,
  giftHandoffPath,
  giftSafeNear,
  giftSparkleAt
} from "@/lib/lobby3d/gift-handoff";

const player = { x: 0, z: 0 };
const npc = { x: 2, z: 0 };
const talk = { npc };
const flat = (p: { x: number; z: number }) => Math.hypot(p.x, p.z);

describe("선물 길(giftHandoffPath)", () => {
  it("이웃→플레이어는 이웃 손 앞에서 시작해 플레이어 손 앞에서 끝난다", () => {
    const path = giftHandoffPath("npc-to-player", player, npc)!;
    expect(path.from.x).toBeCloseTo(npc.x - GIFT_HANDOFF.reach, 6);
    expect(path.to.x).toBeCloseTo(player.x + GIFT_HANDOFF.reach, 6);
    expect(path.from.z).toBeCloseTo(0, 6);
    expect(path.from.y).toBeCloseTo(GIFT_HANDOFF.handY, 6);
    expect(path.to.y).toBeCloseTo(GIFT_HANDOFF.handY, 6);
    // 플레이어 쪽(-x)으로 난다
    expect(Math.sin(path.heading)).toBeCloseTo(-1, 6);
  });

  it("플레이어→이웃은 반대로 플레이어 손 앞에서 이웃 손 앞까지다", () => {
    const back = giftHandoffPath("player-to-npc", player, npc)!;
    const forth = giftHandoffPath("npc-to-player", player, npc)!;
    expect(back.from).toEqual(forth.to);
    expect(back.to).toEqual(forth.from);
    expect(Math.sin(back.heading)).toBeCloseTo(1, 6);
  });

  it("앉은 이웃(facing)은 손 높이가 낮고, 마을 바닥 높이를 더한다", () => {
    const seated = { x: 2, z: 0, facing: Math.PI };
    const ground = (x: number) => (x > 1 ? 0.4 : 0.1);
    const give = giftHandoffPath("npc-to-player", player, seated, ground)!;
    expect(give.from.y).toBeCloseTo(0.4 + GIFT_HANDOFF.handY - GIFT_HANDOFF.seatedDrop, 6);
    expect(give.to.y).toBeCloseTo(0.1 + GIFT_HANDOFF.handY, 6);
    const take = giftHandoffPath("player-to-npc", player, seated, ground)!;
    expect(take.to.y).toBeCloseTo(0.4 + GIFT_HANDOFF.handY - GIFT_HANDOFF.seatedDrop, 6);
  });

  it("두 사람이 가까우면 사이 거리의 일부만 내밀어 시작·끝점이 엇갈리지 않고, 같은 자리면 길이 없다", () => {
    const close = giftHandoffPath("npc-to-player", player, { x: 1, z: 0 })!;
    expect(close.from.x).toBeGreaterThan(close.to.x);
    expect(giftHandoffPath("npc-to-player", player, { x: 0, z: 0 })).toBeNull();
  });
});

describe("상자 모습(giftBoxPoseAt)", () => {
  const path = giftHandoffPath("npc-to-player", player, npc)!;

  it("건네는 단계는 시작점에서 작게 출발해 포물선 꼭대기를 지나 끝점에 닿는다", () => {
    const start = giftBoxPoseAt(0, path)!;
    expect(start.phase).toBe("flight");
    expect(start.x).toBeCloseTo(path.from.x, 6);
    expect(start.y).toBeCloseTo(path.from.y, 6);
    expect(start.scale).toBeCloseTo(GIFT_HANDOFF.startScale, 6);
    const mid = giftBoxPoseAt(GIFT_HANDOFF.flightMs / 2, path)!;
    expect(mid.x).toBeCloseTo((path.from.x + path.to.x) / 2, 6);
    expect(mid.y).toBeCloseTo(path.from.y + path.arc, 6);
    expect(mid.scale).toBeGreaterThan(0.95);
    expect(mid.tilt).toBeCloseTo(GIFT_HANDOFF.tilt, 6);
    const end = giftBoxPoseAt(GIFT_HANDOFF.flightMs - 0.001, path)!;
    expect(end.x).toBeCloseTo(path.to.x, 3);
    expect(end.y).toBeCloseTo(path.to.y, 3);
    expect(end.yaw).toBeCloseTo(GIFT_HANDOFF.spin, 3);
  });

  it("날아가는 동안 x는 끝점 쪽으로만 가고 크기는 처음보다 작아지지 않는다", () => {
    let lastX = Infinity;
    for (let ms = 0; ms < GIFT_HANDOFF.flightMs; ms += 20) {
      const pose = giftBoxPoseAt(ms, path)!;
      expect(pose.x).toBeLessThanOrEqual(lastX + 1e-9);
      expect(pose.scale).toBeGreaterThanOrEqual(GIFT_HANDOFF.startScale - 1e-9);
      expect(pose.y).toBeGreaterThanOrEqual(Math.min(path.from.y, path.to.y) - 1e-9);
      lastX = pose.x;
    }
  });

  it("팝 단계는 끝점 위로 톡 튀며 부풀었다 작아져 사라지고, 끝나면 null", () => {
    const swell = giftBoxPoseAt(GIFT_HANDOFF.flightMs + GIFT_HANDOFF.popMs * 0.35, path)!;
    expect(swell.phase).toBe("pop");
    expect(swell.scale).toBeCloseTo(1 + GIFT_HANDOFF.popSwell, 6);
    expect(swell.y).toBeGreaterThan(path.to.y);
    expect(swell.x).toBe(path.to.x);
    const fading = giftBoxPoseAt(GIFT_HANDOFF.flightMs + GIFT_HANDOFF.popMs - 1, path)!;
    expect(fading.scale).toBeLessThan(0.05);
    expect(giftBoxPoseAt(GIFT_HANDOFF.flightMs + GIFT_HANDOFF.popMs, path)).toBeNull();
    expect(giftBoxPoseAt(-1, path)).toBeNull();
  });
});

describe("스파클(giftSparkleAt)", () => {
  it("팝과 함께 위·바깥으로 퍼지며 금빛·크림빛이 번갈아 나오고 시간이 지나면 끝난다", () => {
    const early = giftSparkleAt(30, 0, 0)!;
    const late = giftSparkleAt(GIFT_HANDOFF.sparkleMs * 0.8, 0, 0)!;
    expect(flat({ x: late.dx, z: late.dz })).toBeGreaterThan(flat({ x: early.dx, z: early.dz }));
    expect(late.dy).toBeGreaterThan(early.dy);
    expect(giftSparkleAt(100, 0, 0)!.gold).toBe(true);
    expect(giftSparkleAt(100, 1, 0)!.gold).toBe(false);
    expect(giftSparkleAt(GIFT_HANDOFF.sparkleMs, 0, 0)).toBeNull();
    expect(giftSparkleAt(-1, 0, 0)).toBeNull();
  });
});

describe("선물 건네기 상태(GiftHandoffFx)", () => {
  it("새 id면 한 번 재생하고 같은 id는 다시 재생하지 않는다", () => {
    const fx = new GiftHandoffFx();
    expect(fx.request({ id: 1, direction: "npc-to-player" }, player, talk, 1000)).toBe(true);
    expect(fx.active(1000)).toBe(true);
    expect(fx.request({ id: 1, direction: "npc-to-player" }, player, talk, 1100)).toBe(false);
    expect(fx.request({ id: 2, direction: "player-to-npc" }, player, talk, 1200)).toBe(true);
    expect(fx.path!.from.x).toBeCloseTo(player.x + GIFT_HANDOFF.reach, 6);
  });

  it("대화 중이 아니거나 혼잣말·라룹이 펫 대화·요청 없음이면 안전하게 무시한다", () => {
    const fx = new GiftHandoffFx();
    expect(fx.request(null, player, talk, 0)).toBe(false);
    expect(fx.request(undefined, player, talk, 0)).toBe(false);
    expect(fx.request({ id: 1, direction: "npc-to-player" }, player, null, 0)).toBe(false);
    expect(fx.request({ id: 2, direction: "npc-to-player" }, player, { npc, solo: true }, 0)).toBe(false);
    expect(fx.request({ id: 3, direction: "npc-to-player" }, player, { npc: { ...npc, pet: true } }, 0)).toBe(false);
    expect(fx.request({ id: 4, direction: "npc-to-player" }, player, { npc: { x: 0, z: 0 } }, 0)).toBe(false);
    expect(fx.active(0)).toBe(false);
    expect(fx.box(0)).toBeNull();
    expect(fx.sparkleOrigin(0)).toBeNull();
    expect(fx.takeArrival(10_000)).toBe(false);
    // 무시한 id도 본 것으로 둬 대화가 시작된 뒤 다시 재생하지 않는다
    expect(fx.request({ id: 4, direction: "npc-to-player" }, player, talk, 0)).toBe(false);
  });

  it("받는 사람 앞에 닿는 순간 도착을 한 번만 알리고, 스파클은 팝 동안만 있다", () => {
    const fx = new GiftHandoffFx();
    fx.request({ id: 7, direction: "player-to-npc" }, player, talk, 0);
    expect(fx.takeArrival(GIFT_HANDOFF.flightMs - 1)).toBe(false);
    expect(fx.sparkleOrigin(GIFT_HANDOFF.flightMs - 1)).toBeNull();
    expect(fx.takeArrival(GIFT_HANDOFF.flightMs)).toBe(true);
    expect(fx.takeArrival(GIFT_HANDOFF.flightMs + 10)).toBe(false);
    const origin = fx.sparkleOrigin(GIFT_HANDOFF.flightMs + 50)!;
    expect(origin.at).toEqual(fx.path!.to);
    expect(origin.popAgeMs).toBe(50);
  });

  it("끝나면 상태를 지우고(active false) 구역이 바뀌면 clear로 멈춘다", () => {
    const fx = new GiftHandoffFx();
    fx.request({ id: 1, direction: "npc-to-player" }, player, talk, 0);
    expect(fx.box(GIFT_HANDOFF_TOTAL_MS - 1)).not.toBeUndefined();
    expect(fx.active(GIFT_HANDOFF_TOTAL_MS)).toBe(false);
    expect(fx.box(GIFT_HANDOFF_TOTAL_MS)).toBeNull();
    expect(fx.path).toBeNull();
    fx.request({ id: 2, direction: "npc-to-player" }, player, talk, 0);
    fx.clear();
    expect(fx.active(10)).toBe(false);
    expect(fx.request({ id: 2, direction: "npc-to-player" }, player, talk, 20)).toBe(false);
  });
});

describe("near 안전(giftSafeNear)", () => {
  it("대화 카메라에서 날아가는 상자 전체가 near 면보다 멀다", () => {
    const pose = guardDialogueCamera(dialogueCameraPose(player, npc, 9 / 19.5, DIALOGUE_SHEET_COVER, true), [player, npc]);
    const path = giftHandoffPath("npc-to-player", player, npc)!;
    const f = new THREE.Vector3(pose.lookAt.x - pose.position.x, pose.lookAt.y - pose.position.y, pose.lookAt.z - pose.position.z).normalize();
    for (let ms = 0; ms < GIFT_HANDOFF.flightMs + GIFT_HANDOFF.popMs; ms += 25) {
      const box = giftBoxPoseAt(ms, path)!;
      const near = Math.min(pose.near, giftSafeNear(pose, box, box.scale));
      const depth = new THREE.Vector3(box.x - pose.position.x, box.y - pose.position.y, box.z - pose.position.z).dot(f);
      expect(depth - GIFT_HANDOFF.boundRadius * box.scale).toBeGreaterThan(near);
    }
  });

  it("상자가 카메라 바로 앞이면 near를 그 앞까지 줄이고, 카메라 뒤면 0.1", () => {
    const pose = { position: { x: 0, y: 0, z: 10 }, lookAt: { x: 0, y: 0, z: 0 }, fovDeg: 40 };
    expect(giftSafeNear(pose, { x: 0, y: 0, z: 8 }, 1)).toBeCloseTo(2 - GIFT_HANDOFF.boundRadius - GIFT_HANDOFF.nearMargin, 6);
    expect(giftSafeNear(pose, { x: 0, y: 0, z: 12 }, 1)).toBe(0.1);
  });
});

describe("선물 상자 그림(buildGiftHandoff)", () => {
  it("한 번 만든 상자·스파클을 재생마다 다시 쓰고, 끝나면 숨긴다", () => {
    const built = buildGiftHandoff();
    const fx = new GiftHandoffFx();
    const box = built.group.getObjectByName("gift-box")!;
    const sparks = built.group.getObjectByName("gift-sparkles") as THREE.InstancedMesh;
    const meshCount = () => {
      let n = 0;
      built.group.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) n += 1;
      });
      return n;
    };
    const before = meshCount();
    built.update(fx, 0);
    expect(box.visible).toBe(false);
    expect(sparks.visible).toBe(false);

    fx.request({ id: 1, direction: "npc-to-player" }, player, talk, 0);
    built.update(fx, GIFT_HANDOFF.flightMs / 2);
    expect(box.visible).toBe(true);
    expect(box.position.y).toBeCloseTo(giftBoxPoseAt(GIFT_HANDOFF.flightMs / 2, fx.path!)!.y, 6);
    built.update(fx, GIFT_HANDOFF.flightMs + 80);
    expect(sparks.visible).toBe(true);
    expect(sparks.count).toBeGreaterThan(0);
    built.update(fx, GIFT_HANDOFF_TOTAL_MS + 1);
    expect(box.visible).toBe(false);
    expect(sparks.visible).toBe(false);

    fx.request({ id: 2, direction: "player-to-npc" }, player, talk, 5000);
    built.update(fx, 5000 + GIFT_HANDOFF.flightMs / 2);
    expect(box.visible).toBe(true);
    expect(meshCount()).toBe(before);
    built.dispose();
  });

  it("dispose하면 장면에서 빠지고 모든 기하·재질을 놓는다", () => {
    const scene = new THREE.Scene();
    const built = buildGiftHandoff();
    scene.add(built.group);
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    built.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      geometries.add(mesh.geometry);
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(m);
    });
    expect(geometries.size).toBeGreaterThan(4);
    const disposed = new Set<unknown>();
    for (const item of [...geometries, ...materials]) item.addEventListener("dispose", () => disposed.add(item));
    built.dispose();
    expect(built.group.parent).toBeNull();
    expect(disposed.size).toBe(geometries.size + materials.size);
  });
});
