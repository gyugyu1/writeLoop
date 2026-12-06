// 해안 근접도(마을 파도소리 세기)의 순수 계산: 내륙 0, 해안선·바다 1, 그 사이는 smoothstep으로 단조 증가.
import {
  COAST_FAR_DISTANCE,
  COAST_NEAR_DISTANCE,
  coastDistanceAt,
  coastProximityAt,
  coastProximityFromDistance
} from "@/lib/lobby3d/coast-proximity";
import { DEFAULT_VILLAGE_DATA } from "@/lib/lobby3d/village";
import { ISLAND_GRASS_RADIUS, ISLAND_MIN_SHORE, shoreRadiusAt } from "@/lib/lobby3d/village-island";

const center = { x: 12, z: -7 };
const pointAt = (angle: number, radius: number) => ({ x: center.x + Math.cos(angle) * radius, z: center.z + Math.sin(angle) * radius });

describe("해안 근접도: 거리 → 0..1", () => {
  it("가까운 거리(NEAR 이하, 바다 위 0 포함)는 1, 먼 거리(FAR 이상)는 0이다", () => {
    expect(coastProximityFromDistance(0)).toBe(1);
    expect(coastProximityFromDistance(COAST_NEAR_DISTANCE)).toBe(1);
    expect(coastProximityFromDistance(COAST_FAR_DISTANCE)).toBe(0);
    expect(coastProximityFromDistance(COAST_FAR_DISTANCE + 50)).toBe(0);
  });
  it("NEAR와 FAR 사이는 smoothstep으로 줄어든다: 가운데에서 0.5, 양 끝에서 완만하다", () => {
    const mid = (COAST_NEAR_DISTANCE + COAST_FAR_DISTANCE) / 2;
    expect(coastProximityFromDistance(mid)).toBeCloseTo(0.5, 6);
    const t = (d: number) => (d - COAST_NEAR_DISTANCE) / (COAST_FAR_DISTANCE - COAST_NEAR_DISTANCE);
    for (const d of [5, 8, 12, 16, 17.5]) {
      const s = t(d);
      expect(coastProximityFromDistance(d)).toBeCloseTo(1 - s * s * (3 - 2 * s), 9);
    }
    // 끝에서의 기울기가 0에 가깝다(소리가 갑자기 켜지거나 꺼지지 않는다)
    expect(coastProximityFromDistance(COAST_NEAR_DISTANCE + 0.1)).toBeGreaterThan(0.999);
    expect(coastProximityFromDistance(COAST_FAR_DISTANCE - 0.1)).toBeLessThan(0.001);
  });
  it("거리가 멀어질수록 근접도는 줄기만 한다(단조 감소)", () => {
    let last = Infinity;
    for (let d = 0; d <= COAST_FAR_DISTANCE + 5; d += 0.25) {
      const value = coastProximityFromDistance(d);
      expect(value).toBeLessThanOrEqual(last + 1e-12);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
      last = value;
    }
  });
  it("숫자가 아닌 거리는 0이다", () => {
    expect(coastProximityFromDistance(Number.NaN)).toBe(0);
  });
});

describe("해안 근접도: 섬 위의 자리", () => {
  it("섬 가운데(광장)와 마을 경계 안쪽은 0이다", () => {
    expect(coastProximityAt(center.x, center.z, center)).toBe(0);
    const boundary = DEFAULT_VILLAGE_DATA.layout.boundary;
    expect(coastProximityAt(boundary.x, boundary.z, boundary)).toBe(0);
    // 가운데에서 43칸 안(광장·집·상점이 모인 곳)은 어느 방향에서나 정확히 0이고, 시드 마을 경계 반지름(45)에서도 들리지 않을 만큼 작다(0.4 × 0.04 = 0.016 안팎, 소리 쪽이 0.015 미만을 0으로 본다)
    for (let i = 0; i < 360; i += 5) {
      const inner = pointAt((i / 180) * Math.PI, 43);
      expect(coastProximityAt(inner.x, inner.z, center)).toBe(0);
      const edge = pointAt((i / 180) * Math.PI, 45);
      expect(coastProximityAt(edge.x, edge.z, center)).toBeLessThan(0.04);
    }
  });
  it("해안선 위와 바다는 1이다", () => {
    for (let i = 0; i < 360; i += 10) {
      const angle = (i / 180) * Math.PI;
      const onShore = pointAt(angle, shoreRadiusAt(angle));
      expect(coastDistanceAt(onShore.x, onShore.z, center)).toBeCloseTo(0, 6);
      expect(coastProximityAt(onShore.x, onShore.z, center)).toBe(1);
      const sea = pointAt(angle, shoreRadiusAt(angle) + 10);
      expect(coastDistanceAt(sea.x, sea.z, center)).toBe(0);
      expect(coastProximityAt(sea.x, sea.z, center)).toBe(1);
    }
  });
  it("가운데에서 바깥으로 걸을 때 근접도는 줄지 않고 0에서 1까지 이어진다(어느 방향에서나)", () => {
    for (let i = 0; i < 360; i += 15) {
      const angle = (i / 180) * Math.PI;
      let last = 0;
      for (let r = 0; r <= shoreRadiusAt(angle); r += 0.25) {
        const p = pointAt(angle, r);
        const value = coastProximityAt(p.x, p.z, center);
        expect(value).toBeGreaterThanOrEqual(last - 1e-12);
        last = value;
      }
      expect(last).toBe(1);
    }
  });
  it("풀밭 끝(모래사장 시작)은 들리기 시작하는 정도(절반 이하)이고, 물가 2칸 앞에서는 가득하다", () => {
    for (let i = 0; i < 360; i += 30) {
      const angle = (i / 180) * Math.PI;
      const grassEdge = pointAt(angle, ISLAND_GRASS_RADIUS);
      const atGrassEdge = coastProximityAt(grassEdge.x, grassEdge.z, center);
      expect(atGrassEdge).toBeGreaterThan(0);
      expect(atGrassEdge).toBeLessThan(0.75);
      const wetSand = pointAt(angle, shoreRadiusAt(angle) - 2);
      expect(coastProximityAt(wetSand.x, wetSand.z, center)).toBe(1);
    }
  });
  it("가장 안쪽 해안선(ISLAND_MIN_SHORE)도 마을 경계 반지름 45보다 바깥이라 마을 안은 늘 조용하다", () => {
    expect(ISLAND_MIN_SHORE - COAST_FAR_DISTANCE).toBeGreaterThanOrEqual(43);
  });
});
