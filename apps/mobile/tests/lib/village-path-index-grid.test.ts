/**
 * @jest-environment node
 */
// 길 색인(villagePathIndex)을 문자열 열쇠 대신 정수 격자로 바꾼 뒤에도 결과(길 안인지, 경계까지 거리)가 옛 방식(칸 문자열 Set·Map)과 같은지 본다.
// 옛 방식은 이 파일 안에 그대로 옮겨 두었다. 마을 밖 둘레(땅 무늬 지도가 덮는 곳)와 아주 먼 점, NaN도 견준다.
import { DEFAULT_VILLAGE_DATA } from "@/lib/lobby3d/village";
import { villagePathIndex } from "@/lib/lobby3d/village-decor";
import { pathCells, pointInLoop, roundedPathShapes, type PathPoint } from "@/lib/lobby3d/village-paths";
import { villageGroundPlaceMap } from "@/lib/lobby3d/village-ground-splat";

const SEG_REACH = 3;

/** 옛 방식(문자열 열쇠)의 길 색인. */
function legacyIndex() {
  const shapes = roundedPathShapes(DEFAULT_VILLAGE_DATA.layout.paths);
  const loops = shapes.map((s) => ({
    outer: s.outer.map((p) => [p.x, p.z] as const),
    holes: s.holes.map((h) => h.map((p) => [p.x, p.z] as const))
  }));
  const segs = new Map<string, [number, number, number, number][]>();
  const addSeg = (a: PathPoint, b: PathPoint) => {
    const c0 = Math.floor(Math.min(a[0], b[0])) - SEG_REACH;
    const c1 = Math.floor(Math.max(a[0], b[0])) + SEG_REACH;
    const r0 = Math.floor(Math.min(a[1], b[1])) - SEG_REACH;
    const r1 = Math.floor(Math.max(a[1], b[1])) + SEG_REACH;
    for (let c = c0; c <= c1; c += 1) {
      for (let r = r0; r <= r1; r += 1) {
        const k = `${c},${r}`;
        const list = segs.get(k) ?? [];
        list.push([a[0], a[1], b[0], b[1]]);
        segs.set(k, list);
      }
    }
  };
  for (const l of loops) for (const loop of [l.outer, ...l.holes]) loop.forEach((p, i) => addSeg(p, loop[(i + 1) % loop.length]));
  const near = pathCells(DEFAULT_VILLAGE_DATA.layout.paths);
  return {
    inside(x: number, z: number) {
      let close = false;
      for (let c = Math.floor(x) - 2; c <= Math.floor(x) + 2 && !close; c += 1) for (let r = Math.floor(z) - 2; r <= Math.floor(z) + 2; r += 1) if (near.has(`${c},${r}`)) close = true;
      if (!close) return false;
      return loops.some((l) => pointInLoop([x, z], l.outer) && !l.holes.some((h) => pointInLoop([x, z], h)));
    },
    distance(x: number, z: number) {
      const list = segs.get(`${Math.floor(x)},${Math.floor(z)}`);
      if (!list) return Infinity;
      let best = Infinity;
      for (const [ax, az, bx, bz] of list) {
        const dx = bx - ax;
        const dz = bz - az;
        const len2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2));
        best = Math.min(best, Math.hypot(x - (ax + dx * t), z - (az + dz * t)));
      }
      return best;
    }
  };
}

describe("길 색인 정수 격자", () => {
  it("마을과 그 둘레(-30~90칸)에서 길 안 여부와 경계 거리가 옛 방식과 같다", () => {
    const now = villagePathIndex(DEFAULT_VILLAGE_DATA);
    const old = legacyIndex();
    let insideCount = 0;
    let finiteCount = 0;
    for (let x = -30; x <= 90; x += 0.37) {
      for (let z = -30; z <= 90; z += 0.37) {
        const wantInside = old.inside(x, z);
        if (wantInside) insideCount += 1;
        expect(now.inside(x, z)).toBe(wantInside);
        const wantDistance = old.distance(x, z);
        if (Number.isFinite(wantDistance)) finiteCount += 1;
        expect(now.distance(x, z)).toBe(wantDistance);
      }
    }
    expect(insideCount).toBeGreaterThan(100);
    expect(finiteCount).toBeGreaterThan(100);
  });

  it("아주 먼 점·NaN은 길 밖이고 거리는 무한대다(옛 방식과 같다)", () => {
    const now = villagePathIndex(DEFAULT_VILLAGE_DATA);
    for (const [x, z] of [[1e6, 1e6], [-1e6, 5], [Number.NaN, 3], [4, Number.NaN], [Infinity, 0]] as const) {
      expect(now.inside(x, z)).toBe(false);
      expect(now.distance(x, z)).toBe(Infinity);
    }
  });

  it("땅 무늬 지도(맨땅·이끼): 길 안 픽셀의 맨땅 몫은 길 경계 값(0.6) 이상이다", () => {
    const map = villageGroundPlaceMap(DEFAULT_VILLAGE_DATA);
    const now = villagePathIndex(DEFAULT_VILLAGE_DATA);
    let checked = 0;
    // 픽셀 가운데 점에서 잰다(지도를 만들 때와 같은 점). 간격을 띄워 훑는다(2026-12-05: 광장이 흙길에서 돌 포장으로 바뀌어 길이 짧아져 두 픽셀마다 본다)
    for (let j = 0; j < map.height; j += 2) {
      for (let i = 0; i < map.width; i += 2) {
        const x = map.x0 + (i + 0.5) * (map.x1 - map.x0) / map.width;
        const z = map.z0 + (j + 0.5) * (map.z1 - map.z0) / map.height;
        if (!now.inside(x, z)) continue;
        expect(map.data[(j * map.width + i) * 4]).toBeGreaterThanOrEqual(Math.round(0.6 * 255));
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(100);
  });
});
