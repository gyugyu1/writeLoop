// 둥근 지평선의 그리기 쪽: three 셰이더 조각 고치기(world-curve-shader), 땅 판 나누기(curve-subdivide),
// 이름표 투영·누르기 판정·시야 판정의 곡률 보정, 마을 하늘 판.
import * as THREE from "three";
import { subdivideForCurve, needsCurveSubdivision } from "@/lib/lobby3d/curve-subdivide";
import { WORLD_CURVE, curvedPoint, setWorldCurve, worldCurveDrop, worldCurveValue, sceneCurve, type WorldCurveValue } from "@/lib/lobby3d/world-curve";
import { WORLD_CURVE_COMMON_GLSL, curvedModelViewGlsl, excludeFromWorldCurve, installWorldCurve, worldCurveInstalled, worldCurveUniform } from "@/lib/lobby3d/world-curve-shader";
import { projectToScreen } from "@/components/lobby3d/lobby3d-overlay-projection";
import { intersectCurved } from "@/components/lobby3d/canvas/picking";
import { WorldCurveCulling, curvedSphere } from "@/components/lobby3d/world-curve-culling";
import { InstanceCulling } from "@/components/lobby3d/instance-culling";
import { skyCloudDensity, skyCloudScale } from "@/lib/lobby3d/sky-dome";
import { FOG_OFF, createVillageWeather, horizonHazeRange, mergeFogRange, skyBackdropRows, villageFogRange } from "@/components/lobby3d/lobby3d-weather";

// 다른 날씨 테스트와 같이 three를 node 모듈(cjs)로 불러오고, react-three-fiber는 쓰지 않는다
jest.mock("three", () => {
  const modules = process.getBuiltinModule("module") as typeof import("module");
  const file = require.resolve("three");
  return modules.createRequire(file)(file);
});
jest.mock("three/examples/jsm/utils/BufferGeometryUtils.js", () => {
  const nodeModule = process.getBuiltinModule("module") as typeof import("module");
  const nodePath = process.getBuiltinModule("path") as typeof import("path");
  const file = nodePath.join(nodePath.dirname(require.resolve("three")), "..", "examples", "jsm", "utils", "BufferGeometryUtils.js");
  return nodeModule.createRequire(file)(file);
});
jest.mock("@react-three/fiber/native", () => ({ useFrame: () => {}, useThree: () => ({}) }));

type WithSphere = THREE.Object3D & { boundingSphere?: THREE.Sphere };

const ON = (x: number, z: number): WorldCurveValue => ({ x: WORLD_CURVE.depth, y: WORLD_CURVE.side, z: x, w: z });

/** 마을 야외 카메라 비슷한 자리(보는 점 (0, 0, 0), 뒤 28.1칸·높이 9.1칸, 시야각 38도: 기본 거리·폰 세로 화면의 VILLAGE_VIEW). */
function villageCamera(): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(38, 390 / 844, 1, 200);
  camera.position.set(0, 9.1, 28.1);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  return camera;
}

afterEach(() => {
  setWorldCurve(false, 0, 0);
});

describe("셰이더 조각", () => {
  it("한 번만 설치되고, 곡률이 켜졌을 때만 세계 좌표에서 높이를 내린 뒤 카메라로 옮긴다(꺼지면 원래 modelViewMatrix 식)", () => {
    installWorldCurve();
    installWorldCurve();
    expect(worldCurveInstalled()).toBe(true);
    const chunks = THREE.ShaderChunk as unknown as Record<string, string>;
    expect(chunks.common.split("writeloop-world-curve").length).toBe(2);
    expect(chunks.common).toContain(WORLD_CURVE_COMMON_GLSL.trim());
    expect(chunks.project_vertex).toContain(curvedModelViewGlsl("mvPosition", "mvPosition"));
    expect(chunks.project_vertex).toContain("mvPosition = modelViewMatrix * mvPosition;");
    expect(chunks.worldpos_vertex).toContain("worldPosition.y -= WORLD_CURVE_DROP( worldPosition );");
    // 곡률을 빼는 재질(WORLD_CURVE_OFF)은 유니폼을 선언하지 않고 내리는 높이가 0이다
    expect(WORLD_CURVE_COMMON_GLSL).toMatch(/#ifndef WORLD_CURVE_OFF\s+uniform vec4 worldCurve;[\s\S]*#else[\s\S]*#define WORLD_CURVE_DROP\( p \) 0\.0/);
    // 셰이더 문자열은 ASCII만 쓴다(기기 GL 드라이버가 ASCII 밖 문자에서 실패할 수 있다)
    for (const text of [chunks.common, chunks.project_vertex, chunks.worldpos_vertex]) expect(/^[\x00-\x7f]*$/.test(text)).toBe(true);
  });

  it("곡률 조각을 쓰는 모든 기본 꼭짓점 셰이더는 그보다 앞에 common(유니폼·매크로 선언)을 넣는다", () => {
    const wrong: string[] = [];
    for (const [name, shader] of Object.entries(THREE.ShaderLib)) {
      const v = shader.vertexShader;
      const common = v.indexOf("#include <common>");
      for (const chunk of ["#include <project_vertex>", "#include <worldpos_vertex>"]) {
        const at = v.indexOf(chunk);
        if (at >= 0 && !(common >= 0 && common < at)) wrong.push(`${name} ${chunk}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it("모든 기본 재질 유니폼은 같은 곡률 값 객체를 가리키고, three가 재질마다 유니폼을 복제해도(UniformsUtils.clone) 그 객체를 함께 쓴다", () => {
    for (const shader of Object.values(THREE.ShaderLib)) expect(shader.uniforms.worldCurve.value).toBe(worldCurveValue);
    const cloned = THREE.UniformsUtils.clone(THREE.ShaderLib.lambert.uniforms);
    expect(cloned.worldCurve.value).toBe(worldCurveValue);
    expect(worldCurveUniform().value).toBe(worldCurveValue);
    // 값만 바뀌고 같은 객체라 셰이더를 다시 짓지 않는다
    setWorldCurve(true, 1, 2, worldCurveValue);
    expect(cloned.worldCurve.value).toEqual(ON(1, 2));
    setWorldCurve(false, 0, 0, worldCurveValue);
  });

  it("곡률에서 빼는 재질은 WORLD_CURVE_OFF를 두고 원래 defines를 지킨다", () => {
    const m = new THREE.MeshBasicMaterial();
    m.defines = { KEEP: "1" };
    excludeFromWorldCurve(m);
    expect(m.defines).toEqual({ KEEP: "1", WORLD_CURVE_OFF: "" });
  });
});

describe("땅 판 나누기", () => {
  const area = (g: THREE.BufferGeometry) => {
    const pos = g.getAttribute("position");
    const index = g.getIndex()!;
    let sum = 0;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(pos, index.getX(i));
      b.fromBufferAttribute(pos, index.getX(i + 1));
      c.fromBufferAttribute(pos, index.getX(i + 2));
      sum += new THREE.Triangle(a, b, c).getArea();
    }
    return sum;
  };

  it("가로로 긴 변을 나눠 모든 변이 최대 길이 이하가 되고, 넓이·법선·위를 보는 면 방향·속성 가운데 값이 그대로다", () => {
    const plane = new THREE.PlaneGeometry(20, 6).rotateX(-Math.PI / 2);
    plane.setAttribute("color", new THREE.Float32BufferAttribute([1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 1, 1, 1, 1, 0], 4));
    expect(needsCurveSubdivision(plane, 1.5)).toBe(true);
    const out = subdivideForCurve(plane, 1.5);
    expect(out).not.toBe(plane);
    expect(needsCurveSubdivision(out, 1.5)).toBe(false);
    expect(area(out)).toBeCloseTo(area(plane), 6);
    const pos = out.getAttribute("position");
    for (let i = 0; i < pos.count; i += 1) expect(Math.abs(pos.getY(i))).toBeLessThan(1e-9);
    out.computeVertexNormals();
    const normals = out.getAttribute("normal");
    for (let i = 0; i < normals.count; i += 1) expect(normals.getY(i)).toBeCloseTo(1, 6);
    expect(out.getAttribute("color").itemSize).toBe(4);
    expect(out.getAttribute("uv").count).toBe(pos.count);
  });

  it("나눌 것이 없으면 같은 도형을 돌려주고, 재질 묶음(groups)은 이어 간다", () => {
    const small = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    expect(subdivideForCurve(small, 1.5)).toBe(small);
    const box = new THREE.BoxGeometry(8, 1, 1);
    const out = subdivideForCurve(box, 2);
    expect(out.groups.map((g) => g.materialIndex)).toEqual(box.groups.map((g) => g.materialIndex));
    expect(out.groups.reduce((n, g) => n + g.count, 0)).toBe(out.getIndex()!.count);
  });
});

describe("이름표 투영·누르기·시야 판정 보정", () => {
  it("이름표 투영은 곡률이 켜지면 그려지는 자리(곡률만큼 내린 점)로, 꺼지면 원래 자리로 한다", () => {
    const camera = villageCamera();
    const point = new THREE.Vector3(3, 2, -20);
    const out = { x: 0, y: 0 };
    projectToScreen(point, camera, 390, 844, out);
    const flat = point.clone().project(camera);
    expect(out.y).toBeCloseTo(((1 - flat.y) / 2) * 844, 6);
    setWorldCurve(true, 0, 0);
    projectToScreen(point, camera, 390, 844, out);
    const drawn = curvedPoint(point, new THREE.Vector3(), ON(0, 0)).project(camera);
    expect(out.x).toBeCloseTo(((drawn.x + 1) / 2) * 390, 6);
    expect(out.y).toBeCloseTo(((1 - drawn.y) / 2) * 844, 6);
    expect(out.y).toBeGreaterThan(((1 - flat.y) / 2) * 844 + 1);
  });

  it("먼 건물을 그려진 자리(곡률로 내려간 자리)에서 누르면 그 건물에 맞고 맞은 자리는 평평한 세계 좌표다. 곡률이 꺼지면 원래대로 쏜다", () => {
    const camera = villageCamera();
    const house = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 4));
    // 곡률이 옅어 지평선 가까이(보는 점에서 90칸 뒤)의 건물로 본다. 그 자리는 건물 높이보다 더 내려간다
    house.position.set(0, 2, -90);
    house.updateMatrixWorld();
    setWorldCurve(true, 0, 0);
    expect(worldCurveDrop(0, -88)).toBeGreaterThan(4);
    const drawn = curvedPoint(new THREE.Vector3(0, 2, -88), new THREE.Vector3(), ON(0, 0)).project(camera);
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(drawn.x, drawn.y), camera);
    const origin = raycaster.ray.origin.clone();
    // 평평하게 쏘면 건물 아래(앞 땅)로 지나간다
    expect(raycaster.intersectObjects([house], true)).toHaveLength(0);
    const hits = intersectCurved(raycaster, [house]);
    expect(hits.length).toBeGreaterThan(0);
    expect(Math.abs(hits[0].point.x)).toBeLessThanOrEqual(2 + 1e-6);
    expect(hits[0].point.z).toBeGreaterThanOrEqual(-92 - 1e-6);
    expect(hits[0].point.z).toBeLessThanOrEqual(-88 + 1e-6);
    expect(raycaster.ray.origin.equals(origin)).toBe(true);
    setWorldCurve(false, 0, 0);
    expect(intersectCurved(raycaster, [house])).toHaveLength(0);
  });

  it("평평한 자리로는 화면 위로 벗어난 먼 물체도 곡률로 내려와 보이면 그린다(메시 공·인스턴스 모두). 곡률이 꺼지면 둔 공을 떼어 도형의 공으로 되돌린다", () => {
    const camera = villageCamera();
    const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    // 평평한 땅으로는 화면 위 끝 너머(지평선 가까이 먼 곳)의 높은 나무. 곡률(가운데 = 보는 점)로 내려오면 화면 안으로 들어온다
    const far = { x: 0, y: 14, z: -100 };
    const sphere = new THREE.Sphere(new THREE.Vector3(far.x, far.y, far.z), 1.5);
    expect(frustum.intersectsSphere(sphere)).toBe(false);
    const c = ON(0, 0);
    expect(frustum.intersectsSphere(curvedSphere(sphere, new THREE.Sphere(), c))).toBe(true);

    const tree = new THREE.Mesh(new THREE.SphereGeometry(1.5, 8, 6));
    tree.position.set(far.x, far.y, far.z);
    tree.updateMatrixWorld();
    const scene = new THREE.Scene();
    scene.add(tree);
    scene.updateMatrixWorld(true);
    expect(frustum.intersectsObject(tree)).toBe(false);
    setWorldCurve(true, 0, 0);
    const culling = new WorldCurveCulling();
    culling.update(scene, true);
    expect(frustum.intersectsObject(tree)).toBe(true);
    // 곡률은 높이만 내리므로 가운데 x·z는 그대로, 반지름은 같거나 크다
    const own = (tree as THREE.Object3D as WithSphere).boundingSphere!;
    expect(own.radius).toBeGreaterThanOrEqual(1.5);
    setWorldCurve(false, 0, 0);
    culling.update(scene, true);
    expect((tree as THREE.Object3D as WithSphere).boundingSphere).toBeUndefined();
    expect(frustum.intersectsObject(tree)).toBe(false);
    // 직접 공을 둔 물체(뼈대 메시 등)와 인스턴스 메시는 건드리지 않는다
    const own2 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
    const fixed = new THREE.Sphere(new THREE.Vector3(1, 2, 3), 4);
    (own2 as THREE.Object3D as WithSphere).boundingSphere = fixed;
    scene.add(own2);
    setWorldCurve(true, 0, 0);
    culling.update(scene, true);
    expect((own2 as THREE.Object3D as WithSphere).boundingSphere).toBe(fixed);
    expect(fixed.center.toArray()).toEqual([1, 2, 3]);

    // 인스턴스: 같은 먼 나무를 인스턴스로 두면 곡률이 켜진 때만 그린다
    const instanced = new THREE.InstancedMesh(new THREE.SphereGeometry(1.5, 8, 6), new THREE.MeshBasicMaterial(), 1);
    instanced.setMatrixAt(0, new THREE.Matrix4().makeTranslation(far.x, far.y, far.z));
    const cullingI = new InstanceCulling([instanced]);
    setWorldCurve(false, 0, 0);
    cullingI.update(camera);
    expect(instanced.count).toBe(0);
    setWorldCurve(true, 0, 0);
    cullingI.update(camera);
    expect(instanced.count).toBe(1);
    expect(sceneCurve.x).toBe(WORLD_CURVE.depth);
    expect(worldCurveDrop(far.x, far.z)).toBeGreaterThan(5);
  });
});

describe("마을 하늘 판", () => {
  it("하늘 바탕 줄은 아래 끝 → 지평선 → 하늘 가운데 → 위 끝 차례이고, 지평선이 화면 밖이어도 차례가 뒤집히지 않는다", () => {
    for (const h of [-2, -0.5, 0, 0.55, 0.99, 3]) {
      const rows = skyBackdropRows(h);
      for (let i = 1; i < rows.length; i += 1) expect(rows[i]).toBeGreaterThanOrEqual(rows[i - 1]);
    }
    expect(skyBackdropRows(0.55)[1]).toBe(0.55);
  });

  it("지평선 대기: 먼 땅은 지평선 깊이에서 하늘 지평선 색(안개 색)이 되고, 마을 안(보는 땅 둘레)은 맑다. 곡률이 꺼지면 없다", () => {
    expect(horizonHazeRange(30, Infinity)).toEqual({ near: FOG_OFF, far: FOG_OFF + 1 });
    const haze = horizonHazeRange(30, 125);
    expect(haze.far).toBe(125);
    expect(haze.near).toBeGreaterThanOrEqual(30 * 2);
    expect(haze.near).toBeLessThan(haze.far);
    // 가까이 보면 지평선 깊이의 절반 넘게까지 맑고, 멀리 보아도 지평선 앞에서 옅어지기 시작한다
    expect(horizonHazeRange(12, 80).near).toBeGreaterThanOrEqual(80 * 0.5);
    expect(horizonHazeRange(60, 125).near).toBeLessThan(125);
    // 날씨 안개와 합치면 더 짙은 쪽(가까운 끝·먼 끝 모두 가까운 값)이고, 맑은 날은 지평선 대기만 남는다
    expect(mergeFogRange(villageFogRange(0, 30), haze)).toEqual(haze);
    const thick = villageFogRange(1, 30);
    const merged = mergeFogRange(thick, haze);
    expect(merged.near).toBe(Math.min(thick.near, haze.near));
    expect(merged.far).toBe(Math.min(thick.far, haze.far));
    expect(mergeFogRange({ near: 50, far: 60 }, { near: 70, far: 40 }).far).toBeGreaterThan(50);
  });

  it("하늘 구름은 맑아도 몇 조각 있고, 구름이 많을수록·비·눈이 오면 뿌옇게 옅어지지 않고 구름 수·크기가 는다", () => {
    expect(skyCloudDensity(0, 0)).toBeGreaterThanOrEqual(0.1);
    expect(skyCloudDensity(1, 0)).toBeGreaterThan(skyCloudDensity(0.2, 0));
    expect(skyCloudDensity(1, 1)).toBeGreaterThanOrEqual(skyCloudDensity(1, 0));
    expect(skyCloudDensity(5, 5)).toBeLessThanOrEqual(1);
    expect(skyCloudScale(1)).toBeGreaterThan(skyCloudScale(0));
  });

  it("하늘 판(바탕·구름·밤하늘 띠·무지개·별·별똥별·해·달)은 곡률에서 빠지고, 깊이를 쓰지 않으며 땅·건물이 깊이 검사로 지평선 아래를 덮는다", () => {
    const fx = createVillageWeather();
    const names = ["weather-sky-backdrop", "weather-sky-clouds", "weather-night-band", "weather-rainbow", "weather-night-stars", "weather-meteor-0", "weather-sun", "weather-moon"];
    const camera = villageCamera();
    for (const name of names) {
      const mesh = fx.group.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
      expect({ name, off: "WORLD_CURVE_OFF" in ((mesh.material as THREE.Material & { defines?: object }).defines ?? {}), depthTest: mesh.material.depthTest, depthWrite: mesh.material.depthWrite }).toEqual({
        name,
        off: true,
        depthTest: true,
        depthWrite: false
      });
    }
    const backdrop = fx.group.getObjectByName("weather-sky-backdrop") as THREE.Mesh;
    expect(backdrop.renderOrder).toBeLessThan((fx.group.getObjectByName("weather-sky-clouds") as THREE.Mesh).renderOrder);
    backdrop.onBeforeRender({} as THREE.WebGLRenderer, new THREE.Scene(), camera, backdrop.geometry, backdrop.material as THREE.Material, null as unknown as THREE.Group);
    const at = new THREE.Vector3().setFromMatrixPosition(backdrop.matrixWorld);
    expect(at.distanceTo(camera.position)).toBeCloseTo(camera.far * 0.9, 3);
    // 처음 지은 때와 reset 뒤에는 보이지 않고, 움직이면(update) 지평선 높이로 칠하고 보인다
    expect(backdrop.visible).toBe(false);
    fx.dispose();
  });
});
