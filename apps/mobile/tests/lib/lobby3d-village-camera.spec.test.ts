// [spec] qa 테스트(작업 088 ① 마을 장면, 새 기능, 모바일): 마을 카메라(C1~C4, C6, C7).
// 기대값은 시나리오(private 작업 폴더 088-2026-11-13-바깥-마을/02-마을-장면/02-qa-scenarios.md)와
// 결정(04-main-decision.md 6: 카메라는 마을 범위(바닥) 안에서 따라가며 멈춘다)에서만 가져온다. "방과 같은" 값(기울기 42도, 시야각 30도,
// 카메라가 옆으로 돌지 않음, 따라갈 점을 그대로 따라감)은 지금 방 카메라의 값이다.
// 구현 코드는 부르는 방법(engine.ts의 applyArea·cameraPose·isFree·VIEW_WIDTH_*, village.ts의 VILLAGE_PLACES, village-layout.json의 분수 자리)을
// 알려고만 읽었다. 화면 크기는 명세에 없어 기존 방 카메라 시험과 같은 세 폰 화면을 쓴다.
// C2는 07-main-decision.md(사용자 결정)로 고쳤다(아래 C2 위 설명).
// 19 결정(사용자, 마을 70×60칸으로 넓힘·새 배치)으로 옛 크기 28×24를 적은 곳(칸 찾기 범위, C2의 "마을 가운데 둘레" 자리와 깊이 24,
// C3의 마을 칸 범위·모퉁이, C4의 오른쪽 끝 자리)을 마을 데이터의 크기로 고쳤다. 옛 자리는 마을 가운데(14, 12)에서 잰 거리를 그대로 새 가운데에 옮겼다. 단언하는 규칙은 그대로다.
// 작업 115 ①(마을 경계를 원으로) 명세의 "고칠 기존 테스트"(카메라 범위)로 qa가 C4를 고쳤다(115 ① qa 보고 02-경계와-마을-모델/02-qa-tests.md):
// 115는 사각형 가장자리 줄 대신 원(가운데 (29, 26), 반지름 26) 밖을 막아, 걸을 수 있는 왼쪽·오른쪽 끝이 x 1.5·68.5 근처가 아니라 원의 왼쪽·오른쪽 끝이 된다.
// 그래서 C4의 "끝 근처 두 자리"를 x 1.5·2.5(오른쪽 w−1.5·w−2.5) 고정 대신, 걸어갈 수 있는 칸 가운데 나란한 두 칸이 가장 왼쪽(오른쪽)인 곳으로 찾는다.
// 지금(사각형)은 그 두 자리가 옛 자리 x 1.5·2.5(68.5·67.5)와 같다. 단언(두 자리에서 카메라 보는 점 x가 같다)은 그대로다.
// C3(화면 아래에 보이는 바닥은 마을 칸 0~70, 0~60 안)은 새 카메라 범위(x 3~55, z 0~52)가 그 안이라 그대로 둔다(새 범위는 115 qa 테스트가 본다).
// 2026-12-04(사용자 요청: 모여봐요 동물의 숲처럼 마을 일반 시점에도 하늘이 담기게)로 C1을 고쳤다. 마을 카메라는 방과 같은 값(42도·30도) 대신
// 덜 숙인 VILLAGE_VIEW(내려다보는 각 30도, 시야각 36도)로 보고, 옆으로 돌지 않는 것은 그대로다. 다른 단언은 그대로다.
import { VIEW_WIDTH_DEFAULT, VIEW_WIDTH_MAX, VIEW_WIDTH_MIN, VILLAGE_BOUNDS, VILLAGE_VIEW, applyArea, cameraPose, isFree, type FloorPoint } from "@/lib/lobby3d/engine";


// 섬 확장(2026-12-05)으로 고쳤다: 걷기 바닥은 섬 전체(음수 좌표에서 시작, X0~X1·Z0~Z1)이고, 카메라 끝 상자(VILLAGE_BOUNDS)는
// 해안선 너머 바다를 몇 칸 더 덮는다. 그래서 C3은 "화면 아래 끝에 보이는 바닥이 카메라 끝 상자 안", 네 모퉁이 자리는 섬 바닥 모퉁이에서 고른다.
const X0 = VILLAGE.originX;
const X1 = VILLAGE.originX + VILLAGE.width;
const Z0 = VILLAGE.originZ;
const Z1 = VILLAGE.originZ + VILLAGE.depth;
import LAYOUT from "../__fixtures__/village-layout-pre-town-hall.json";
// 2026-12-05 마을 시청·중앙 광장 개편: 이 명세는 개편 전 배치(tests/__fixtures__/village-pre-town-hall)를 테스트 데이터로 본다. 새 배치는 village-generator·village-town-hall-plaza 테스트가 본다.
import { PRE_VILLAGE as VILLAGE, PRE_VILLAGE_PLACES as VILLAGE_PLACES, PRE_TOWN_HALL_DATA as PRE_DATA_FOR_ENGINE } from "../__fixtures__/village-pre-town-hall";
import { applyVillageData as applyVillageDataForSpec } from "@/lib/lobby3d/engine";
import { DEFAULT_VILLAGE_DATA as LIVE_VILLAGE_DATA } from "@/lib/lobby3d/village";
beforeAll(() => applyVillageDataForSpec(PRE_DATA_FOR_ENGINE));
afterAll(() => applyVillageDataForSpec(LIVE_VILLAGE_DATA));

type Vec3 = { x: number; y: number; z: number };
type Pose = { position: Vec3; lookAt: Vec3; fovDeg: number };
type Screen = [number, number];

const SCREENS: Screen[] = [
  [360, 640],
  [390, 844],
  [412, 915]
];
const PHONE: Screen = [390, 844];
const EPS = 1e-6;

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(a.x, a.y, a.z);
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};

function pose(follow: FloorPoint, viewWidth: number, [w, h]: Screen): Pose {
  return cameraPose(follow, viewWidth, w / h) as Pose;
}

function camera(p: Pose, [w, h]: Screen) {
  const f = norm(sub(p.lookAt, p.position));
  const r = norm(cross(f, { x: 0, y: 1, z: 0 }));
  const u = cross(r, f);
  const tanV = Math.tan((p.fovDeg * Math.PI) / 360);
  const tanH = tanV * (w / h);
  return {
    /** 화면 점(가운데 0, 왼쪽·아래 -1, 오른쪽·위 +1)에서 쏜 선이 바닥(높이 0)에 닿는 점. 닿지 않으면 null. */
    groundAt(sx: number, sy: number): FloorPoint | null {
      const d = { x: f.x + r.x * sx * tanH + u.x * sy * tanV, y: f.y + r.y * sx * tanH + u.y * sy * tanV, z: f.z + r.z * sx * tanH + u.z * sy * tanV };
      if (d.y >= 0) return null;
      const t = -p.position.y / d.y;
      return { x: p.position.x + d.x * t, z: p.position.z + d.z * t };
    },
    project(q: Vec3) {
      const d = sub(q, p.position);
      const depth = dot(d, f);
      return { x: dot(d, r) / (depth * tanH), y: dot(d, u) / (depth * tanV), depth };
    }
  };
}

function nearestFreeTile(target: FloorPoint): FloorPoint {
  let best: FloorPoint | null = null;
  for (let c = X0; c < X1; c += 1) {
    for (let r = Z0; r < Z1; r += 1) {
      const p = { x: c + 0.5, z: r + 0.5 };
      if (isFree(p.x, p.z) && (!best || Math.hypot(p.x - target.x, p.z - target.z) < Math.hypot(best.x - target.x, best.z - target.z))) best = p;
    }
  }
  expect(best).not.toBeNull();
  return best!;
}

function viewWidths(): [string, number][] {
  const list: [string, number][] = [
    ["가장 가까이", VIEW_WIDTH_MIN],
    ["기본값", VIEW_WIDTH_DEFAULT],
    ["가장 멀리", VIEW_WIDTH_MAX]
  ];
  for (const k of [0.25, 0.5, 0.75]) list.push([`사이 ${k}`, VIEW_WIDTH_MIN + (VIEW_WIDTH_MAX - VIEW_WIDTH_MIN) * k]);
  return list;
}

beforeEach(() => {
  applyArea("village");
});

afterEach(() => {
  applyArea("room");
});

describe("[spec] 마을 카메라(C1~C4, C6, C7)", () => {
  it("C1: 마을 시점(VILLAGE_VIEW: 시야각 38도, 내려다보는 각 18도)으로 보고, 옆으로 돌지 않는다", () => {
    expect(VILLAGE_VIEW).toEqual({ pitchDeg: 18, fovDeg: 38 });
    const follow = nearestFreeTile({ x: LAYOUT.fountain.x - 3, z: LAYOUT.fountain.z });
    const p = pose(follow, VIEW_WIDTH_DEFAULT, PHONE);
    expect(p.fovDeg).toBe(38);
    const d = sub(p.lookAt, p.position);
    const pitch = (Math.atan2(-d.y, Math.hypot(d.x, d.z)) * 180) / Math.PI;
    expect(Math.abs(pitch - 18)).toBeLessThanOrEqual(EPS);
    expect(Math.abs(p.position.x - p.lookAt.x)).toBeLessThanOrEqual(EPS);
  });

  // 07-main-decision.md(사용자 결정 "테스트를 고침", 2026-11-13)로 고쳤다: 가로로 따라가는 부분(기본 거리)은 그대로이고,
  // "앞으로 2칸 가면 보는 점도 2칸"은 마을 깊이가 화면에 다 들어오지 않는 가까운 거리(가장 가까이 4.0)에서 본다.
  // 그 거리에서 마을 깊이가 화면에 다 들어오지 않는다는 전제도 함께 확인한다(화면 아래 끝에 보이는 바닥이 마을 앞끝보다 뒤다.
  // 낮게 내려다보는 시점(2026-12-05)에서는 화면 위 끝이 하늘이라, 위·아래 끝 바닥의 깊이 폭 대신 아래 끝으로 본다).
  it("C2: 마을 끝에서 먼 곳에서는 라룹이를 가로로 따라가고(보는 점 x = 따라갈 점 x), 마을 깊이가 다 들어오지 않는 가까운 거리에서는 앞으로 2칸 가면 보는 점도 2칸 간다", () => {
    const cx = VILLAGE.originX + VILLAGE.width / 2;
    const cz = VILLAGE.originZ + VILLAGE.depth / 2;
    let base: FloorPoint | null = null;
    for (let z = cz - 2.5; z <= cz + 1.5 && !base; z += 1) {
      for (let x = cx - 4.5; x <= cx + 2.5 && !base; x += 1) {
        if (isFree(x, z) && isFree(x + 3, z) && isFree(x, z + 2)) base = { x, z };
      }
    }
    expect(base).not.toBeNull();
    const a = pose(base!, VIEW_WIDTH_DEFAULT, PHONE);
    const right = pose({ x: base!.x + 3, z: base!.z }, VIEW_WIDTH_DEFAULT, PHONE);
    expect(Math.abs(a.lookAt.x - base!.x)).toBeLessThanOrEqual(EPS);
    expect(Math.abs(right.lookAt.x - (base!.x + 3))).toBeLessThanOrEqual(EPS);

    // 앞뒤로 따라가는지는 마을 깊이 가운데 둘레의, 앞뒤 끝에서 먼 걸어갈 수 있는 두 자리 (x, z)와 (x, z+2)로 본다
    let mid: FloorPoint | null = null;
    for (const z of [cz - 0.5, cz + 0.5, cz - 1.5, cz + 1.5]) {
      for (let x = cx - 4.5; x <= cx + 5.5 && !mid; x += 1) if (isFree(x, z) && isFree(x, z + 2)) mid = { x, z };
      if (mid) break;
    }
    expect(mid).not.toBeNull();
    const near = pose(mid!, VIEW_WIDTH_MIN, PHONE);
    const nearFront = pose({ x: mid!.x, z: mid!.z + 2 }, VIEW_WIDTH_MIN, PHONE);
    const cam = camera(near, PHONE);
    const bottom = cam.groundAt(0, -1);
    expect(bottom).not.toBeNull();
    expect(bottom!.z).toBeLessThan(VILLAGE.depth);
    expect(Math.abs(nearFront.lookAt.z - near.lookAt.z - 2)).toBeLessThanOrEqual(EPS);
  });

  it("C3: 어느 화면·거리·자리에서도 화면 아래 모서리 둘과 아래 가운데에 보이는 바닥은 마을 칸 안이다", () => {
    const follows: FloorPoint[] = [
      nearestFreeTile({ x: X0, z: Z0 }),
      nearestFreeTile({ x: X1, z: Z0 }),
      nearestFreeTile({ x: X0, z: Z1 }),
      nearestFreeTile({ x: X1, z: Z1 }),
      ...Object.values(VILLAGE_PLACES).map((p) => p.approach[0])
    ];
    const outside: string[] = [];
    for (const screen of SCREENS) {
      for (const [name, width] of viewWidths()) {
        for (const follow of follows) {
          const cam = camera(pose(follow, width, screen), screen);
          for (const [sx, sy] of [
            [-1, -1],
            [1, -1],
            [0, -1]
          ]) {
            const g = cam.groundAt(sx, sy);
            const b = VILLAGE_BOUNDS;
            const ok = g !== null && g.x >= b.minX - EPS && g.x <= b.maxX + EPS && g.z >= b.minZ - EPS && g.z <= b.maxZ + EPS;
            if (!ok) outside.push(`${screen.join("x")} ${name} 라룹이(${follow.x},${follow.z}) 화면(${sx},${sy}) → ${g ? `${g.x.toFixed(3)},${g.z.toFixed(3)}` : "닿지 않음"}`);
          }
        }
      }
    }
    expect(outside).toEqual([]);
  });

  // C7: 19 결정(마을 70×60칸)으로 마을이 깊어져 더한 테스트. 명세 "라룹이를 부드럽게 따라간다"와 시나리오 C2("라룹이를 따라간다")에서,
  // 따라가는 카메라라면 라룹이가 선 자리(발밑)는 어느 화면·거리에서도 화면 안에 있어야 한다고 본다.
  it("C7: 어느 화면·거리에서도 라룹이가 선 자리(장소 넷의 서는 자리, 네 모퉁이 근처)가 화면 안에 보인다", () => {
    const follows: FloorPoint[] = [
      nearestFreeTile({ x: X0, z: Z0 }),
      nearestFreeTile({ x: X1, z: Z0 }),
      nearestFreeTile({ x: X0, z: Z1 }),
      nearestFreeTile({ x: X1, z: Z1 }),
      ...Object.values(VILLAGE_PLACES).map((p) => p.approach[0])
    ];
    const hidden: string[] = [];
    for (const screen of SCREENS) {
      for (const [name, width] of viewWidths()) {
        for (const follow of follows) {
          const s = camera(pose(follow, width, screen), screen).project({ x: follow.x, y: 0, z: follow.z });
          if (!(s.depth > 0 && Math.abs(s.x) <= 1 && Math.abs(s.y) <= 1)) {
            hidden.push(`${screen.join("x")} ${name}(${width.toFixed(2)}) 라룹이(${follow.x},${follow.z}) → 화면(${s.x.toFixed(2)},${s.y.toFixed(2)})`);
          }
        }
      }
    }
    expect(hidden).toEqual([]);
  });

  it("C4: 마을 왼쪽·오른쪽 끝 근처에서는 카메라가 멈춰 더 따라가지 않는다", () => {
    let left: [FloorPoint, FloorPoint] | null = null;
    let right: [FloorPoint, FloorPoint] | null = null;
    // 115: 걸어갈 수 있는 나란한 두 칸 가운데 가장 왼쪽(오른쪽)인 곳(같으면 뒤쪽, 곧 z가 작은 줄이 먼저)
    for (let z = Z0 + 2.5; z < Z1 - 2; z += 1) {
      for (let x = X0 + 1.5; x + 1 < X1; x += 1) {
        if (!(isFree(x, z) && isFree(x + 1, z))) continue;
        if (!left || x < left[1].x) left = [{ x: x + 1, z }, { x, z }];
        if (!right || x > right[0].x) right = [{ x, z }, { x: x + 1, z }];
      }
    }
    expect(left).not.toBeNull();
    expect(right).not.toBeNull();
    for (const [near, further] of [left!, right!]) {
      const a = pose(near, VIEW_WIDTH_DEFAULT, PHONE);
      const b = pose(further, VIEW_WIDTH_DEFAULT, PHONE);
      expect(Math.abs(a.lookAt.x - b.lookAt.x)).toBeLessThanOrEqual(EPS);
    }
  });

  it("C6: 기본 거리에서 라룹이 집 문 앞에 서면 분수와 라룹이 집 문이 한 화면에 들어온다", () => {
    const home = VILLAGE_PLACES.home;
    for (const screen of SCREENS) {
      const cam = camera(pose(home.approach[0], VIEW_WIDTH_DEFAULT, screen), screen);
      for (const [name, q] of [
        ["분수", { x: LAYOUT.fountain.x, y: 0, z: LAYOUT.fountain.z }],
        ["라룹이 집 문", { x: home.faceTo.x, y: 0, z: home.faceTo.z }]
      ] as [string, Vec3][]) {
        const s = cam.project(q);
        const inside = s.depth > 0 && Math.abs(s.x) <= 1 && Math.abs(s.y) <= 1;
        expect({ screen: screen.join("x"), name, inside }).toEqual({ screen: screen.join("x"), name, inside: true });
      }
    }
  });
});
