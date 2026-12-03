import { useLoader } from "@react-three/fiber/native";
import { useRef } from "react";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DEFAULT_VILLAGE_DATA, type VillageBuilding, type VillageBuildingId } from "@/lib/lobby3d/village";

// 마을 모델 파일(lobby-village.glb)에 굽지 않고 따로 놓는 건물(미용실·메이크업 숍, 2026-12-01).
// 나중에 사람마다 마을 배치를 다르게 하려고 건물을 따로 둔다. 배치 파일(village-layout.json)의 땅(rect)에 맞춰 앱이 놓고,
// 묶음 이름을 마을 모델과 같은 bld-<id>로 두어 마을 그리기가 같은 방식(라룹이를 가리면 반투명, 유리, 밤 창 불빛, 누르기)으로 다룬다.
// 모델은 glTF 방향(+Y 위, 문이 +Z)이고, 안의 메시는 밤 불빛 판(이름 glow-…), 유리(재질 glass), 몸체다.

/** 따로 놓는 건물과 그 모델 파일(번들에 든다). */
const SEPARATE_MODELS: Partial<Record<VillageBuildingId, () => string>> = {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  hairSalon: () => require("../../../assets/models/village-buildings/hair-salon.glb") as string,
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  makeupShop: () => require("../../../assets/models/village-buildings/makeup-shop.glb") as string,
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  oliverHouse: () => require("../../../assets/models/village-buildings/oliver-house.glb") as string,
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  hazelHouse: () => require("../../../assets/models/village-buildings/hazel-house.glb") as string
};

/** 따로 놓는 건물(배치 파일 차례). */
export function separateVillageBuildings(data = DEFAULT_VILLAGE_DATA): VillageBuilding[] {
  return data.buildings.filter((b) => SEPARATE_MODELS[b.id] !== undefined);
}

/** 따로 놓는 건물의 모델 파일(separateVillageBuildings 차례). */
export function separateVillageBuildingAssets(): string[] {
  return separateVillageBuildings().map((b) => SEPARATE_MODELS[b.id]!());
}

/**
 * 건물 모델을 땅에 맞춰 놓은 묶음(bld-<id>)을 만든다. 마을 모델 스크립트(build-village.py의 place_model)와 같은 방식이다:
 * 벽 둘레(바닥에서 높이 1/4 아래 꼭짓점)의 가로를 땅 가로에 맞춰 고르게 키우고, 벽 가로 가운데를 땅 가운데에, 벽 앞면(+Z 끝)을 땅 앞(z1)에 둔다.
 * 처마는 땅 밖으로 조금 나온다. scene은 복제해서 넘긴다(재질을 바꿔 끼운다).
 */
export function placeSeparateBuilding(scene: THREE.Object3D, building: VillageBuilding): THREE.Group {
  const [x0, , x1, z1] = building.rect;
  scene.updateWorldMatrix(true, true);
  // 정점 수만큼 벡터를 보관하지 않고 높이와 하부 벽 경계를 두 번에 나누어 잰다.
  const top = new THREE.Box3().setFromObject(scene, true).max.y;
  const wall = new THREE.Box3();
  const v = new THREE.Vector3();
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const position = o.geometry.getAttribute("position");
    for (let i = 0; i < position.count; i += 1) {
      v.fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld);
      if (v.y < top / 4) wall.expandByPoint(v);
    }
  });
  const wx0 = wall.min.x;
  const wx1 = wall.max.x;
  const wfront = wall.max.z;
  const k = (x1 - x0) / (wx1 - wx0);
  const group = new THREE.Group();
  group.name = `bld-${building.id}`;
  group.add(scene);
  group.scale.setScalar(k);
  group.position.set((x0 + x1) / 2 - ((wx0 + wx1) / 2) * k, 0, z1 - wfront * k);
  return group;
}

/** 따로 놓는 건물 모델들을 놓은 묶음들(모델 차례는 separateVillageBuildings와 같다). */
export function buildSeparateBuildings(gltfs: readonly GLTF[], data = DEFAULT_VILLAGE_DATA): THREE.Group[] {
  return separateVillageBuildings().map((asset, i) => {
    const building = data.buildings.find((b) => b.id === asset.id)!;
    return placeSeparateBuilding(gltfs[i].scene.clone(true), building);
  });
}

/**
 * 따로 놓는 건물 모델들을 읽는다(다 읽을 때까지 Suspense가 기다린다). 읽은 모델이 같으면 같은 배열을 돌려준다
 * (마을 모델을 다시 만들지 않게: 마을 그리기가 이 배열로 useMemo한다). 테스트는 이 모듈을 "따로 놓는 건물 없음"으로 깐다(tests/setup/village-buildings.js).
 */
export function useSeparateBuildingGltfs(): readonly GLTF[] {
  const list = useLoader(GLTFLoader, separateVillageBuildingAssets()) as GLTF[];
  const kept = useRef<readonly GLTF[]>(list);
  if (list.length !== kept.current.length || list.some((g, i) => g !== kept.current[i])) kept.current = list;
  return kept.current;
}
