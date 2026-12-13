import { useFrame, useLoader, useThree } from "@react-three/fiber/native";
import { Component, Suspense, useEffect, useMemo, useRef, type MutableRefObject, type ReactNode } from "react";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { LobbySim } from "@/lib/lobby3d/engine";
import type { Season } from "@/lib/lobby3d/daylight";
import { DEFAULT_VILLAGE_DATA, VILLAGE_GROUND_MARGIN, VILLAGE_GROUND_Y, VILLAGE_PATH_Y, villageSceneOf, villageSeedGrid, type VillageData, type VillageBuildingId } from "@/lib/lobby3d/village";
import { villageWindowGlow } from "@/lib/lobby3d/village-roaming-schedule";
import { subdivideForCurve } from "@/lib/lobby3d/curve-subdivide";
import { villageTreeSpots } from "@/lib/lobby3d/village-trees";
import { villageDecorSpots, villageSeasonScatter, villageDecorWork, villageScatterWork, type VillageDecorKind } from "@/lib/lobby3d/village-decor";
import { villageWork } from "@/lib/lobby3d/village-work";
import { villageGroundMapWork, villageGroundPlaceMap } from "@/lib/lobby3d/village-ground-splat";
import { preloadVillageModelParts, retryVillageModelParts, VILLAGE_MODEL_ASSET } from "./village-model-assets";
import { villageFlowersAsset, villageGroundTextureAssets } from "./village-ground-assets";
import { buildPathOutlines, insetLoop, pathCells, type PathPoint } from "@/lib/lobby3d/village-paths";
import type { DaylightState } from "./lobby3d-daylight";
import { surfaceColors } from "./lobby3d-outdoor";
import { daylightSurface, leavesFallen, surfaceKey, wetHex, type VillageSurfaceState } from "@/lib/lobby3d/village-surface";
import { nightPoolLevel } from "@/lib/lobby3d/village-night-light";
import { InstanceCulling } from "./instance-culling";
import { OCCLUSION_DITHER, buildingForegroundGoal, buildingOcclusionGoal, occlusionView, stepOcclusionFade, type BoxLike } from "@/lib/lobby3d/occlusion-dither";
import { enableOcclusionCapsule, enableOcclusionDither, occlusionFadeUniform, type OcclusionFadeUniform } from "@/lib/lobby3d/occlusion-dither-shader";
import { freezeMatrices } from "./static-matrices";
import { closeVillageDoors, collectVillageDoors, measureDoorFrames, poseVillageDoors } from "./village-doors";
import { buildTreeKit, dropsLeavesInWinter, treeModelAssets } from "./tree-models";
import { buildSeparateBuildings, separateModelWork, separateVillageBuildings, useSeparateBuildingGltfs } from "./village-buildings";
import { buildVillageFountain, startFountainFlow, villageFountainAsset } from "./village-fountain";
import { accelerateRaycast, applyBoxRaycast } from "./raycast-acceleration";
import { buildVillageStreetlamps, villageStreetlampAsset } from "./village-streetlamp";
import { buildVillageSignposts } from "./village-signposts";
import { buildVillageNightLights, villageNightLightSpots } from "./village-night-lights";
import { buildVillageSuggestionBoard } from "./village-suggestion-board";
import type { SuggestionBoardCue } from "@/lib/lobby3d/suggestion-board";
import { buildIslandShore, islandGroundGeometry, type IslandShore } from "./village-shore";
import { applyWaterCarve, carveCacheKey, withWaterCarve, type WaterCarve } from "./village-water-carve";
import { TURF_LIP_HOLE_DEPTH, turfLipGeometry } from "./village-water";
import { buildVillagePlaza, type VillagePlazaMesh } from "./village-plaza-mesh";
import { buildVillageTerraces, createTerraceTurf, terrainKitAssets, terrainKitSources } from "./village-terraces-mesh";
import { buildOutdoorPropPreview, buildVillagePropsKit, propsKitSources, villagePropsKitAssets } from "./village-props-kit";
import type { VillageOutdoorPreview } from "./canvas/types";
import { BAKED_VILLAGE_LOTS, relocateBakedBenches } from "./village-baked";
import {
  addHomeSlotMaterial, applyHomeExterior, emptyHomeExteriorTargets, enableBakedHomeRemap, houseSlotOfMaterial, isHouseModelMaterial,
  type HouseExteriorStyles
} from "./village-home-style";

// 바깥 마을 그리기. 풀밭·하늘·길(코드로 짓고 풀밭은 계절·하루의 때를 따른다. 길은 칸 모양의 경계를 둥글게 다듬어 짓는다)과, Kenney 키트로 조립한 마을 모델(lobby-village.glb: 건물·소품·나무 틀)을 그린다.
// 풀밭 바탕은 여러 무늬(짧은 풀·무성한 풀·클로버·이끼·맨땅)를 잡음과 자리 지도로 섞어 그리고(셰이더), 그 위에 계절 흩뿌림(가을 낙엽·봄 꽃잎·여름 잎)을 흩고, 3D 꽃·풀 장식(village-flowers.glb)을 무리 지어 심으며, 길에 흙 무늬를 입힌다(VillageGround. 그림·모델을 못 불러오면 빼고 그린다).
// 나무는 모델의 나무 틀을 마을 나무 자리와 섬 바깥 풀밭에 여러 그루 찍고(인스턴스), 잎을 계절 색으로 칠한다.
// 마을은 섬이다: 풀밭 둘레로 모래사장이 이어지고 그 너머는 바다다(village-shore. 둘레 숲은 없다).
// 모델을 불러오지 못하면 풀밭·길·하늘만 보인다(길은 배치 파일에서 코드로 짓는다. 걸어갈 수 없는 곳은 village.ts 데이터대로 막는다).
// 카메라와 라룹이 사이를 가리거나 렌즈 바로 앞을 덮는 건물·큰 나무는 스크린 도어 디더로 옅게 하고(occlusion-dither), 새벽·어스름·밤에는 창과 가로등에 불을 켠다.


/** 가게 통유리(모델 재질 이름 glass…): 낮 불투명도, 밤 불투명도, 밤 안쪽 불빛 세기(하루의 때 천장 조명을 따른다). */
const GLASS_DAY_OPACITY = 0.3;
const GLASS_NIGHT_OPACITY = 0.8;
const GLASS_NIGHT_GLOW = 0.85;
/**
 * 둥근 지평선(world-curve)에서 땅에 붙은 판(풀밭·길)의 가로 변 최대 길이(칸). 길면 가운데가 굽은 풀밭 밑으로 처진다.
 * 풀밭은 곡률이 옅고(변 5칸에서 가운데가 0.007칸 처진다) 지평선까지 넓게 뻗어 크게 나눈다. 풀밭이 처지면 길보다 더 낮아질 뿐이다.
 */
const GROUND_CURVE_EDGE = 5;
const PATH_CURVE_EDGE = 1.5;
// 마을 모델(건물·소품)은 나누지 않는다: 가로로 3칸 넘는 변은 옷집·가구점·라룹이 집에만 있고(가장 긴 변 8칸),
// 그 가운데가 처지는 깊이(0.09칸 아래)는 건물 바닥·지붕 끝에서 눈에 띄지 않는다.

/** 나눈 도형으로 바꾸고(같으면 그대로) 원래 도형은 버린다. */
function curveReady(geometry: THREE.BufferGeometry, maxEdge: number): THREE.BufferGeometry {
  const out = subdivideForCurve(geometry, maxEdge);
  if (out !== geometry) geometry.dispose();
  return out;
}

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

interface Nature {
  group: THREE.Group;
  paths: Paths;
  /** 중앙 광장 돌 포장. */
  plaza: VillagePlazaMesh;
  /** 모래사장과 바다(섬이 아니면 없다). */
  shore: IslandShore | null;
  /** 풀밭 바탕 재질(땅 무늬 섞기를 더한다). */
  groundMaterial: THREE.MeshLambertMaterial;
  /** 강·연못 땅 구멍(풀밭·길·흩뿌림이 물가 안쪽을 그리지 않아 파인 물길이 보인다). 물이 없으면 null. */
  waterCarve: WaterCarve | null;
  /** 강·연못 둑 윗머리의 잔디 처마 재질(풀밭 판과 같은 색·무늬를 쓴다). 물이 없으면 null. */
  turfMaterial: THREE.MeshLambertMaterial | null;
  /** 3단 지형 잔디 윗면·처마 재질(풀밭 판과 같은 색·무늬)과 절벽 벽 디더 값. 지형이 없으면 null. */
  terraceTurf: ReturnType<typeof createTerraceTurf> | null;
  /** 마을 바닥 상태(설경·초겨울·젖음)의 풀밭 색. */
  setSurface(surface: VillageSurfaceState): void;
  dispose(): void;
}

/** 길 색(흙). 마을 모델의 옛 Kenney 길 조각 윗면 색(#dcbd8e)과 같다. 흙 무늬 그림을 불러오면 그림이 색을 내고 재질 색은 흰색이 된다. */
const PATH_COLOR = 0xdcbd8e;
/** 길 가장자리에서 흙이 풀로 바래는 폭(경계 안팎으로 이만큼씩, 칸). */
const PATH_FADE = 0.45;
/** 흙 무늬 그림 한 장이 덮는 칸 수(가로·세로). */
const DIRT_TILE = 3;

/** 경계 고리들로 땅 위에 눕힌 판 하나를 짓는다(마을 x, z → 판 x, -y. 눕히면 다시 x, z). uv는 판 좌표 그대로(x, -z)다. */
function flatShapeGeometry(outlines: { outer: readonly PathPoint[]; holes: readonly (readonly PathPoint[])[] }[]): THREE.BufferGeometry {
  const shapes = outlines.map((o) => {
    const shape = new THREE.Shape(o.outer.map(([x, z]) => new THREE.Vector2(x, -z)));
    shape.holes = o.holes.map((h) => new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, -z))));
    return shape;
  });
  const geometry = new THREE.ShapeGeometry(shapes);
  geometry.rotateX(-Math.PI / 2);
  return curveReady(geometry, PATH_CURVE_EDGE);
}

/** 두 고리(같은 점 수: 안쪽 선 a는 불투명, 바깥 선 b는 투명) 사이를 잇는 띠. 꼭짓점 알파로 흙이 풀로 바랜다. uv는 판과 같게 (x, -z)다. */
function fadeBandGeometry(loops: [readonly PathPoint[], readonly PathPoint[]][]): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  for (const [a, b] of loops) {
    const base = pos.length / 3;
    const n = a.length;
    for (let i = 0; i < n; i += 1) {
      for (const [p, alpha] of [
        [a[i], 1],
        [b[i], 0]
      ] as const) {
        pos.push(p[0], 0, p[1]);
        uv.push(p[0], -p[1]);
        col.push(1, 1, 1, alpha);
      }
    }
    for (let i = 0; i < n; i += 1) {
      const j = (i + 1) % n;
      const ai = base + i * 2;
      const bi = ai + 1;
      const aj = base + j * 2;
      const bj = aj + 1;
      // 위(+y)를 보는 면: 이 파일의 고리 방향(길이 진행 방향의 오른쪽)에서 안쪽 선 a, 바깥 선 b 순서
      index.push(ai, bi, aj, aj, bi, bj);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return curveReady(geometry, PATH_CURVE_EDGE);
}

interface Paths {
  group: THREE.Group;
  /** 흙 무늬를 입힐 재질(안쪽 흙, 바래는 띠 순서). */
  materials: THREE.MeshLambertMaterial[];
  dispose(): void;
}

/** 둥근 길(안쪽 흙과 풀로 바래는 가장자리 띠). 칸 배치는 village-layout.json의 길 사각형을 따른다. */
function buildPaths(data: VillageData): Paths {
  const group = new THREE.Group();
  // Leave the timber and stone treads visible. Split the outlines at each
  // landing so no dirt triangle spans two different walking heights.
  const inclines = data.terrain?.spec.terraces?.inclines ?? [];
  const levels = new Map<number, (readonly [number, number, number, number])[]>();
  for (const cell of pathCells(data.layout.paths)) {
    const [x, z] = cell.split(",").map(Number);
    if (inclines.some(r => x >= r.x && x < r.x + 4 && z >= r.z && z < r.z + 4)) continue;
    const y = data.terrain?.terraces?.height(x + 0.5, z + 0.5) ?? 0;
    const rects = levels.get(y) ?? [];
    rects.push([x, z, x + 1, z + 1]);
    levels.set(y, rects);
  }
  const fillMat = new THREE.MeshLambertMaterial({ color: PATH_COLOR });
  const fadeMat = new THREE.MeshLambertMaterial({ color: PATH_COLOR, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const geometries: THREE.BufferGeometry[] = [];
  for (const [y, rects] of levels) {
    const outlines = buildPathOutlines(rects);
    const loops = outlines.flatMap(o => [o.outer, ...o.holes]);
    const inner = outlines.map(o => ({ outer: insetLoop(o.outer, PATH_FADE), holes: o.holes.map(h => insetLoop(h, PATH_FADE)) }));
    const fill = new THREE.Mesh(flatShapeGeometry(inner), fillMat);
    const fade = new THREE.Mesh(fadeBandGeometry(loops.map(l => [insetLoop(l, PATH_FADE), insetLoop(l, -PATH_FADE)])), fadeMat);
    fade.position.y = y + 0.004;
    fill.position.y = y + VILLAGE_PATH_Y;
    for (const mesh of [fade, fill]) {
      mesh.raycast = () => {};
      geometries.push(mesh.geometry);
      group.add(mesh);
    }
  }
  group.name = "village-paths";
  return {
    group,
    materials: [fillMat, fadeMat],
    dispose() {
      for (const geometry of geometries) geometry.dispose();
      fillMat.dispose();
      fadeMat.dispose();
    }
  };
}

/** 풀밭(섬 땅)과 둥근 길, 모래사장·바다. 풀밭과 모래는 계절·바닥 상태 색을 따른다. */
function buildNature(data: VillageData): Nature {
  const group = new THREE.Group();
  const groundMat = new THREE.MeshLambertMaterial({ color: 0x8cc76a });
  const { x: cx, z: cz } = data.layout.boundary;
  // 섬이면 풀밭은 섬 가운데의 원판이다(가장자리는 모래가 덮는다. 시드 섬은 둥근 사각형·반도 모양을 따른다). 예전 마을은 마을 칸 밖으로 VILLAGE_GROUND_MARGIN씩 뻗는 판이다.
  // 둥근 지평선 곡률이 꼭짓점마다 들어가도록 잘게 나눈다(원판은 고리 여러 겹, 둘레 160칸 = 가장자리 약 2.6칸 변)
  const seedGrid = villageSeedGrid(data.layout);
  const legacyWidth = seedGrid.width + VILLAGE_GROUND_MARGIN * 2;
  const legacyDepth = seedGrid.depth + VILLAGE_GROUND_MARGIN * 2;
  const groundGeometry = data.island
    ? islandGroundGeometry(data.shape, GROUND_CURVE_EDGE)
    : new THREE.PlaneGeometry(legacyWidth, legacyDepth, Math.ceil(legacyWidth / GROUND_CURVE_EDGE), Math.ceil(legacyDepth / GROUND_CURVE_EDGE));
  const ground = new THREE.Mesh(groundGeometry, groundMat);
  // 모래사장·바다와 시드 지형(강·연못·파인 물길·둑·나무 다리·부두·바위). 땅 구멍은 바닷가가 짓고 풀밭·길도 같은 구멍을 단다
  const shore = data.island ? buildIslandShore(data.shape, data.terrain) : null;
  const waterCarve = shore?.carve ?? null;
  applyWaterCarve(groundMat, waterCarve, "village-ground-plain");
  ground.rotation.x = -Math.PI / 2;
  if (data.island) ground.position.set(cx, VILLAGE_GROUND_Y, cz);
  else ground.position.set(seedGrid.originX + seedGrid.width / 2, VILLAGE_GROUND_Y, seedGrid.originZ + seedGrid.depth / 2);
  ground.raycast = () => {};
  group.add(ground);
  const paths = buildPaths(data);
  paths.materials.forEach((m, i) => applyWaterCarve(m, waterCarve, i === 1 ? "village-path-fade-plain" : "village-path-fill-plain"));
  group.add(paths.group);
  // 강·연못 둑 윗머리의 둥글게 말린 잔디 처마: 풀밭 판과 같은 계절·젖음 색과 무늬(VillageGround가 같이 입힌다), 꼭짓점 색은 처마 밑 그늘
  const turfMat = waterCarve && data.terrain ? new THREE.MeshLambertMaterial({ color: 0x8cc76a, vertexColors: true, side: THREE.DoubleSide }) : null;
  const turf = turfMat && data.terrain ? new THREE.Mesh(turfLipGeometry(data.terrain), turfMat) : null;
  if (turf && turfMat) {
    applyWaterCarve(turfMat, waterCarve, "village-turf-lip-plain", TURF_LIP_HOLE_DEPTH);
    turf.name = "village-turf-lip";
    turf.raycast = () => {};
    group.add(turf);
  }
  const plaza = buildVillagePlaza(data.layout);
  group.add(plaza.mesh);
  if (shore) group.add(shore.group);
  // 3단 지형 잔디(윗면·처마): 풀밭 판과 같은 계절·젖음 색, 무늬는 VillageGround가 입힌다(땅 구멍은 달지 않는다)
  const terraceTurf = shore && data.terrain?.terraces ? createTerraceTurf() : null;
  let shownSurface: string | null = null;
  return {
    group,
    paths,
    plaza,
    shore,
    groundMaterial: groundMat,
    waterCarve,
    turfMaterial: turfMat,
    terraceTurf,
    setSurface(surface) {
      const key = surfaceKey(surface);
      if (key === shownSurface) return;
      shownSurface = key;
      // 색 값(16진)은 화면 색이고, set이 알아서 선형 색으로 바꾼다. 셰이더는 이 색을 계절 색으로 곱하므로 다시 짓지 않는다
      groundMat.color.set(surfaceColors(surface).ground);
      turfMat?.color.copy(groundMat.color);
      terraceTurf?.turfTop.color.copy(groundMat.color);
      terraceTurf?.turfLip.color.copy(groundMat.color);
      plaza.setSurface(surface);
      shore?.setSurface(surface, key);
    },
    dispose() {
      ground.geometry.dispose();
      groundMat.dispose();
      turf?.geometry.dispose();
      turfMat?.dispose();
      terraceTurf?.turfTop.dispose();
      terraceTurf?.turfLip.dispose();
      paths.dispose();
      plaza.dispose();
      shore?.dispose();
    }
  };
}

interface VillageNatureProps {
  preparation?: VillagePreparation;
  villageData?: VillageData;
  daylight: DaylightState;
  outdoorPreview?: VillageOutdoorPreview | null;
  outdoorPreviewLive?: MutableRefObject<VillageOutdoorPreview | null>;
}

/** 풀밭·나무·모래사장·바다와 하늘색 배경, 마을 빛(하늘빛 반사광과 햇빛). 마을 모델이 없어도 보인다. */
export function VillageNature({ daylight, preparation, villageData = DEFAULT_VILLAGE_DATA, sim, outdoorPreview, outdoorPreviewLive }: VillageNatureProps & { sim?: LobbySim }) {
  const baseScene = villageSceneOf(villageData);
  const nature = useMemo(() => measureVillageWork(preparation, "buildMs", () => buildNature(baseScene)), [preparation, baseScene]);
  const hemi = useMemo(() => new THREE.HemisphereLight(0xe4f4ff, 0x6f9f55, 1.5), []);
  const sun = useMemo(() => {
    const light = new THREE.DirectionalLight(0xfff0d8, 1.7);
    // 시드 마을 칸 가운데를 비춘다(방향만 쓰므로 마을 넓이와 관계없이 같은 빛이다)
    const grid = villageSeedGrid(baseScene.layout);
    const cx = grid.originX + grid.width / 2;
    const cz = grid.originZ + grid.depth / 2;
    light.position.set(cx - 10, 18, cz + 12);
    light.target.position.set(cx, 0, cz);
    return light;
  }, [baseScene]);
  const { scene } = useThree();
  const sky = useMemo(() => new THREE.Color(), []);

  // 풀밭·나무·길과 마을 빛은 움직이지 않는다: 위치 행렬을 한 번 계산해 두고 다시 계산하지 않는다
  useEffect(() => {
    const thaws = [nature.group, hemi, sun, sun.target].map((o) => freezeMatrices(o));
    return () => thaws.forEach((thaw) => thaw());
  }, [nature, hemi, sun]);

  useEffect(() => {
    const before = scene.background;
    return () => {
      scene.background = before instanceof THREE.Color ? new THREE.Color(0x000000) : before;
      nature.dispose();
    };
  }, [scene, nature]);

  useFrame((_, delta) => {
    const a = daylight.ambience;
    nature.setSurface(daylightSurface(daylight.target));
    nature.shore?.update(delta, a, daylight.weather);
    sky.set(a.skyHorizon);
    scene.background = sky;
    hemi.intensity = a.outdoorHemiIntensity;
    sun.color.set(a.outdoorSunColor);
    sun.intensity = a.outdoorSunIntensity;
  });

  return (
    <>
      {/* eslint-disable-next-line react/no-unknown-property */}
      <primitive object={nature.group} />
      {/* eslint-disable-next-line react/no-unknown-property */}
      <primitive object={hemi} />
      {/* eslint-disable-next-line react/no-unknown-property */}
      <primitive object={sun} />
      {/* eslint-disable-next-line react/no-unknown-property */}
      <primitive object={sun.target} />
      <VillageGroundErrorBoundary>
        <VillageGround
          preparation={preparation}
          villageData={baseScene}
          daylight={daylight}
          pathMaterials={nature.paths.materials}
          groundMaterial={nature.groundMaterial}
          waterCarve={nature.waterCarve}
          turfMaterial={nature.turfMaterial}
          terraceMaterials={nature.terraceTurf ? [nature.terraceTurf.turfTop, nature.terraceTurf.turfLip] : undefined}
        />
      </VillageGroundErrorBoundary>
      {baseScene.terrain ? (
        <VillageTerracesErrorBoundary>
          <Suspense fallback={null}>
            <VillagePropsKitView villageData={villageData} daylight={daylight} sim={sim} outdoorPreview={outdoorPreview} outdoorPreviewLive={outdoorPreviewLive} />
          </Suspense>
        </VillageTerracesErrorBoundary>
      ) : null}
      {nature.terraceTurf && nature.shore && baseScene.terrain ? (
        <VillageTerracesErrorBoundary>
          <Suspense fallback={null}>
            <VillageTerracesView nature={nature} villageData={baseScene} daylight={daylight} />
          </Suspense>
        </VillageTerracesErrorBoundary>
      ) : null}
      <VillageTreesErrorBoundary>
        <VillageTrees preparation={preparation} villageData={baseScene} daylight={daylight} />
      </VillageTreesErrorBoundary>
    </>
  );
}

/** 장식 종류 → 모델 안 메시 이름. */
const DECOR_MESH: Record<VillageDecorKind, string> = {
  flowerWhite: "flower-white",
  flowerYellow: "flower-yellow",
  flowerPink: "flower-pink",
  flowerRed: "flower-red",
  clover: "clover",
  grassTuft: "grass-tuft"
};
/** 계절 흩뿌림 조각 높이(풀밭 -0.02 위, 길 띠 아래). */
const SCATTER_Y = -0.016;
/** 흩뿌림을 그리는 계절. */
const SCATTER_SEASONS: Season[] = ["spring", "summer", "autumn"];

/** 바닥 상태에서 흩뿌림을 그리는 계절(설경·초겨울에는 없음). */
function scatterSeasonOf(surface: VillageSurfaceState): Season | null {
  const mood = surface.groundMood;
  return mood === "spring" || mood === "summer" || mood === "autumn" ? mood : null;
}
/** 흙길 무늬(순서: 잔잔한 흙 a, 자갈 많은 흙 b, 다져진 맨땅) 한 장이 덮는 칸 수, 바래는 정도를 잡음으로 흔드는 세기. */
const PATH_DIRT_TILES = [3, 4.3, 2.9];
const PATH_EDGE_NOISE = 0.35;
/** 풀밭 바탕에 섞는 무늬(순서: 짧은 풀, 무성한 풀, 클로버, 이끼, 맨땅). 그림 한 장이 덮는 칸 수와 계절 색을 곱하는지(1)를 함께 둔다. */
const GROUND_LAYER_TILES = [3.1, 4.7, 2.3, 3.7, 2.9];
const GROUND_LAYER_TINT = [1, 1, 1, 1, 0];
/** 잡음 그림 한 장이 덮는 칸 수(크고 작은 얼룩: 채널마다 다른 크기). */
const GROUND_NOISE_TILE = 41;
let cachedGroundNoise: THREE.DataTexture | undefined;

// CPU 그림은 재진입 때 재사용하고, GPU 사본은 마지막 사용 화면이 떠날 때 해제한다.
const groundTextureUsers = new WeakMap<THREE.Texture, number>();
function retainGroundTexture(texture: THREE.Texture) {
  groundTextureUsers.set(texture, (groundTextureUsers.get(texture) ?? 0) + 1);
  return () => {
    const remaining = groundTextureUsers.get(texture)! - 1;
    if (remaining > 0) groundTextureUsers.set(texture, remaining);
    else {
      groundTextureUsers.delete(texture);
      texture.dispose();
    }
  };
}

/** 이음매 없이 되풀이되는 부드러운 잡음 그림(R 큰 얼룩, G 중간, B 작은 얼룩). 코드로 만든다. */
function groundNoiseTexture(): THREE.DataTexture {
  if (cachedGroundNoise) return cachedGroundNoise;
  const n = 128;
  const data = new Uint8Array(n * n * 4);
  const lattice = (cells: number, seed: number) => {
    const rnd = seeded(seed);
    return Array.from({ length: cells * cells }, () => rnd());
  };
  const layers = [
    { cells: 3, values: lattice(3, 101) },
    { cells: 6, values: lattice(6, 202) },
    { cells: 12, values: lattice(12, 303) }
  ];
  const sample = (cells: number, values: number[], u: number, v: number) => {
    const x = u * cells;
    const y = v * cells;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const tx = x - xi;
    const ty = y - yi;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const at = (a: number, b: number) => values[(((b % cells) + cells) % cells) * cells + (((a % cells) + cells) % cells)];
    const top = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * sx;
    const bottom = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * sx;
    return top + (bottom - top) * sy;
  };
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) {
      const k = (y * n + x) * 4;
      layers.forEach((l, c) => {
        data[k + c] = Math.round(sample(l.cells, l.values, x / n, y / n) * 255);
      });
      data[k + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, n, n);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  cachedGroundNoise = tex;
  return tex;
}

const placeTextures = new WeakMap<VillageData, { texture: THREE.DataTexture; min: THREE.Vector2; size: THREE.Vector2 }>();

/** 섞을 자리 지도(맨땅·이끼)를 그림으로. 선형 거르기로 경계가 부드럽다. */
function groundPlaceTexture(data: VillageData) {
  const cached = placeTextures.get(data);
  if (cached) return cached;
  const map = villageGroundPlaceMap(data);
  const texture = new THREE.DataTexture(map.data, map.width, map.height);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  // 지도는 마을과 둘레 숲까지 덮고, 그 너머(지평선까지 뻗는 풀밭)는 지도 가장자리(맨땅·이끼 없는 풀밭)를 늘여 쓴다
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  const place = { texture, min: new THREE.Vector2(map.x0, map.z0), size: new THREE.Vector2(map.x1 - map.x0, map.z1 - map.z0) };
  placeTextures.set(data, place);
  return place;
}

/** 풀밭 재질에 무늬 섞기를 더하는 셰이더 고침. 값 객체(uniforms)는 한 번 만들어 컴파일 뒤에도 계절을 따라 바꾼다. */
function groundSplatPatch(uniforms: Record<string, THREE.IUniform>): (shader: { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string }) => void {
  return (shader) => {
    const bare = uniforms.groundBareAmount.value > 0;
    const layers = bare ? 5 : 4;
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vGroundXZ;")
      .replace("#include <project_vertex>", "#include <project_vertex>\n  vGroundXZ = (modelMatrix * vec4(transformed, 1.0)).xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec2 vGroundXZ;
uniform sampler2D groundLayerMaps[${layers}];
uniform float groundLayerTiles[${layers}];
uniform float groundLayerTint[${layers}];
uniform sampler2D groundNoiseMap;
uniform sampler2D groundPlaceMap;
uniform vec2 groundPlaceMin;
uniform vec2 groundPlaceSize;
uniform float groundNoiseTile;
uniform float groundBareAmount;
vec3 groundLayer(sampler2D map, float tile, float tint, vec3 season) {
  vec3 c = texture2D(map, vGroundXZ / tile).rgb;
  return c * mix(vec3(1.0), season, tint);
}`
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
  {
    vec3 season = diffuseColor.rgb;
    vec3 noise = texture2D(groundNoiseMap, vGroundXZ / groundNoiseTile).rgb;
    vec4 place = texture2D(groundPlaceMap, (vGroundXZ - groundPlaceMin) / groundPlaceSize);
    vec3 shortG = groundLayer(groundLayerMaps[0], groundLayerTiles[0], groundLayerTint[0], season);
    vec3 lushG = groundLayer(groundLayerMaps[1], groundLayerTiles[1], groundLayerTint[1], season);
    vec3 cloverG = groundLayer(groundLayerMaps[2], groundLayerTiles[2], groundLayerTint[2], season);
    vec3 mossG = groundLayer(groundLayerMaps[3], groundLayerTiles[3], groundLayerTint[3], season);
    // 큰 얼룩(R)으로 짧은 풀과 무성한 풀을 넓게 나누고, 중간 얼룩(G)이 짙은 곳에 클로버 밭을 둔다. 작은 얼룩(B)으로 밝기를 살짝 흔든다
    float lush = smoothstep(0.35, 0.65, noise.r);
    vec3 grass = mix(shortG * 1.08, lushG * 0.82, lush);
    grass = mix(grass, cloverG, smoothstep(0.6, 0.72, noise.g) * 0.85);
    grass *= 0.94 + 0.12 * noise.b;
    grass = mix(grass, mossG * 0.92, place.g);
    ${bare ? `vec3 bareG = groundLayer(groundLayerMaps[4], groundLayerTiles[4], groundLayerTint[4], season);
    diffuseColor.rgb = mix(grass, bareG, place.r * groundBareAmount);` : "diffuseColor.rgb = grass;"}
  }`
      );
  };
}

function repeatGroundTexture(t: THREE.Texture) {
  if (t.colorSpace === THREE.SRGBColorSpace && t.wrapS === THREE.RepeatWrapping && t.wrapT === THREE.RepeatWrapping) return;
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
}

/** 흙길 섞기 값(길 재질 둘이 함께 쓴다). 흙 a·b·맨땅 그림, 되풀이 크기, 잡음 그림(풀밭과 같은 그림), 바래는 정도를 흔드는 세기. */
function pathDirtUniforms(dirtA: THREE.Texture, dirtB: THREE.Texture, bare: THREE.Texture, noise: THREE.Texture): Record<string, THREE.IUniform> {
  for (const t of [dirtA, dirtB, bare]) repeatGroundTexture(t);
  return {
    pathDirtMaps: { value: [dirtA, dirtB, bare] },
    pathDirtTiles: { value: PATH_DIRT_TILES },
    pathNoiseMap: { value: noise },
    pathNoiseTile: { value: 17 },
    pathEdgeNoise: { value: PATH_EDGE_NOISE }
  };
}

/** 길 재질에 흙 섞기(와 바래는 띠에는 바래는 정도의 잡음)를 더하는 셰이더 고침. 판의 uv는 마을 (x, -z)라 그 좌표로 무늬를 깐다. */
function pathDirtPatch(uniforms: Record<string, THREE.IUniform>, fade: boolean): (shader: { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string }) => void {
  return (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vPathXZ;")
      .replace("#include <project_vertex>", "#include <project_vertex>\n  vPathXZ = (modelMatrix * vec4(transformed, 1.0)).xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec2 vPathXZ;
uniform sampler2D pathDirtMaps[3];
uniform float pathDirtTiles[3];
uniform sampler2D pathNoiseMap;
uniform float pathNoiseTile;
uniform float pathEdgeNoise;`
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
  {
    vec3 n = texture2D(pathNoiseMap, vPathXZ / pathNoiseTile).rgb;
    vec3 a = texture2D(pathDirtMaps[0], vPathXZ / pathDirtTiles[0]).rgb;
    vec3 b = texture2D(pathDirtMaps[1], vPathXZ / pathDirtTiles[1]).rgb;
    vec3 c = texture2D(pathDirtMaps[2], vPathXZ / pathDirtTiles[2]).rgb;
    // 중간 얼룩(G)이 짙은 곳은 자갈 많은 흙, 큰 얼룩(R)이 옅은 곳은 다져진 맨땅을 섞는다
    vec3 dirt = mix(a, b, smoothstep(0.55, 0.75, n.g));
    dirt = mix(dirt, c, smoothstep(0.6, 0.3, n.r) * 0.6);
    diffuseColor.rgb = dirt * (0.95 + 0.1 * n.b);
  }`
      );
    if (fade) {
      // 꼭짓점 알파로 만든 바래는 정도를 작은 얼룩(B)으로 흔들어, 흙이 풀 사이로 번진 것처럼 보이게 한다
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
  diffuseColor.a = clamp(diffuseColor.a + (texture2D(pathNoiseMap, vPathXZ / (pathNoiseTile * 0.35)).b - 0.5) * 2.0 * pathEdgeNoise * diffuseColor.a * (1.0 - diffuseColor.a) * 4.0, 0.0, 1.0);`
      );
    }
  };
}

interface VillageGroundProps {
  preparation?: VillagePreparation;
  villageData: VillageData;
  daylight: DaylightState;
  /** 흙 무늬를 입힐 길 재질. */
  pathMaterials: THREE.MeshLambertMaterial[];
  /** 무늬 섞기를 더할 풀밭 바탕 재질. */
  groundMaterial: THREE.MeshLambertMaterial;
  /** 강·연못 땅 구멍(무늬를 입혀도 그대로 단다). */
  waterCarve?: WaterCarve | null;
  /** 강·연못 잔디 처마 재질(풀밭 판과 같은 무늬를 입힌다). */
  turfMaterial?: THREE.MeshLambertMaterial | null;
  /** 3단 지형 잔디 재질(terraceTurfMaterial: userData.groundPatch·groundKey로 같은 무늬를 받는다. 땅 구멍 없음). */
  terraceMaterials?: readonly THREE.MeshLambertMaterial[];
}

/**
 * 땅 꾸밈: 풀밭 바탕의 무늬 섞기(셰이더), 계절 흩뿌림(그림 모음의 조각 16가지 중 그 계절 것, 인스턴스), 3D 꽃·풀 장식(종류마다 인스턴스), 길의 흙 무늬.
 * 흩뿌림은 계절 색을 곱하지 않고 그 계절 조각만 보이며, 겨울에는 흩뿌림과 장식을 숨기고 맨땅도 눈으로 덮는다. 모두 누르기 대상이 아니고 걷기를 막지 않는다.
 */
function VillageGround({ preparation, villageData, daylight, pathMaterials, groundMaterial, waterCarve = null, turfMaterial = null, terraceMaterials }: VillageGroundProps) {
  // 불러온 그림 목록은 불러오기가 같은 배열을 돌려주므로 그대로 의존값으로 쓴다(나눠 담은 새 배열은 그릴 때마다 달라진다)
  // 앱이 시작될 때 미리 읽기 시작한 것(lobby3d-preload)을 함께 쓴다
  const textures = useLoader(THREE.TextureLoader, villageGroundTextureAssets()) as THREE.Texture[];
  const scatterTexture = textures[0];
  const dirtTexture = textures[1];
  const dirtBTexture = textures[2];
  const flowers = useLoader(GLTFLoader, villageFlowersAsset()) as GLTF;
  const built = useMemo(() => measureVillageWork(preparation, "buildMs", () => {
    const root = new THREE.Group();
    root.name = "village-ground";
    const owned: { dispose(): void }[] = [];
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    // 계절 흩뿌림: 계절마다 판 하나를 조각 자리마다 인스턴스로 찍고, 인스턴스마다 그 조각의 칸으로 uv를 옮긴다(그림 색 그대로, 재질 색은 흰색)
    scatterTexture.colorSpace = THREE.SRGBColorSpace;
    const scatterMat = new THREE.MeshLambertMaterial({ map: scatterTexture, alphaTest: 0.4 });
    owned.push(scatterMat);
    // 칸마다 메시를 나누지 않고, 인스턴스마다 그 조각의 칸(그림 모음에서 칸 왼쪽 아래 uv)을 주어 판의 uv를 그 칸으로 옮긴다.
    // three.js는 그릴 물체마다 준비(시야 판정·셰이더·값 확인)를 하므로 계절마다 메시 하나로 그린다
    scatterMat.onBeforeCompile = withWaterCarve(waterCarve, (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec2 scatterCell;")
        .replace("#include <uv_vertex>", "#include <uv_vertex>\n#ifdef USE_MAP\n  vMapUv = vMapUv + scatterCell;\n#endif");
    });
    scatterMat.customProgramCacheKey = () => carveCacheKey(waterCarve, "village-scatter-cell");
    const scatterMeshes = new Map<Season, THREE.InstancedMesh[]>();
    const shade = new THREE.Color();
    // 계절 흩뿌림 메시는 지금 계절 것만 먼저 짓고(자리 계산이 오래 걸린다), 다른 계절은 처음 그 계절이 될 때 짓는다
    const ensureScatter = (season: Season) => {
      if (scatterMeshes.has(season) || !SCATTER_SEASONS.includes(season)) return;
      const pieces = villageSeasonScatter(season, villageData);
      if (pieces.length === 0) {
        scatterMeshes.set(season, []);
        return;
      }
      const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
      // 판의 uv는 칸 하나 크기(그림 모음의 1/4)로 줄여 두고, 인스턴스마다 그 칸 왼쪽 아래만큼 옮긴다
      const uv = geo.getAttribute("uv");
      for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) / 4, uv.getY(i) / 4);
      // 조각의 그림 칸(그림 맨 위 줄이 0~3번): 칸 왼쪽 아래 uv
      const cells = new Float32Array(pieces.length * 2);
      pieces.forEach((m, i) => {
        cells[i * 2] = (m.kind % 4) / 4;
        cells[i * 2 + 1] = (3 - Math.floor(m.kind / 4)) / 4;
      });
      geo.setAttribute("scatterCell", new THREE.InstancedBufferAttribute(cells, 2));
      owned.push(geo);
      const mesh = new THREE.InstancedMesh(geo, scatterMat, pieces.length);
      owned.push(mesh);
      pieces.forEach((m, i) => {
        q.setFromAxisAngle(up, m.turn);
        m4.compose(new THREE.Vector3(m.x, SCATTER_Y + villageData.getTerrainHeight(m.x, m.z), m.z), q, new THREE.Vector3(m.size, 1, m.size));
        mesh.setMatrixAt(i, m4);
        mesh.setColorAt(i, shade.setScalar(m.shade));
      });
      mesh.raycast = () => {};
      mesh.visible = false;
      root.add(mesh);
      scatterMeshes.set(season, [mesh]);
      // 나중에 지은 메시도 움직이지 않는다(마을 땅 꾸밈 전체를 얼리는 freezeMatrices는 이미 지나갔을 수 있다)
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrixWorld(true);
    };
    // 처음 바닥 상태의 계절만 읽는다(이후 계절은 프레임에서 지음)
    const firstSurface = daylightSurface(daylight.target);
    const firstScatter = scatterSeasonOf(firstSurface);
    if (firstScatter) ensureScatter(firstScatter);
    // 3D 꽃·풀 장식: 종류마다 모델 메시 하나를 인스턴스로 찍는다
    const decor = villageDecorSpots(villageData);
    const decorMeshes: THREE.InstancedMesh[] = [];
    const decorMaterials: THREE.MeshLambertMaterial[] = [];
    for (const kind of Object.keys(DECOR_MESH) as VillageDecorKind[]) {
      const mine = decor.filter((d) => d.kind === kind);
      let source: THREE.Mesh | null = null;
      flowers.scene.getObjectByName(DECOR_MESH[kind])?.traverse((o) => {
        if (!source && o instanceof THREE.Mesh) source = o;
      });
      if (!source || mine.length === 0) continue;
      const src = source as THREE.Mesh;
      const mat = new THREE.MeshLambertMaterial({ vertexColors: src.geometry.hasAttribute("color") });
      owned.push(mat);
      const mesh = new THREE.InstancedMesh(src.geometry, mat, mine.length);
      owned.push(mesh);
      mine.forEach((d, i) => {
        q.setFromAxisAngle(up, d.turn);
        m4.compose(new THREE.Vector3(d.x, villageData.getTerrainHeight(d.x, d.z), d.z), q, new THREE.Vector3(d.scale, d.scale, d.scale));
        mesh.setMatrixAt(i, m4);
      });
      mesh.raycast = () => {};
      decorMeshes.push(mesh);
      decorMaterials.push(mat);
      root.add(mesh);
    }
    // 풀밭 바탕 무늬 섞기: 그림 다섯, 잡음 그림, 자리 지도. 값 객체는 여기서 한 번 만들어 계절을 따라 바꾼다
    const layerTextures = textures.slice(3);
    for (const t of layerTextures) repeatGroundTexture(t);
    const noise = groundNoiseTexture();
    const place = groundPlaceTexture(villageData);
    const splatUniforms: Record<string, THREE.IUniform> = {
      groundLayerMaps: { value: layerTextures },
      groundLayerTiles: { value: GROUND_LAYER_TILES },
      groundLayerTint: { value: GROUND_LAYER_TINT },
      groundNoiseMap: { value: noise },
      groundNoiseTile: { value: GROUND_NOISE_TILE },
      groundPlaceMap: { value: place.texture },
      groundPlaceMin: { value: place.min },
      groundPlaceSize: { value: place.size },
      groundBareAmount: { value: 1 }
    };
    // 같은 재질의 프로그램 캐시를 오갈 때도 three는 마지막 uniform 객체들을 계속 쓴다.
    const setBareGround = (bare: boolean) => {
      splatUniforms.groundLayerMaps.value = bare ? layerTextures : layerTextures.slice(0, 4);
      splatUniforms.groundLayerTiles.value = bare ? GROUND_LAYER_TILES : GROUND_LAYER_TILES.slice(0, 4);
      splatUniforms.groundLayerTint.value = bare ? GROUND_LAYER_TINT : GROUND_LAYER_TINT.slice(0, 4);
      splatUniforms.groundBareAmount.value = bare ? 1 : 0;
    };
    setBareGround(!firstSurface.hasSnowCover);
    const pathUniforms = pathDirtUniforms(dirtTexture, dirtBTexture, layerTextures[4], noise);
    // 꽃·풀 장식은 카메라 시야에 드는 포기만 그린다(흩뿌림은 조각이 납작해 그대로 둔다)
    const decorCulling = new InstanceCulling(decorMeshes);
    // 비에 젖으면 흩뿌림·장식을 조금 깊은 톤으로 누른다(재질 색만 바꿔 셰이더를 다시 짓지 않는다)
    const wetTinted: THREE.MeshLambertMaterial[] = [scatterMat, ...decorMaterials];
    return { root, scatterMeshes, ensureScatter, decorMeshes, decorCulling, owned, noise, place, splatUniforms, setBareGround, pathUniforms, wetTinted, surface: { shown: null as string | null } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [preparation, villageData, scatterTexture, dirtTexture, dirtBTexture, textures, flowers, waterCarve]);

  useEffect(() => {
    // 풀밭 바탕 재질에 섞기를 더한다(못 불러오면 이 컴포넌트가 그려지지 않아 한 가지 색 풀밭 그대로)
    groundMaterial.onBeforeCompile = withWaterCarve(waterCarve, groundSplatPatch(built.splatUniforms));
    groundMaterial.customProgramCacheKey = () => carveCacheKey(waterCarve, built.splatUniforms.groundBareAmount.value ? "village-ground-splat" : "village-ground-snow");
    groundMaterial.needsUpdate = true;
    // 잔디 처마도 같은 무늬(구멍 기준만 처마 끝 너머)
    if (turfMaterial) {
      turfMaterial.onBeforeCompile = withWaterCarve(waterCarve, groundSplatPatch(built.splatUniforms), TURF_LIP_HOLE_DEPTH);
      turfMaterial.customProgramCacheKey = () =>
        carveCacheKey(waterCarve, built.splatUniforms.groundBareAmount.value ? "village-turf-lip-splat" : "village-turf-lip-snow", TURF_LIP_HOLE_DEPTH);
      turfMaterial.needsUpdate = true;
    }
    // 3단 지형 잔디 윗면·처마: 같은 세계 XZ 무늬(1단 풀밭과 2·3단 윗면의 이음매가 같다). 맨땅/눈 프로그램 열쇠도 따른다
    for (const m of terraceMaterials ?? []) {
      m.userData.groundPatch = groundSplatPatch(built.splatUniforms);
      m.userData.groundKey = () => (built.splatUniforms.groundBareAmount.value ? "splat" : "snow");
      m.needsUpdate = true;
    }
    return () => {
      for (const m of terraceMaterials ?? []) {
        delete m.userData.groundPatch;
        delete m.userData.groundKey;
        m.needsUpdate = true;
      }
      // 무늬만 뺀다(땅 구멍은 남긴다)
      groundMaterial.onBeforeCompile = withWaterCarve(waterCarve);
      groundMaterial.customProgramCacheKey = waterCarve ? () => carveCacheKey(waterCarve, "village-ground-plain") : THREE.Material.prototype.customProgramCacheKey;
      groundMaterial.needsUpdate = true;
      if (turfMaterial) {
        turfMaterial.onBeforeCompile = withWaterCarve(waterCarve, undefined, TURF_LIP_HOLE_DEPTH);
        turfMaterial.customProgramCacheKey = () => carveCacheKey(waterCarve, "village-turf-lip-plain", TURF_LIP_HOLE_DEPTH);
        turfMaterial.needsUpdate = true;
      }
    };
  }, [groundMaterial, turfMaterial, terraceMaterials, built, waterCarve]);

  useEffect(() => {
    // 길에 흙 무늬를 입힌다(한 장이 DIRT_TILE칸을 덮게 되풀이)
    dirtTexture.repeat.set(1 / DIRT_TILE, 1 / DIRT_TILE);
    pathMaterials.forEach((m, i) => {
      m.map = dirtTexture;
      m.color.set(0xffffff);
      // 안쪽 흙(0)은 섞기만, 바래는 띠(1)는 바래는 정도도 잡음으로 흔든다
      m.onBeforeCompile = withWaterCarve(waterCarve, pathDirtPatch(built.pathUniforms, i === 1));
      m.customProgramCacheKey = () => carveCacheKey(waterCarve, i === 1 ? "village-path-fade" : "village-path-fill");
      m.needsUpdate = true;
    });
    // 길 색을 흰색으로 돌렸으니 다음 프레임에 바닥 상태(젖은 톤)를 다시 칠한다
    built.surface.shown = null;
    return () => {
      pathMaterials.forEach((m, i) => {
        m.map = null;
        m.color.set(PATH_COLOR);
        // 흙 무늬만 뺀다(땅 구멍은 남긴다)
        m.onBeforeCompile = withWaterCarve(waterCarve);
        m.customProgramCacheKey = waterCarve ? () => carveCacheKey(waterCarve, i === 1 ? "village-path-fade-plain" : "village-path-fill-plain") : THREE.Material.prototype.customProgramCacheKey;
        m.needsUpdate = true;
      });
    };
  }, [dirtTexture, pathMaterials, built, waterCarve]);

  useEffect(() => {
    const releaseNoise = retainGroundTexture(built.noise);
    const releasePlace = retainGroundTexture(built.place.texture);
    return () => {
      built.owned.forEach((o) => o.dispose());
      releaseNoise();
      releasePlace();
    };
  }, [built]);

  // 땅 꾸밈은 움직이지 않는다(인스턴스 행렬은 따로): 위치 행렬을 한 번 계산해 두고 다시 계산하지 않는다
  useEffect(() => freezeMatrices(built.root), [built]);

  // 꽃·풀 장식: 시야 밖이라 숨긴 메시도 첫 프레임에 셰이더를 미리 준비한다(처음 시야에 들 때 끊기지 않게). 마을 모델의 건물 재질과 같은 방식
  const warmed = useRef<unknown>(null);
  useFrame((state) => {
    const frame = state as { gl?: THREE.WebGLRenderer; camera?: THREE.Camera; scene?: THREE.Scene } | undefined;
    if (warmed.current !== built) {
      warmed.current = built;
      const { gl, camera, scene } = frame ?? {};
      if (gl && camera && scene && typeof gl.compile === "function") {
        const warm = new THREE.Scene();
        for (const standIn of built.decorCulling.warmUpStandIns()) warm.add(standIn);
        try {
          measureVillageWork(preparation, "warmUpMs", () => gl.compile(warm, camera, scene));
        } catch (error) {
          console.warn("[lobby3d] 꽃·풀 장식 재질을 미리 컴파일하지 못했습니다", error);
        }
      }
    }
    built.decorCulling.update(frame?.camera);
    const surface = daylightSurface(daylight.target);
    const key = surfaceKey(surface);
    if (built.surface.shown === key) return;
    built.surface.shown = key;
    const scatterSeason = scatterSeasonOf(surface);
    if (scatterSeason) built.ensureScatter(scatterSeason);
    // 계절 흩뿌림은 그 계절 조각만 보인다(설경·초겨울에는 없음). 꽃·풀 장식은 설경·초겨울에 숨긴다
    for (const [s, meshes] of built.scatterMeshes) for (const m of meshes) m.visible = s === scatterSeason;
    built.decorCulling.setHidden(leavesFallen(surface));
    // 젖은 날은 흩뿌림·장식·길이 조금 깊은 톤이다
    const wetTint = wetHex(0xffffff, surface.isWet);
    for (const m of built.wetTinted) m.color.setHex(wetTint);
    for (const m of pathMaterials) if (m.map) m.color.setHex(wetTint);
    // 눈에 덮이면 맨땅도 눈으로 덮는다(맨땅 몫을 0으로: 풀 무늬가 덮고 흰 계절 색을 곱한다). 눈 없는 초겨울은 맨땅이 드러난다.
    // 실시간으로 바뀌어도 셰이더 열쇠(customProgramCacheKey)가 맨땅 몫을 따르므로 needsUpdate로 맞는 프로그램을 다시 고른다
    const amount = surface.hasSnowCover ? 0 : 1;
    if (built.splatUniforms.groundBareAmount.value !== amount) {
      built.setBareGround(!surface.hasSnowCover);
      groundMaterial.needsUpdate = true;
      if (turfMaterial) turfMaterial.needsUpdate = true;
      for (const m of terraceMaterials ?? []) m.needsUpdate = true;
    }
  });

  // eslint-disable-next-line react/no-unknown-property
  return <primitive object={built.root} />;
}

/**
 * 3단 지형(절벽·비탈·폭포·물웅덩이·수로): 지형 키트 모델을 칸마다 놓아 재질마다 한 판으로 합쳐 그린다(village-terraces-mesh).
 * 잔디는 풀밭과 같은 무늬·색, 물은 강과 같은 바다 유니폼(물 시계·하루의 때·날씨)을 쓰고, 절벽 벽은 매 프레임 가림 디더를 옮긴다.
 */
function VillageTerracesView({ nature, villageData, daylight }: { nature: Nature; villageData: VillageData; daylight: DaylightState }) {
  const gltfs = useLoader(GLTFLoader, terrainKitAssets()) as GLTF[];
  const terraces = useMemo(() => {
    if (!nature.shore || !nature.terraceTurf || !villageData.terrain) return null;
    const { turfTop, turfLip, wallFade } = nature.terraceTurf;
    return buildVillageTerraces({ terrain: villageData.terrain, sources: terrainKitSources(gltfs), seaUniforms: nature.shore.seaUniforms, turfTop, turfLip, wallFade });
  }, [nature, villageData, gltfs]);
  useEffect(() => {
    if (!terraces) return;
    const thaw = freezeMatrices(terraces.group);
    return () => {
      thaw();
      terraces.dispose();
    };
  }, [terraces]);
  useFrame((_, delta) => {
    if (!terraces) return;
    terraces.setSurface(daylightSurface(daylight.target));
    terraces.update(delta);
  });
  // eslint-disable-next-line react/no-unknown-property
  return terraces ? <primitive object={terraces.group} /> : null;
}

/** 출렁다리·바위·수풀·꾸밈 소품(키트 모델): 기본 자연 소품과 플레이어 소품을 따로 합쳐, 플레이어 꾸미기 중에도 지형·자연 판을 다시 굽지 않는다. */
function VillagePropsKitView({ villageData, daylight, sim, outdoorPreview, outdoorPreviewLive }: {
  villageData: VillageData;
  daylight: DaylightState;
  sim?: LobbySim;
  outdoorPreview?: VillageOutdoorPreview | null;
  outdoorPreviewLive?: MutableRefObject<VillageOutdoorPreview | null>;
}) {
  const gltfs = useLoader(GLTFLoader, villagePropsKitAssets()) as GLTF[];
  const baseScene = villageSceneOf(villageData);
  const sources = useMemo(() => propsKitSources(gltfs), [gltfs]);
  const baseKit = useMemo(
    () => buildVillagePropsKit(baseScene.terrain, baseScene.rocks, sources, baseScene.foliage, baseScene.enrichment?.props ?? []),
    [baseScene, sources]
  );
  const playerProps = useMemo(
    () => (villageData.enrichment?.props ?? []).filter((p) => p.source === "player"),
    [villageData]
  );
  const playerKit = useMemo(
    () => (playerProps.length ? buildVillagePropsKit(null, [], sources, [], playerProps) : null),
    [playerProps, sources]
  );
  const preview = useMemo(() => buildOutdoorPropPreview(sources), [sources]);
  useEffect(() => {
    const thaw = freezeMatrices(baseKit.group);
    return () => {
      thaw();
      baseKit.dispose();
    };
  }, [baseKit]);
  useEffect(() => {
    if (!playerKit) return;
    const thaw = freezeMatrices(playerKit.group);
    return () => {
      thaw();
      playerKit.dispose();
    };
  }, [playerKit]);
  useEffect(() => () => preview.dispose(), [preview]);
  useFrame((_, delta) => {
    const surface = daylightSurface(daylight.target);
    // 랜턴 유리·화덕 불꽃은 바닥 빛(nightLights)과 같은 세기로 해 질 녘부터 빛난다
    const night = nightPoolLevel(daylight.ceiling, daylight.ambience?.stars ?? 1);
    baseKit.setSurface(surface);
    baseKit.updateFoliage(delta, sim);
    baseKit.setNightLevel(night);
    baseKit.updateGlow(delta);
    if (playerKit) {
      playerKit.setSurface(surface);
      playerKit.updateFoliage(delta, sim);
      playerKit.setNightLevel(night);
      playerKit.updateGlow(delta);
    }
    preview.setSurface(surface);
    preview.setPreview(outdoorPreviewLive ? outdoorPreviewLive.current : outdoorPreview ?? null);
  });
  return (
    <>
      {/* eslint-disable-next-line react/no-unknown-property */}
      <primitive object={baseKit.group} />
      {/* eslint-disable-next-line react/no-unknown-property */}
      {playerKit ? <primitive object={playerKit.group} /> : null}
      {/* eslint-disable-next-line react/no-unknown-property */}
      <primitive object={preview.group} />
    </>
  );
}

/** 지형·다리·바위 키트를 불러오지 못하면 그 그림만 빼고 그린다(걷기 높이·막힘은 그대로). */
class VillageTerracesErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.warn("[lobby3d] 3단 지형 모델을 불러오지 못했습니다", error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** 땅 그림·장식 모델을 불러오지 못하면 땅 꾸밈만 빼고 그린다(풀밭·길·마을은 그대로). 오류는 개발 콘솔에 남긴다. */
class VillageGroundErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.warn("[lobby3d] 마을 땅 그림·장식을 불러오지 못했습니다", error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * 건물 하나의 가림 디더 상태. 벽·지붕·유리·밤 불빛 판 재질이 남길 비율 유니폼 하나를 함께 쓴다(재질을 바꿔 끼우지 않고 값만 바뀐다).
 * box는 건물 메시들을 감싸는 평평한 세계 상자(처마 포함)다.
 */
interface BuildingOcclusion {
  meshes: THREE.Mesh[];
  uniform: OcclusionFadeUniform;
  box: BoxLike;
}

/** 건물 id(bld-<id> 묶음 안이면 그 id, 아니면 null). */
function buildingIdOf(o: THREE.Object3D): VillageBuildingId | null {
  for (let n: THREE.Object3D | null = o; n; n = n.parent) {
    const id = /^bld-([A-Za-z]+)/.exec(n.name)?.[1];
    if (id) return id as VillageBuildingId;
  }
  return null;
}

/** 마을 모델에 구운 건물(집·가구점·옷집)은 모델을 구울 때의 땅(BAKED_VILLAGE_LOTS)을 세계 좌표 원점으로 쓴다. 지금 배치의 땅으로 옮긴다. */
function translateBakedBuildings(root: THREE.Object3D, data: VillageData) {
  for (const id of ["home", "furnitureShop", "clothingShop"] as const) {
    const node = root.getObjectByName(`bld-${id}`);
    if (!node) continue;
    const origin = BAKED_VILLAGE_LOTS[id];
    const { rect, baseY } = data.buildings.find((b) => b.id === id)!;
    node.position.y += baseY ?? 0;
    node.position.x += rect[0] - origin[0];
    node.position.z += rect[1] - origin[1];
  }
}

function useVillageModels(data: VillageData) {
  preloadVillageModelParts();
  const gltf = useLoader(GLTFLoader, VILLAGE_MODEL_ASSET) as GLTF;
  const separateGltfs = useSeparateBuildingGltfs(data);
  const fountainGltf = useLoader(GLTFLoader, villageFountainAsset()) as GLTF;
  const lampGltf = useLoader(GLTFLoader, villageStreetlampAsset()) as GLTF;
  return { gltf, separateGltfs, fountainGltf, lampGltf };
}

function groupOf(o: THREE.Object3D): string {
  for (let n: THREE.Object3D | null = o; n; n = n.parent) {
    if (/^(bld-|glow-|props|paths)/.test(n.name)) return n.name;
  }
  return "";
}

function* prepareGeometry(villageData: VillageData, gltf: GLTF, separateGltfs: readonly GLTF[]) {
  for (const building of separateGltfs) {
    const metrics = separateModelWork(building.scene);
    while (!metrics.step().done) yield;
  }
  // useLoader가 준 장면은 앱 전체에서 함께 쓰므로 복제해서 재질을 바꾼다
  const root = gltf.scene.clone(true);
  translateBakedBuildings(root, villageData);
  // 소품 묶음에 구운 벤치를 지금 배치의 광장 벤치 자리로 옮긴다(바위는 그대로)
  root.updateWorldMatrix(true, true);
  root.traverse((o) => {
    if (o instanceof THREE.Mesh && groupOf(o).startsWith("props")) o.geometry = relocateBakedBenches(o.geometry, o.matrixWorld, villageData.layout.benches.map(b => ({ ...b, y: villageData.getTerrainHeight(b.x, b.z) })));
  });
  const separateGroups = buildSeparateBuildings(separateGltfs, villageData);
  // 증축한 집 모델을 따로 놓으면(Lv.2~4) 마을 모델에 구운 Lv.1 집(문 door-home 포함)을 뺀다
  if (separateGroups.some((group) => group.name === "bld-home")) root.getObjectByName("bld-home")?.removeFromParent();
  for (const building of separateGroups) root.add(building);
  const geometries: THREE.BufferGeometry[] = [];
  // 마을 모델 안의 옛 나무 틀은 그리지 않는다(나무는 VillageTrees가 새 나무 모델로 심는다)
  const templates = root.getObjectByName("tree-templates");
  if (templates) templates.removeFromParent();
  // 메시 하나가 재질별로 나뉜 묶음(glTF 메시 하나의 여러 조각: props-mesh 등)에서, 아래에서 바꿔 끼울 재질이
  // 같은 것(같은 그림 또는 그림 없음, 정점색 유무 같음)끼리 메시 하나로 합친다. 그릴 물체마다 드는 준비를 줄이려는 것이다.
  // 유리·밤 불빛·옛 길 조각은 따로 다루므로 합치지 않는다
  const parents = new Set<THREE.Object3D>();
  root.traverse((o) => {
    if (o instanceof THREE.Mesh && o.parent) parents.add(o.parent);
  });
  for (const parent of parents) {
    const group = groupOf(parent);
    if (!group || /^(glow-|paths)/.test(group)) continue;
    const byKind = new Map<string, THREE.Mesh[]>();
    for (const child of parent.children) {
      if (!(child instanceof THREE.Mesh) || child.children.length > 0) continue;
      const source = child.material as THREE.MeshStandardMaterial;
      if (groupOf(child) !== group || Array.isArray(child.material) || /^glass/.test(source.name)) continue;
      // 증축한 집 모델은 재질마다 색이 달라(외관 슬롯 포함) 재질 이름도 나눈다
      const key = `${source.map ? source.map.source.uuid : "none"}|${child.geometry.hasAttribute("color")}${isHouseModelMaterial(source.name) ? `|${source.name}` : ""}`;
      const list = byKind.get(key) ?? [];
      list.push(child);
      byKind.set(key, list);
    }
    for (const list of byKind.values()) {
      if (list.length < 2) continue;
      const merged = mergedPartsCached(list);
      yield;
      // 속성이 서로 달라 합칠 수 없으면 그대로 둔다
      if (!merged) continue;
      geometries.push(merged);
      const first = list[0];
      const mesh = new THREE.Mesh(merged, first.material);
      mesh.name = first.name;
      parent.add(mesh);
      for (const m of list) m.removeFromParent();
    }
  }
  const separate = new Set(separateVillageBuildings(villageData).map((b) => b.id as string));
  const targets: THREE.Mesh[] = [];
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || /^glass/.test(o.material.name)) return;
    const group = groupOf(o);
    const id = /^bld-([A-Za-z]+)/.exec(group)?.[1];
    if ((id && !separate.has(id)) || group.startsWith("props")) targets.push(o);
  });
  for (const mesh of targets) {
    accelerateRaycast(mesh);
    yield;
  }
  return { root, merged: geometries };
}

function newGeometry(data: VillageData, gltf: GLTF, separate: readonly GLTF[]) {
  return { data, gltf, separate, work: villageWork(() => prepareGeometry(data, gltf, separate)) };
}

export interface VillagePreparation {
  geometry?: ReturnType<typeof newGeometry>;
  readySeason?: Season;
  timing?: {
    started: number;
    prewarmed: boolean;
    buildMs: number;
    warmUpMs: number;
    ready: boolean;
    revealed: boolean;
  };
}

function measureVillageWork<T>(preparation: VillagePreparation | undefined, field: "buildMs" | "warmUpMs", run: () => T): T {
  const timing = __DEV__ && preparation?.timing;
  if (!timing) return run();
  const start = performance.now();
  try {
    return run();
  } finally {
    timing[field] += performance.now() - start;
  }
}

function villageGeometry(preparation: VillagePreparation | undefined, data: VillageData, gltf: GLTF, separate: readonly GLTF[]) {
  const cached = preparation?.geometry;
  if (cached && cached.data === data && cached.gltf === gltf && cached.separate.length === separate.length && cached.separate.every((asset, i) => asset === separate[i])) return cached.work;
  const entry = newGeometry(data, gltf, separate);
  if (preparation) preparation.geometry = entry;
  return entry.work;
}

/** 소유 화면이 바뀌면 useFrame 구독도 해제된다. 미완료인 반복자는 같은 마을의 진입 경로가 이어받는다. */
export function VillageIdleAssets({ data, season, preparation, idle }: {
  data: VillageData; season: Season; preparation: VillagePreparation; idle: () => boolean;
}) {
  const { gltf, separateGltfs, fountainGltf } = useVillageModels(data);
  const steps = useMemo(function* () {
    const map = villageGroundMapWork(data);
    while (!map.step().done) yield;
    groundPlaceTexture(data);
    yield;
    const decor = villageDecorWork(data);
    while (!decor.step().done) yield;
    const scatter = villageScatterWork(season, data);
    while (!scatter.step().done) yield;
    const geometry = villageGeometry(preparation, data, gltf, separateGltfs);
    while (!geometry.step().done) yield;
    const stones: THREE.Mesh[] = [];
    fountainGltf.scene.traverse((o) => { if (o instanceof THREE.Mesh) stones.push(o); });
    for (const stone of stones) {
      accelerateRaycast(stone);
      yield;
    }
    preparation.readySeason = season;
  }, [data, season, preparation, gltf, separateGltfs, fountainGltf]);
  const failed = useRef<typeof steps | null>(null);
  useFrame(() => {
    if (failed.current === steps || preparation.readySeason === season || !idle()) return;
    // 작은 조각은 한 프레임에 최대 넷, 3ms가 지나면 다음 유휴 프레임에 이어서 한다.
    const deadline = performance.now() + 3;
    try {
      for (let slice = 0; slice < 4; slice++) {
        if (steps.next().done || performance.now() >= deadline) break;
      }
    } catch (error) {
      failed.current = steps;
      preparation.geometry = undefined;
      console.warn("[lobby3d] 방 유휴 시간의 마을 준비를 중단했습니다", error);
    }
  });
  return null;
}

export interface VillageModelProps {
  preparation?: VillagePreparation;
  villageData?: VillageData;
  sim: LobbySim;
  daylight: DaylightState;
  /** 누르기 판정을 받을 건물·소품. 3D 화면이 마을에서 누른 곳을 찾을 때 쓴다. */
  pickTargets: MutableRefObject<THREE.Object3D[]>;
  /** 산책으로 비어 있는 이웃 집. 밤에도 창 불빛 판·유리 불빛을 켜지 않아 외출 중임을 알 수 있다. */
  awayHouses?: ReadonlySet<VillageBuildingId>;
  residentDoors?: Parameters<typeof poseVillageDoors>[3];
  /** 시청 건의 게시판 단서 상태(새 쪽지·누른 시각). 화면이 값만 바꾸고 매 프레임 읽는다. 없으면 알림 없이 표시만 한다. */
  suggestionBoard?: SuggestionBoardCue;
  /** 내 집 외관 스타일(지붕·외벽·문, 인테리어 공방). 바꾸면 마을을 다시 짓지 않고 색만 바꾼다. 없으면 기본 외관. */
  homeExterior?: HouseExteriorStyles;
}

const NO_AWAY: ReadonlySet<VillageBuildingId> = new Set();
const BASIC_HOME_EXTERIOR: HouseExteriorStyles = { roof: "roof-basic", wall: "wall-basic", door: "door-basic" };


/** 건물·소품 모델과 광장 분수·가로등. 라룹이를 가리는 건물은 반투명하게 하고, 밤에는 창 불빛 판과 가로등 유리창을 켠다. 분수 물은 고리 클립으로 흐른다. */
export function VillageModel({ sim, daylight, pickTargets, preparation, villageData = DEFAULT_VILLAGE_DATA, awayHouses = NO_AWAY, residentDoors, suggestionBoard, homeExterior = BASIC_HOME_EXTERIOR }: VillageModelProps) {
  const baseScene = villageSceneOf(villageData);
  const { gltf, separateGltfs, fountainGltf, lampGltf } = useVillageModels(baseScene);
  const fountain = useMemo(() => measureVillageWork(preparation, "buildMs", () => buildVillageFountain(fountainGltf, baseScene.layout.fountain, baseScene.getTerrainHeight)), [preparation, fountainGltf, baseScene]);
  // 분수의 누르기 대상: 돌만(가속 판정). 물은 모양이 움직여 가속할 수 없다. 돌 모델에는 수조 안쪽 바닥이 없어 물을 누르면 광선이 땅에 닿는데,
  // 그 바닥 점이 분수 둘레 안이면 3D 화면이 분수를 누른 것으로 본다(lobby3d-canvas의 마을 판정)
  const fountainPick = useMemo(() => measureVillageWork(preparation, "buildMs", () => {
    const stone = fountain.meshes.filter((m) => !m.geometry.morphAttributes.position?.length);
    for (const m of stone) accelerateRaycast(m);
    return stone;
  }), [preparation, fountain]);
  // 가로등 넷: 인스턴스 메시 하나(모양·그림·재질 하나를 함께 쓴다). 마을을 나가면 가로등용 재질을 버린다
  const lamps = useMemo(() => measureVillageWork(preparation, "buildMs", () => buildVillageStreetlamps(lampGltf, baseScene.layout.lanterns, baseScene.getTerrainHeight)), [preparation, lampGltf, baseScene]);
  useEffect(() => () => lamps?.dispose(), [lamps]);
  // 이웃 집 앞 나무 표지판(저폴리 프로시저럴, 표지판마다 보이지 않는 누르기 상자). 마을을 나가거나 배치가 바뀌면 버린다
  const signposts = useMemo(() => buildVillageSignposts(baseScene.signs ?? [], baseScene.getTerrainHeight), [baseScene]);
  useEffect(() => () => signposts.dispose(), [signposts]);
  useEffect(() => freezeMatrices(signposts.group), [signposts]);
  // 밤 바닥 빛: 가로등 아래 빛 웅덩이·유리창 헤일로와 불 켜진 건물 문 앞·둘레 빛 번짐(인스턴스 메시 하나, 실제 광원 없음). 플레이어 랜턴·화덕이 바뀌면 빛만 다시 짓는다
  const propLights = villageData.enrichment?.lights;
  const nightLights = useMemo(
    () => buildVillageNightLights(villageNightLightSpots(lamps?.positions ?? [], lamps ? lamps.glassY : null, baseScene.buildings, baseScene.getTerrainHeight,
      propLights ?? [])),
    [lamps, baseScene, propLights]
  );
  useEffect(() => () => nightLights.dispose(), [nightLights]);
  // 시청 건의 게시판 단서: 누르기 상자·떠 있는 표시·노을/밤 빛(코드 도형, 새 GLB 없음). 마을을 나가면 버린다
  const board = useMemo(() => buildVillageSuggestionBoard(baseScene.layout.townHall.rect, baseScene.buildings.find(b => b.id === "townHall")?.baseY), [baseScene]);
  useEffect(() => () => board.dispose(), [board]);
  const boardCue = useRef(suggestionBoard);
  boardCue.current = suggestionBoard;
  // 물 흐름 믹서: 분수 하나에 하나. 마을을 나가면(이 부분이 빠지면) 멈추고 정리해, 다시 들어와도 하나만 돈다
  const fountainFlow = useRef<ReturnType<typeof startFountainFlow> | null>(null);
  useEffect(() => {
    const flow = startFountainFlow(fountain);
    fountainFlow.current = flow;
    return () => {
      flow.stop();
      if (fountainFlow.current === flow) fountainFlow.current = null;
    };
  }, [fountain]);
  const built = useMemo(() => measureVillageWork(preparation, "buildMs", () => {
    const template = villageGeometry(preparation, baseScene, gltf, separateGltfs).finish();
    const root = template.root.clone(true);
    // 건물마다: 메시들과 함께 쓰는 디더 남길 비율 유니폼, 감싸는 상자(아래에서 잰다)
    const buildings = new Map<VillageBuildingId, BuildingOcclusion>();
    const occlusionOf = (id: VillageBuildingId): BuildingOcclusion => {
      let entry = buildings.get(id);
      if (!entry) {
        entry = { meshes: [], uniform: occlusionFadeUniform(), box: { min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 } } };
        buildings.set(id, entry);
      }
      return entry;
    };
    const glows: THREE.Mesh[] = [];
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0, toneMapped: false, depthWrite: false });
    // 건물 안의 밤 불빛 판은 건물마다 재질을 하나씩 두어 그 건물과 함께 디더로 옅어진다
    const glowMats: THREE.MeshBasicMaterial[] = [glowMat];
    const glowByBuilding = new Map<VillageBuildingId, THREE.MeshBasicMaterial>();
    const glowOf = (o: THREE.Object3D): THREE.MeshBasicMaterial => {
      const id = buildingIdOf(o);
      if (!id) return glowMat;
      let material = glowByBuilding.get(id);
      if (!material) {
        material = enableOcclusionDither(glowMat.clone(), occlusionOf(id).uniform);
        owned.push(material);
        glowMats.push(material);
        glowByBuilding.set(id, material);
      }
      return material;
    };
    // 가게 통유리: 낮에는 옅은 하늘색으로 안이 비치고, 밤에는 따뜻한 안쪽 불빛 색으로 밝아진다.
    // 건물마다 하나씩 두어, 그 건물이 디더로 옅어질 때 유리도 같은 유니폼으로 옅어지게 한다(아래 glassOf)
    const glassBase = new THREE.MeshLambertMaterial({
      color: 0xdcefff,
      emissive: 0xffc878,
      emissiveIntensity: 0,
      transparent: true,
      opacity: GLASS_DAY_OPACITY,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const owned: { dispose(): void }[] = [glowMat, glassBase, ...template.merged];
    const glasses: { material: THREE.MeshLambertMaterial; building: VillageBuildingId | null }[] = [];
    const glassByBuilding = new Map<string, THREE.MeshLambertMaterial>();
    const glassOf = (group: string): THREE.MeshLambertMaterial => {
      const id = /^bld-([A-Za-z]+)/.exec(group)?.[1] ?? "";
      let material = glassByBuilding.get(id);
      if (!material) {
        material = glassBase.clone();
        if (id) enableOcclusionDither(material, occlusionOf(id as VillageBuildingId).uniform);
        owned.push(material);
        glassByBuilding.set(id, material);
        glasses.push({ material, building: id ? (id as VillageBuildingId) : null });
      }
      return material;
    };
    const pick: THREE.Object3D[] = [];
    const separateIds = new Set<string>(separateVillageBuildings(baseScene).map((b) => b.id));
    // 내 집 외관(지붕·외벽·문)을 칠할 재질: 증축한 집은 슬롯 재질, Lv.1 구운 집은 그림 색 다시 칠하기
    const homeExterior = emptyHomeExteriorTargets();
    const boxed = new Set<THREE.Object3D>();
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const name = groupOf(o);
      if (name.startsWith("glow")) {
        o.material = glowOf(o);
        if (buildingIdOf(o)) occlusionOf(buildingIdOf(o)!).meshes.push(o);
        o.raycast = () => {};
        glows.push(o);
        return;
      }
      if (name.startsWith("paths")) {
        // 옛 Kenney 길 조각은 그리지 않는다(길은 VillageNature가 둥글게 짓는다)
        o.visible = false;
        o.raycast = () => {};
        return;
      }
      const source = o.material as THREE.MeshStandardMaterial;
      if (/^glass/.test(source.name)) {
        // 유리는 건물 재질과 따로 그리고(라룹이를 가릴 때 옅어지는 건물 재질에 넣지 않는다) 누르기 대상에서 뺀다(건물 메시가 받는다)
        o.material = glassOf(name);
        o.raycast = () => {};
        if (/^bld-/.test(name)) occlusionOf(buildingIdOf(o)!).meshes.push(o);
        return;
      }
      const map = source.map;
      if (map) map.colorSpace = THREE.SRGBColorSpace;
      const material = new THREE.MeshLambertMaterial({ map, vertexColors: o.geometry.hasAttribute("color") });
      owned.push(material);
      o.material = material;
      if (name.startsWith("bld-")) {
        // 묶음 이름 bld-<id>(합친 메시는 bld-<id>-mesh)
        const id = /^bld-([A-Za-z]+)/.exec(name)![1] as VillageBuildingId;
        if (id === "home") {
          if (isHouseModelMaterial(source.name)) {
            // 증축한 집 모델은 그림 없이 재질 색(PBR 기본색)과 정점 명암으로 칠한다
            material.color.copy(source.color);
            const slot = houseSlotOfMaterial(source.name);
            if (slot) addHomeSlotMaterial(homeExterior, slot, material);
          } else if (!separateIds.has("home") && map) {
            // Lv.1 구운 집: 문짝(door-home 아래)은 문 색, 몸체는 지붕·외벽 색을 그림 색으로 가려 칠한다(디더보다 먼저 켠다)
            let inDoor = false;
            for (let n: THREE.Object3D | null = o; n && !inDoor; n = n.parent) inDoor = n.name === "door-home";
            enableBakedHomeRemap(homeExterior, material, inDoor ? ["door"] : ["roof", "wall"]);
          }
        }
        // 가리면 재질을 바꿔 끼우지 않고, 불투명 패스 그대로 스크린 도어 디더로 점을 버려 옅게 한다(건물 하나가 유니폼 하나를 함께 쓴다.
        // 셰이더는 처음부터 디더가 든 것 하나라 옅어질 때 다시 컴파일하지 않는다)
        const entry = occlusionOf(id);
        enableOcclusionDither(material, entry.uniform);
        entry.meshes.push(o);
        pick.push(o);
        if (separateIds.has(id)) boxed.add(o);
      } else if (name.startsWith("props")) {
        pick.push(o);
      } else {
        o.raycast = () => {};
      }
    });
    // 누르기 대상(건물·합친 소품)은 삼각형이 수천~1만 개라, 삼각형을 하나씩 보는 광선 판정이 휴대폰에서 한 번에 수십 ms 걸렸다.
    // 지을 때 한 번 가속 구조를 만들어 둔다(마을이 검게 가린 동안 짓는다). 맞는 결과는 같다
    // 따로 놓는 상세 건물(삼각형 수만 개)은 가속 구조 만들기도 오래 걸려 경계 상자 하나로 판정한다
    for (const o of pick) {
      if (!(o instanceof THREE.Mesh)) continue;
      if (boxed.has(o)) applyBoxRaycast(o);
      else accelerateRaycast(o);
    }
    // 건물 7채의 문(경첩 묶음). 들어가고 나올 때 돌린다. 처음에는 닫혀 있다
    const doors = collectVillageDoors(root);
    closeVillageDoors(doors);
    // 건물마다 가림 상자(평평한 세계 좌표): 가로·앞뒤는 벽이 든 땅(rect), 높이는 메시 꼭대기(지붕)까지다.
    // 처마 밑 빈 곳까지 넣으면 문 앞에 선 라룹이도 가린 것으로 보므로 처마는 넣지 않는다. 마을 모델은 원점에 그대로 놓인다
    root.updateWorldMatrix(true, true);
    const measure = new THREE.Box3();
    for (const [id, entry] of buildings) {
      measure.makeEmpty();
      for (const mesh of entry.meshes) measure.expandByObject(mesh);
      const lot = baseScene.buildings.find((b) => b.id === id);
      const [x0, z0, x1, z1] = lot ? lot.rect : [measure.min.x, measure.min.z, measure.max.x, measure.max.z];
      entry.box.min.x = x0;
      entry.box.min.z = z0;
      entry.box.max.x = x1;
      entry.box.max.z = z1;
      entry.box.min.y = 0;
      entry.box.max.y = measure.isEmpty() ? (lot?.height ?? 0) : Math.max(measure.max.y, 0);
    }
    // 불빛 재질·판이 어느 건물 것인지(산책으로 빈 집의 불을 끈다)
    const glowMatBuilding = new Map<THREE.MeshBasicMaterial, VillageBuildingId | null>([[glowMat, null]]);
    for (const [id, material] of glowByBuilding) glowMatBuilding.set(material, id);
    const glowBuilding = new Map<THREE.Mesh, VillageBuildingId | null>(glows.map((g) => [g, buildingIdOf(g)]));
    return { root, buildings, glows, glowMats, glasses, owned, pick, doors, glowMatBuilding, glowBuilding, homeExterior };
  }), [gltf, separateGltfs, baseScene, preparation]);
  // 내 집 외관 스타일: 지을 때와 바꿀 때 색 값만 바꾼다(셰이더·마을은 그대로)
  useEffect(() => applyHomeExterior(built.homeExterior, homeExterior), [built, homeExterior]);

  // 마을 모델은 움직이지 않는다: 위치 행렬을 한 번 계산해 두고 다시 계산하지 않는다(드나들 때 도는 문은 돌릴 때만 다시 계산한다, village-doors)
  useEffect(() => freezeMatrices(built.root), [built]);
  // 문의 세계 좌표(경첩 면·걸어 들어갈 깊이)를 시뮬레이션에 알린다. 마을을 떠나거나 다시 지으면 문을 모두 닫는다
  useEffect(() => {
    built.root.updateWorldMatrix(true, true);
    sim.doorFrames = { ...sim.doorFrames, ...measureDoorFrames(built.doors) };
    return () => closeVillageDoors(built.doors);
  }, [built, sim]);
  // 분수도 자리가 움직이지 않는다(물은 모프 영향값만 바뀌어 위치 행렬과 상관없다)
  useEffect(() => freezeMatrices(fountain.root), [fountain]);
  useEffect(() => (lamps ? freezeMatrices(lamps.mesh) : undefined), [lamps]);

  useEffect(() => {
    // 분수·가로등은 예전 마을 모델의 분수·가로등(소품 묶음)처럼 누르면 그 자리를 누른 곳으로 본다
    // 건의 게시판 누르기 상자는 시청 건물과 함께 맞으면 마을 판정이 게시판을 먼저 고른다(canvas/picking)
    pickTargets.current = [...signposts.pick, ...built.pick, ...fountainPick, ...(lamps ? [lamps.mesh] : []), board.hitbox];
    return () => {
      pickTargets.current = [];
    };
  }, [built, fountainPick, lamps, signposts, pickTargets, board]);
  useEffect(() => () => built.owned.forEach((m) => m.dispose()), [built]);
  // 누르기 판정 가속 구조는 마을을 나가도 버리지 않는다(모양에 붙은 채 남아, 다시 들어오거나 마을 배치가 바뀌어도 다시 만들지 않는다. raycast-acceleration 머리말)

  useFrame((state, delta) => {
    fountainFlow.current?.update(delta);
    // 건의 게시판 단서: 떠 있는 표시 흔들림·누른 뒤 튀어 오름·새 쪽지 점·노을/밤 빛(창 불빛과 같은 점등 세기)
    board.update(Date.now(), (state as { camera?: THREE.Camera } | undefined)?.camera, daylight.ceiling, boardCue.current, sim.reduceMotion);
    // 문 드나들기: 그 건물 문을 연출대로 돌리고(나머지 문은 닫는다), 라룹이가 문 안쪽에 있어도 그 건물은 옅게 하지 않는다(어두운 문틀 안으로 사라진다)
    poseVillageDoors(built.doors, sim.doorway, Date.now(), residentDoors);
    const door = sim.doorway?.building ?? null;
    // 가림 디더: 3D 화면이 이번 프레임 카메라로 고친 시점(occlusionView)에서, 카메라→라룹이 시선을 가리거나 렌즈 바로 앞을 덮는 건물을
    // 부드럽게(지수 보간) 옅게 하고 벗어나면 돌아온다(옅어지는 곳은 셰이더가 라룹이 둘레 시선 원뿔 안으로 줄인다). 마을 야외 일반 탐색이 아니면(대화·피팅·꾸미기) 모두 불투명으로 돌아온다
    // 라룹이(대화면 대화하는 사람들)보다 통째로 카메라 쪽에 놓여 화면 가운데 아래를 덮는 큰 건물은 원뿔 밖까지 건물 전체를 더 느리게 옅게 한다(buildingForegroundGoal)
    for (const [id, entry] of built.buildings) {
      const now = entry.uniform.value;
      const goal = id === door ? 1 : buildingOcclusionGoal(occlusionView, entry.box, now < 0.99);
      entry.uniform.value = stepOcclusionFade(now, goal, delta);
      const whole = entry.uniform.whole;
      const wholeGoal = id === door ? 1 : buildingForegroundGoal(occlusionView, entry.box, whole.value < 0.99);
      whole.value = stepOcclusionFade(whole.value, wholeGoal, delta, OCCLUSION_DITHER.foregroundRate);
    }
    // 밤 불빛: 천장 조명과 같은 때(새벽·어스름·밤) 켜진다. 켜고 끌 때는 천장 조명처럼 부드럽게
    for (const m of built.glowMats) m.opacity = 0.9 * villageWindowGlow(built.glowMatBuilding.get(m) ?? null, daylight.ceiling, awayHouses);
    // 가로등 유리창: 낮에는 빛나지 않아 유리 색 그대로, 해가 지면 발광 그림의 호박색이 서서히 드러난다
    lamps?.setGlow(daylight.ceiling);
    // 바닥 빛: 점등을 따르고, 낮에 날씨로 은은히 켜졌을 때는 은은하게. 눈·젖은 바닥에 맞춰 밝기를 고친다
    // (하늘빛·바닥 상태를 모르면 밤으로 보고 바닥은 그대로 둔다)
    if (daylight.target) nightLights.setSurface(daylightSurface(daylight.target));
    nightLights.setLevel(nightPoolLevel(daylight.ceiling, daylight.ambience?.stars ?? 1));
    // 유리: 하루의 때를 따른다(건물이 옅어질 때는 건물과 같은 디더 유니폼으로 함께 옅어진다)
    const glassOpacity = GLASS_DAY_OPACITY + (GLASS_NIGHT_OPACITY - GLASS_DAY_OPACITY) * daylight.ceiling;
    for (const { material, building } of built.glasses) {
      material.opacity = glassOpacity;
      material.emissiveIntensity = GLASS_NIGHT_GLOW * villageWindowGlow(building, daylight.ceiling, awayHouses);
    }
    for (const g of built.glows) g.visible = villageWindowGlow(built.glowBuilding.get(g) ?? null, daylight.ceiling, awayHouses) > 0.01;
  });

  return (
    <>
      {/* eslint-disable-next-line react/no-unknown-property */}
      <primitive object={built.root} />
      {/* eslint-disable-next-line react/no-unknown-property */}
      <primitive object={fountain.root} />
      {/* eslint-disable-next-line react/no-unknown-property */}
      {lamps ? <primitive object={lamps.mesh} /> : null}
      {/* eslint-disable-next-line react/no-unknown-property */}
      <primitive object={signposts.group} />
      {/* eslint-disable-next-line react/no-unknown-property */}
      <primitive object={nightLights.mesh} />
      {/* eslint-disable-next-line react/no-unknown-property */}
      <primitive object={board.root} />
    </>
  );
}

/** 같은 원본 도형 묶음·같은 행렬이면 합친 도형도 같다(마을 배치가 바뀌어 다시 지을 때 다시 합치지 않고, 그 도형에 붙은 판정 가속 구조도 이어 쓴다). */
const mergedCache = new WeakMap<THREE.BufferGeometry, Map<string, THREE.BufferGeometry | null>>();

function mergedPartsCached(list: THREE.Mesh[]): THREE.BufferGeometry | null {
  const key = list.map((m) => `${m.geometry.uuid}:${m.matrix.elements.join(",")}`).join("|");
  const bucket = mergedCache.get(list[0].geometry) ?? new Map<string, THREE.BufferGeometry | null>();
  mergedCache.set(list[0].geometry, bucket);
  if (bucket.has(key)) return bucket.get(key) ?? null;
  const merged = mergeParts(list.map((m) => m.geometry.clone().applyMatrix4(m.matrix)));
  bucket.set(key, merged);
  return merged;
}

/**
 * 도형 여럿을 하나로 합친다(속성 이름·칸 수가 모두 같고, 모두 번호 목록이 있거나 모두 없을 때만. 아니면 null).
 * 값은 정규화를 푼 실수로 옮긴다. three의 BufferGeometryUtils 대신 쓰는 것은, 몇몇 테스트가 three 예제 모듈을 가짜로 바꿔 두기 때문이다.
 */
function mergeParts(geos: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  const names = Object.keys(geos[0].attributes).sort();
  const indexed = geos[0].index !== null;
  for (const g of geos) {
    const own = Object.keys(g.attributes).sort();
    if (own.join() !== names.join() || (g.index !== null) !== indexed) return null;
    if (names.some((n) => g.getAttribute(n).itemSize !== geos[0].getAttribute(n).itemSize)) return null;
  }
  const merged = new THREE.BufferGeometry();
  const vertexCount = geos.reduce((sum, g) => sum + g.getAttribute("position").count, 0);
  for (const name of names) {
    const size = geos[0].getAttribute(name).itemSize;
    const out = new Float32Array(vertexCount * size);
    let at = 0;
    for (const g of geos) {
      const a = g.getAttribute(name);
      for (let i = 0; i < a.count; i += 1) for (let k = 0; k < size; k += 1) out[at++] = a.getComponent(i, k);
    }
    merged.setAttribute(name, new THREE.BufferAttribute(out, size));
  }
  if (indexed) {
    const indexCount = geos.reduce((sum, g) => sum + g.index!.count, 0);
    const out = new Uint32Array(indexCount);
    let at = 0;
    let base = 0;
    for (const g of geos) {
      for (let i = 0; i < g.index!.count; i += 1) out[at++] = g.index!.getX(i) + base;
      base += g.getAttribute("position").count;
    }
    merged.setIndex(new THREE.BufferAttribute(out, 1));
  }
  for (const g of geos) g.dispose();
  return merged;
}

/**
 * 마을 나무: 새 나무 모델(tree-models)로 마을 안과 섬 바깥 풀밭(LOD1)을 심는다. 종류·단계·부품(잎·줄기)마다 인스턴스 메시 하나.
 * 잎은 그 계절 그림 칸을 그리고 겨울에는 A 잎만 숨긴다(Pine 잎은 눈 덮인 칸, 줄기는 눈 칸). 시야에 드는 그루만 그리고(InstanceCulling), 위치 행렬은 얼린다.
 * 누르기 대상이 아니고 걷기를 막지 않는다. 모델을 못 불러오면 나무만 빠진다(VillageTreesErrorBoundary).
 */
function VillageTrees({ daylight, villageData, preparation }: VillageNatureProps & { villageData: VillageData }) {
  const gltfs = useLoader(GLTFLoader, treeModelAssets()) as GLTF[];
  const built = useMemo(() => measureVillageWork(preparation, "buildMs", () => {
    const kit = buildTreeKit(gltfs);
    // 카메라→라룹이 좁은 시선 원뿔에 든 잎·줄기 점만 디더로 옅게 한다(마을 나무 재질만. 창밖 나무는 따로 지은 재질이라 그대로다).
    // 인스턴스 메시 그대로 조각 셰이더가 정하므로 그리는 횟수가 늘지 않는다
    for (const part of kit.parts) {
      enableOcclusionCapsule(part.foliage.material);
      enableOcclusionCapsule(part.wood.material);
    }
    const root = new THREE.Group();
    root.name = "village-trees";
    const spots = villageTreeSpots(villageData);
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const shade = new THREE.Color();
    const bareFoliage: THREE.InstancedMesh[] = [];
    const evergreenFoliage: THREE.InstancedMesh[] = [];
    const wood: THREE.InstancedMesh[] = [];
    for (const part of kit.parts) {
      const mine = spots.filter((spot) => spot.species === part.species && spot.lod === part.lod);
      if (mine.length === 0) continue;
      for (const which of ["foliage", "wood"] as const) {
        const { geometry, material } = part[which];
        const mesh = new THREE.InstancedMesh(geometry, material, mine.length);
        mesh.name = `tree-${part.species}-lod${part.lod}-${which}`;
        mine.forEach((spot, i) => {
          turn.setFromAxisAngle(up, spot.turn);
          matrix.compose(new THREE.Vector3(spot.x, villageData.getTerrainHeight(spot.x, spot.z), spot.z), turn, new THREE.Vector3(spot.scale, spot.scale, spot.scale));
          mesh.setMatrixAt(i, matrix);
          // 잎은 그루마다 밝기를 조금씩 곱한다(시야 고르기가 이 색을 들고 다닌다)
          if (which === "foliage") mesh.setColorAt(i, shade.setScalar(spot.shade));
        });
        mesh.instanceMatrix.needsUpdate = true;
        mesh.raycast = () => {};
        root.add(mesh);
        if (which === "wood") wood.push(mesh);
        else (dropsLeavesInWinter(part.species) ? bareFoliage : evergreenFoliage).push(mesh);
      }
    }
    // 겨울에 지는 잎(A), 늘 푸른 잎(Pine), 줄기를 따로 고른다: 겨울에는 A 잎 묶음 전체를 숨긴다(빈 칸을 그리는 비용도 들지 않게)
    const bareFoliageCulling = new InstanceCulling(bareFoliage);
    const cullings = [bareFoliageCulling, new InstanceCulling(evergreenFoliage), new InstanceCulling(wood)];
    return { kit, root, bareFoliageCulling, cullings, surface: { shown: null as string | null } };
  }), [preparation, gltfs, villageData]);

  useEffect(() => () => {
    for (const child of built.root.children) {
      if (child instanceof THREE.InstancedMesh) child.dispose();
    }
    built.kit.dispose();
  }, [built]);
  // 나무는 움직이지 않는다(인스턴스 행렬은 따로): 위치 행렬을 한 번 계산해 두고 다시 계산하지 않는다
  useEffect(() => freezeMatrices(built.root), [built]);

  // 시야 밖이라 숨긴 메시도 첫 프레임에 셰이더를 미리 준비한다(처음 시야에 들 때 끊기지 않게)
  const warmed = useRef<unknown>(null);
  useFrame((state) => {
    const frame = state as { gl?: THREE.WebGLRenderer; camera?: THREE.Camera; scene?: THREE.Scene } | undefined;
    if (warmed.current !== built) {
      warmed.current = built;
      const { gl, camera, scene } = frame ?? {};
      if (gl && camera && scene && typeof gl.compile === "function") {
        const warm = new THREE.Scene();
        for (const standIn of built.cullings.flatMap((culling) => culling.warmUpStandIns())) warm.add(standIn);
        try {
          measureVillageWork(preparation, "warmUpMs", () => gl.compile(warm, camera, scene));
        } catch (error) {
          console.warn("[lobby3d] 나무 재질을 미리 컴파일하지 못했습니다", error);
        }
      }
    }
    const surface = daylightSurface(daylight.target);
    const key = surfaceKey(surface);
    if (built.surface.shown !== key) {
      built.surface.shown = key;
      // 설경은 눈 칸, 눈 없는 초겨울은 잎 진 A와 차분한 Pine, 젖은 날은 깊은 톤(재질 색만 바꾼다)
      built.kit.setSurface(surface);
      built.bareFoliageCulling.setHidden(leavesFallen(surface));
    }
    for (const culling of built.cullings) culling.update(frame?.camera);
  });

  // eslint-disable-next-line react/no-unknown-property
  return <primitive object={built.root} />;
}

/** 나무 모델을 불러오지 못하면 나무만 빼고 그린다(풀밭·길·마을은 그대로). 오류는 개발 콘솔에 남긴다. */
class VillageTreesErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.warn("[lobby3d] 마을 나무 모델을 불러오지 못했습니다", error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** 마을 모델을 불러오지 못하면 풀밭·나무·하늘만 보이게 한다. 오류는 개발 콘솔에 남긴다. */
export class VillageModelErrorBoundary extends Component<{ children: ReactNode; onFailed?: () => void }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.warn("[lobby3d] 마을 모델을 불러오지 못했습니다", error);
    // 읽기 캐시에 남은 오류를 지운다(다음에 '나가기'를 누르면 다시 읽는다)
    retryVillageModelParts();
    this.props.onFailed?.();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
