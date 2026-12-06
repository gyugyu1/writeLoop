// 실기기 QA B2(2026-12-06): 마일로가 광장 벤치에 앉은 채로 대화하면 카메라가 플레이어만 크게 잡고 마일로는 화면 왼쪽 끝에 머리카락만 보였다
// (벤치가 앞을 가림). 대화 상대 자리로 산책 자리(벤치 앞 1.3칸의 서는 자리)를 쓰고 벤치 정면을 보지 않았기 때문이다.
// 앉은 이웃은 실제 좌석 자리(benchSeatPoint)와 벤치 정면(facing)으로 비춰, 두 사람이 대화창 위 화면에 담기고 카메라는 벤치 앞쪽에 선다.
import { benchSeatPoint } from "@/components/lobby3d/lobby3d-npc-pose";
import {
  DIALOGUE_SHEET_COVER,
  DIALOGUE_VIEW,
  SEATED_FRONT_MAX_DEG,
  applyArea,
  dialogueCameraPose,
  dialogueSafeNear,
  seatedDialogueDirection,
  type CameraPose,
  type DialoguePerson,
  type FloorPoint
} from "@/lib/lobby3d/engine";
import { DEFAULT_VILLAGE_DATA } from "@/lib/lobby3d/village";
import { villageDialogueObstacles } from "@/lib/lobby3d/dialogue-obstacles";
import { ROAM, roamingBenches } from "@/lib/lobby3d/village-roaming";

const PHONE_ASPECT = 390 / 844;
type V = { x: number; y: number; z: number };
const sub = (a: V, b: V): V => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: V, b: V) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: V, b: V): V => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const norm = (a: V): V => {
  const l = Math.hypot(a.x, a.y, a.z);
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};
function project(pose: CameraPose, p: V) {
  const fwd = norm(sub(pose.lookAt, pose.position));
  const right = norm(cross(fwd, { x: 0, y: 1, z: 0 }));
  const up = cross(right, fwd);
  const v = sub(p, pose.position);
  const depth = dot(v, fwd);
  const tanV = Math.tan((pose.fovDeg * Math.PI) / 360);
  return { x: dot(v, right) / (depth * tanV * PHONE_ASPECT), y: dot(v, up) / (depth * tanV), depth };
}
/** 얼굴(머리 가운데 높이 1.6)이 대화창 위 화면 안에 있는지 */
function faceInFrame(pose: CameraPose & { near: number }, p: FloorPoint) {
  const s = project(pose, { x: p.x, y: 1.6, z: p.z });
  return Math.abs(s.x) <= 1 && s.y <= 1 && s.y >= -1 + 2 * DIALOGUE_SHEET_COVER && s.depth > pose.near;
}

const benches = roamingBenches(DEFAULT_VILLAGE_DATA);
/** 이웃에게 말을 걸러 플레이어가 서는 자리: 산책 자리(벤치 앞 서는 자리)에서 talkDistance만큼 여러 방향 */
function playerSpots(approach: FloorPoint, heading: number): FloorPoint[] {
  return [-60, -30, 0, 30, 60].map((deg) => {
    const a = heading + (deg * Math.PI) / 180;
    return { x: approach.x + Math.sin(a) * ROAM.talkDistance, z: approach.z + Math.cos(a) * ROAM.talkDistance };
  });
}

beforeAll(() => applyArea("village"));
afterAll(() => applyArea("room"));

describe("벤치에 앉은 이웃과의 대화 카메라", () => {
  it("광장 벤치가 있다", () => {
    expect(benches.length).toBeGreaterThan(0);
  });

  it("재현: 산책 자리(벤치 앞 서는 자리)로 비추면 앉은 이웃 얼굴이 화면에 담기지 않는 경우가 있다", () => {
    let cropped = 0;
    for (const bench of benches) {
      const seat = benchSeatPoint(bench);
      for (const player of playerSpots(bench.approach, bench.heading)) {
        const pose = dialogueCameraPose(player, { x: bench.approach.x, z: bench.approach.z }, PHONE_ASPECT, DIALOGUE_SHEET_COVER, true);
        if (!faceInFrame(pose, seat)) cropped += 1;
      }
    }
    expect(cropped).toBeGreaterThan(0);
  });

  it("좌석 자리·벤치 정면으로 비추면 두 사람 얼굴이 모두 대화창 위 화면 안에 있고, 카메라는 벤치 앞쪽에서 본다(나무 피하기 포함)", () => {
    const obstacles = villageDialogueObstacles(DEFAULT_VILLAGE_DATA);
    const front = Math.cos((SEATED_FRONT_MAX_DEG * Math.PI) / 180) - 1e-6;
    for (const bench of benches) {
      const seat: DialoguePerson = benchSeatPoint(bench);
      for (const player of playerSpots(bench.approach, bench.heading)) {
        for (const avoid of [undefined, obstacles]) {
          const pose = dialogueCameraPose(player, seat, PHONE_ASPECT, DIALOGUE_SHEET_COVER, true, [], avoid);
          const where = { bench: bench.index, player, avoid: Boolean(avoid) };
          expect({ ...where, player: faceInFrame(pose, player), seated: faceInFrame(pose, seat) }).toEqual({ ...where, player: true, seated: true });
          // 카메라 바닥 방향(두 사람 가운데 → 카메라)이 벤치 앞쪽이다(등받이가 앉은 몸을 가리지 않는다)
          const mid = { x: (player.x + seat.x) / 2, z: (player.z + seat.z) / 2 };
          const ux = pose.position.x - mid.x;
          const uz = pose.position.z - mid.z;
          const l = Math.hypot(ux, uz);
          expect((ux * Math.sin(bench.heading) + uz * Math.cos(bench.heading)) / l).toBeGreaterThanOrEqual(front - 0.05);
          // 두 사람의 머리·몸을 자르지 않고 clearance 밖에 선다
          expect(pose.near).toBeLessThanOrEqual(dialogueSafeNear(pose, [player, seat]) + 1e-6);
          for (const p of [player, seat]) expect(Math.hypot(pose.position.x - p.x, pose.position.y - 1.6, pose.position.z - p.z)).toBeGreaterThanOrEqual(DIALOGUE_VIEW.clearance - 1e-3);
        }
      }
    }
  });

  it("seatedDialogueDirection은 기본 방향이 벤치 앞쪽이면 그대로 쓰고, 뒤쪽이면 벤치 앞쪽으로 돌린다", () => {
    // 벤치가 -z를 본다(heading π): 기본 방향(앞 +z)은 등받이 뒤쪽이다
    const seated: DialoguePerson = { x: 0, z: 0, facing: Math.PI };
    const u = seatedDialogueDirection({ x: 2, z: 0 }, seated);
    expect(u.x * Math.sin(Math.PI) + u.z * Math.cos(Math.PI)).toBeGreaterThanOrEqual(Math.cos((SEATED_FRONT_MAX_DEG * Math.PI) / 180) - 1e-6);
    // 앉지 않은 사람은 기본 방향 그대로다
    const plain = seatedDialogueDirection({ x: 2, z: 0 }, { x: 0, z: 0 });
    expect(plain.z).toBeGreaterThan(0);
  });
});
