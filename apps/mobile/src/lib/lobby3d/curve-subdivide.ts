import * as THREE from "three";

// 둥근 지평선(world-curve)은 꼭짓점마다 높이를 내리므로, 가로(x·z)로 긴 삼각형은 가운데가 굽은 땅보다 아래로 처진다
// (곡률 k에서 길이 L인 변의 가운데는 k·L²/8만큼 처진다). 땅에 붙은 판(길·광장)이 풀밭 밑으로 가라앉지 않게
// 가로로 maxEdge보다 긴 변을 반으로 나눠 꼭짓점을 더한다. 세로(y)로만 긴 변(벽 모서리)은 곡률이 같아 나누지 않는다.

/** 삼각형 세 꼭짓점의 가로 변 길이 가운데 maxEdge보다 긴 것이 있는지. */
function longestEdge(px: Float64Array, pz: Float64Array, a: number, b: number, c: number): { edge: 0 | 1 | 2; length: number } {
  const ab = Math.hypot(px[a] - px[b], pz[a] - pz[b]);
  const bc = Math.hypot(px[b] - px[c], pz[b] - pz[c]);
  const ca = Math.hypot(px[c] - px[a], pz[c] - pz[a]);
  if (ab >= bc && ab >= ca) return { edge: 0, length: ab };
  if (bc >= ca) return { edge: 1, length: bc };
  return { edge: 2, length: ca };
}

/** 도형에 가로로 maxEdge보다 긴 변이 있는지(나눌 필요가 있는지). */
export function needsCurveSubdivision(geometry: THREE.BufferGeometry, maxEdge: number): boolean {
  const pos = geometry.getAttribute("position");
  if (!pos) return false;
  const index = geometry.getIndex();
  const count = index ? index.count : pos.count;
  const at = (i: number) => (index ? index.getX(i) : i);
  for (let i = 0; i + 2 < count; i += 3) {
    const a = at(i);
    const b = at(i + 1);
    const c = at(i + 2);
    for (const [p, q] of [
      [a, b],
      [b, c],
      [c, a]
    ]) {
      if (Math.hypot(pos.getX(p) - pos.getX(q), pos.getZ(p) - pos.getZ(q)) > maxEdge) return true;
    }
  }
  return false;
}

/**
 * 가로로 maxEdge보다 긴 변을 가운데에서 나눈 새 도형을 돌려준다(나눌 것이 없으면 원래 도형 그대로).
 * 모든 속성(자리·법선·uv·색 등)은 두 꼭짓점의 가운데 값으로 더한다. 재질 묶음(groups)은 그대로 이어 간다.
 * 모양 변형(morph) 속성이 있는 도형은 나누지 않는다. 좌표는 도형 안쪽 좌표로 잰다(세계 배율이 1에 가까운 물체에 쓴다).
 */
export function subdivideForCurve(geometry: THREE.BufferGeometry, maxEdge: number): THREE.BufferGeometry {
  if (!(maxEdge > 0)) return geometry;
  if (geometry.morphAttributes && Object.values(geometry.morphAttributes).some((list) => (list?.length ?? 0) > 0)) return geometry;
  if (!needsCurveSubdivision(geometry, maxEdge)) return geometry;
  const names = Object.keys(geometry.attributes);
  const sources = names.map((n) => geometry.getAttribute(n));
  const sizes = sources.map((a) => a.itemSize);
  const pos = geometry.getAttribute("position");
  const base = pos.count;
  // 꼭짓점 값(속성마다 늘어나는 배열)
  const values: number[][] = sources.map((a, k) => {
    const out: number[] = new Array(base * sizes[k]);
    for (let i = 0; i < base; i += 1) for (let j = 0; j < sizes[k]; j += 1) out[i * sizes[k] + j] = a.getComponent(i, j);
    return out;
  });
  const pk = names.indexOf("position");
  let px = new Float64Array(base * 2);
  let pz = new Float64Array(base * 2);
  for (let i = 0; i < base; i += 1) {
    px[i] = pos.getX(i);
    pz[i] = pos.getZ(i);
  }
  let vertexCount = base;
  const midpoints = new Map<number, number>();
  const midpoint = (a: number, b: number): number => {
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const key = lo * 4294967296 + hi;
    const known = midpoints.get(key);
    if (known !== undefined) return known;
    const m = vertexCount;
    vertexCount += 1;
    for (let k = 0; k < values.length; k += 1) {
      const s = sizes[k];
      const v = values[k];
      for (let j = 0; j < s; j += 1) v[m * s + j] = (v[a * s + j] + v[b * s + j]) / 2;
    }
    if (m >= px.length) {
      const grow = (old: Float64Array) => {
        const next = new Float64Array(old.length * 2);
        next.set(old);
        return next;
      };
      px = grow(px);
      pz = grow(pz);
    }
    px[m] = values[pk][m * 3];
    pz[m] = values[pk][m * 3 + 2];
    midpoints.set(key, m);
    return m;
  };
  const index = geometry.getIndex();
  const total = index ? index.count : base;
  const at = (i: number) => (index ? index.getX(i) : i);
  const groups = geometry.groups.length > 0 ? geometry.groups : [{ start: 0, count: total, materialIndex: 0 }];
  const out: number[] = [];
  const outGroups: { start: number; count: number; materialIndex?: number }[] = [];
  const stack: number[] = [];
  for (const g of groups) {
    const start = out.length;
    const end = Math.min(total, g.start + g.count);
    for (let i = g.start; i + 2 < end; i += 3) {
      stack.push(at(i), at(i + 1), at(i + 2));
      while (stack.length > 0) {
        const c = stack.pop()!;
        const b = stack.pop()!;
        const a = stack.pop()!;
        const longest = longestEdge(px, pz, a, b, c);
        if (longest.length <= maxEdge) {
          out.push(a, b, c);
          continue;
        }
        // 가장 긴 변이 (p, q)가 되게 돌린 뒤 (p, m, r)·(m, q, r)로 나눈다(감기는 방향 그대로)
        const [p, q, r] = longest.edge === 0 ? [a, b, c] : longest.edge === 1 ? [b, c, a] : [c, a, b];
        const m = midpoint(p, q);
        stack.push(m, q, r, p, m, r);
      }
    }
    outGroups.push({ start, count: out.length - start, materialIndex: g.materialIndex });
  }
  const result = new THREE.BufferGeometry();
  names.forEach((name, k) => {
    const s = sizes[k];
    result.setAttribute(name, new THREE.Float32BufferAttribute(values[k].slice(0, vertexCount * s), s));
  });
  result.setIndex(vertexCount > 65535 ? new THREE.Uint32BufferAttribute(out, 1) : new THREE.Uint16BufferAttribute(out, 1));
  if (geometry.groups.length > 0) for (const g of outGroups) result.addGroup(g.start, g.count, g.materialIndex);
  result.name = geometry.name;
  result.userData = { ...geometry.userData };
  result.computeBoundingSphere();
  result.computeBoundingBox();
  return result;
}
