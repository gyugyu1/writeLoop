import { useLoader } from "@react-three/fiber/native";
import { useRef } from "react";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { HOME_UPGRADE_WALK_IN_DEPTH } from "@/lib/lobby3d/engine/doorway";
import { villageWork } from "@/lib/lobby3d/village-work";
import { DEFAULT_VILLAGE_DATA, HOME_UPGRADE_ORIGIN, isUpgradedHomeLevel, type VillageBuilding, type VillageBuildingId, type VillageData } from "@/lib/lobby3d/village";

// 마을 모델 파일(lobby-village.glb)에 굽지 않고 따로 놓는 건물(미용실·메이크업 숍, 2026-12-01. 이웃집 다섯 채 포함, 마을 시청 2026-12-05).
// 마을 시청(town-hall.glb)은 바닥 둘레(벽·처마 1/4 높이 아래) 가로 10.55칸이 땅 가로와 같아 원래 크기 그대로 놓이고, 정면 계단 끝이 땅 앞(z1)에 온다.
// 시청의 양개문(door-townHall-left·right, 경첩 묶음)은 2단계 실내 입장 때 열 수 있게 원본 그대로 둔다(문 노드 규칙 door-<id>와 달라 드나들기 연출이 돌리지 않는다).
// 나중에 사람마다 마을 배치를 다르게 하려고 건물을 따로 둔다. 배치 파일(village-layout.json)의 땅(rect)에 맞춰 앱이 놓고,
// 묶음 이름을 마을 모델과 같은 bld-<id>로 두어 마을 그리기가 같은 방식(라룹이를 가리면 반투명, 유리, 밤 창 불빛, 누르기)으로 다룬다.
// 모델은 glTF 방향(+Y 위, 문이 +Z)이고, 안의 메시는 밤 불빛 판(이름 glow-…), 유리(재질 glass), 몸체다.
// 브루노의 인테리어 공방(interior-shop.glb, 2026-12-06)도 따로 놓는다.
// 내 집을 증축하면(Lv.2~4, 인테리어 공방) 마을 모델에 구운 집(bld-home) 대신 그 단계의 집 모델(player-house-lv2~4.glb)을 따로 놓는다.
// 증축한 집 모델은 이미 마을 크기라 배율 1로, 원점을 구운 집 외곽 가운데(HOME_UPGRADE_ORIGIN, 시드 마을의 땅 평행이동을 그대로 따른다)에 둔다.

/** 따로 놓는 건물과 그 모델 파일(번들에 든다). */
const SEPARATE_MODELS: Partial<Record<VillageBuildingId, () => string>> = {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  hairSalon: () => require("../../../assets/models/village-buildings/hair-salon.glb") as string,
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  makeupShop: () => require("../../../assets/models/village-buildings/makeup-shop.glb") as string,
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  oliverHouse: () => require("../../../assets/models/village-buildings/oliver-house.glb") as string,
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  hazelHouse: () => require("../../../assets/models/village-buildings/hazel-house.glb") as string,
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  miloHouse: () => require("../../../assets/models/village-buildings/milo-house.glb") as string,
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  lunaHouse: () => require("../../../assets/models/village-buildings/luna-house.glb") as string,
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  kyleHouse: () => require("../../../assets/models/village-buildings/kyle-house.glb") as string,
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  townHall: () => require("../../../assets/models/village-buildings/town-hall.glb") as string,
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  interiorShop: () => require("../../../assets/models/village-buildings/interior-shop.glb") as string
};

/** 증축한 내 집 모델(완공 단계 2~4). Lv.1은 마을 모델에 구운 집이다. */
const HOME_UPGRADE_MODELS: Record<2 | 3 | 4, () => string> = {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  2: () => require("../../../assets/models/village-buildings/player-house-lv2.glb") as string,
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  3: () => require("../../../assets/models/village-buildings/player-house-lv3.glb") as string,
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  4: () => require("../../../assets/models/village-buildings/player-house-lv4.glb") as string
};

type SeparateData = Pick<VillageData, "buildings"> & { homeLevel?: number };

/** 그 마을에서 내 집을 따로 놓는 모델로 그리는지(증축한 집). */
function upgradedHome(data: SeparateData): 2 | 3 | 4 | null {
  return isUpgradedHomeLevel(data.homeLevel) ? data.homeLevel : null;
}

/** 따로 놓는 건물(배치 파일 차례). 증축한 집이면 내 집도 든다. */
export function separateVillageBuildings(data: SeparateData = DEFAULT_VILLAGE_DATA): VillageBuilding[] {
  const home = upgradedHome(data);
  return data.buildings.filter((b) => SEPARATE_MODELS[b.id] !== undefined || (b.id === "home" && home !== null));
}

/** 따로 놓는 건물의 모델 파일(separateVillageBuildings 차례). */
export function separateVillageBuildingAssets(data: SeparateData = DEFAULT_VILLAGE_DATA): string[] {
  const home = upgradedHome(data);
  return separateVillageBuildings(data).map((b) => (b.id === "home" && home !== null ? HOME_UPGRADE_MODELS[home]() : SEPARATE_MODELS[b.id]!()));
}

/**
 * 증축한 집 모델을 내 집 땅에 놓은 묶음(bld-home). 배율 1, 원점은 땅 왼쪽 끝·뒤에서 HOME_UPGRADE_ORIGIN만큼(구운 집 외곽 가운데)이다.
 * 문 노드(door-home)에는 걸어 들어갈 깊이(door-manifest.json walkInDepth)를 적어 둔다(village-doors가 읽는다).
 */
export function placeHomeUpgrade(scene: THREE.Object3D, building: Pick<VillageBuilding, "rect" | "baseY">): THREE.Group {
  const [x0, z0] = building.rect;
  const group = new THREE.Group();
  group.name = "bld-home";
  group.add(scene);
  group.position.set(x0 + HOME_UPGRADE_ORIGIN.x, building.baseY ?? 0, z0 + HOME_UPGRADE_ORIGIN.z);
  const door = scene.getObjectByName("door-home");
  if (door) door.userData.walkInDepth = HOME_UPGRADE_WALK_IN_DEPTH;
  return group;
}

/** 건물 모델마다 한 번만 재는 값: 벽 둘레(바닥에서 높이 1/4 아래 꼭짓점)의 가로 끝 둘과 앞면(+Z 끝). 모델 안쪽 좌표라 땅(rect)이 달라져도 그대로 쓴다. */
export interface SeparateModelMetrics {
  wx0: number;
  wx1: number;
  wfront: number;
}

/** 모델 장면(원본)마다 잰 값. 마을 배치가 바뀌어 건물을 다시 놓을 때 9만 개가 넘는 꼭짓점을 다시 돌지 않는다. */
const metricsCache = new WeakMap<THREE.Object3D, ReturnType<typeof villageWork<SeparateModelMetrics>>>();

/** 모델의 벽 둘레를 잰다(꼭짓점을 한 번만 세계 좌표로 옮긴다). 유휴 작업과 진입 경로가 중간 측정값을 공유한다. */
function* measureModel(scene: THREE.Object3D): Generator<void, SeparateModelMetrics> {
  scene.updateWorldMatrix(true, true);
  const v = new THREE.Vector3();
  // 꼭짓점을 세계 좌표로 한 번만 옮겨 담아 두고(높이 최댓값도 함께), 높이 1/4 아래만 따로 훑는다(행렬 곱을 두 번 하지 않는다)
  const chunks: Float64Array[] = [];
  let top = -Infinity;
  const meshes: THREE.Mesh[] = [];
  scene.traverse((o) => { if (o instanceof THREE.Mesh) meshes.push(o); });
  for (const o of meshes) {
    const position = o.geometry.getAttribute("position");
    const out = new Float64Array(position.count * 3);
    for (let i = 0; i < position.count; i += 1) {
      if (i > 0 && i % 2048 === 0) yield;
      v.fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld);
      out[i * 3] = v.x;
      out[i * 3 + 1] = v.y;
      out[i * 3 + 2] = v.z;
      if (v.y > top) top = v.y;
    }
    chunks.push(out);
    yield;
  }
  let wx0 = Infinity;
  let wx1 = -Infinity;
  let wfront = -Infinity;
  const limit = top / 4;
  for (const out of chunks) {
    for (let i = 0; i < out.length; i += 3) {
      if (i > 0 && i % 6144 === 0) yield;
      if (out[i + 1] >= limit) continue;
      if (out[i] < wx0) wx0 = out[i];
      if (out[i] > wx1) wx1 = out[i];
      if (out[i + 2] > wfront) wfront = out[i + 2];
    }
  }
  return { wx0, wx1, wfront };
}

export function measureSeparateModel(scene: THREE.Object3D): SeparateModelMetrics {
  return villageWork(() => measureModel(scene)).finish();
}

/**
 * 건물 모델을 땅에 맞춰 놓은 묶음(bld-<id>)을 만든다. 마을 모델 스크립트(build-village.py의 place_model)와 같은 방식이다:
 * 벽 둘레(바닥에서 높이 1/4 아래 꼭짓점)의 가로를 땅 가로에 맞춰 고르게 키우고, 벽 가로 가운데를 땅 가운데에, 벽 앞면(+Z 끝)을 땅 앞(z1)에 둔다.
 * 처마는 땅 밖으로 조금 나온다. scene은 복제해서 넘긴다(재질을 바꿔 끼운다). metrics는 같은 모델에서 이미 잰 값(없으면 지금 잰다).
 */
export function placeSeparateBuilding(scene: THREE.Object3D, building: VillageBuilding, metrics: SeparateModelMetrics = measureSeparateModel(scene)): THREE.Group {
  const [x0, , x1, z1] = building.rect;
  const { wx0, wx1, wfront } = metrics;
  const k = (x1 - x0) / (wx1 - wx0);
  const group = new THREE.Group();
  group.name = `bld-${building.id}`;
  group.add(scene);
  group.scale.setScalar(k);
  group.position.set((x0 + x1) / 2 - ((wx0 + wx1) / 2) * k, building.baseY ?? 0, z1 - wfront * k);
  return group;
}

export function separateModelWork(source: THREE.Object3D) {
  let metrics = metricsCache.get(source);
  if (!metrics) {
    metrics = villageWork(() => measureModel(source));
    metricsCache.set(source, metrics);
  }
  return metrics;
}

/** 따로 놓는 건물 모델들을 놓은 묶음들(모델 차례는 separateVillageBuildings와 같다). 모델마다 벽 둘레는 한 번만 잰다. 증축한 집은 배율 1로 놓는다. */
export function buildSeparateBuildings(gltfs: readonly GLTF[], data: SeparateData = DEFAULT_VILLAGE_DATA): THREE.Group[] {
  return separateVillageBuildings(data).map((building, i) => {
    const source = gltfs[i].scene;
    if (building.id === "home") return placeHomeUpgrade(source.clone(true), building);
    return placeSeparateBuilding(source.clone(true), building, separateModelWork(source).finish());
  });
}

/**
 * 따로 놓는 건물 모델들을 읽는다(다 읽을 때까지 Suspense가 기다린다). 읽은 모델이 같으면 같은 배열을 돌려준다
 * (마을 모델을 다시 만들지 않게: 마을 그리기가 이 배열로 useMemo한다). 테스트는 이 모듈을 "따로 놓는 건물 없음"으로 깐다(tests/setup/village-buildings.js).
 */
export function useSeparateBuildingGltfs(data: SeparateData = DEFAULT_VILLAGE_DATA): readonly GLTF[] {
  const list = useLoader(GLTFLoader, separateVillageBuildingAssets(data)) as GLTF[];
  const kept = useRef<readonly GLTF[]>(list);
  if (list.length !== kept.current.length || list.some((g, i) => g !== kept.current[i])) kept.current = list;
  return kept.current;
}
