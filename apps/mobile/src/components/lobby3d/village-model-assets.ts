import { useLoader } from "@react-three/fiber/native";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { villageFountainAsset } from "./village-fountain";
import { villageStreetlampAsset } from "./village-streetlamp";
import { separateVillageBuildingAssets } from "./village-buildings";

// eslint-disable-next-line @typescript-eslint/no-require-imports
export const VILLAGE_MODEL_ASSET = require("../../../assets/models/lobby-village.glb") as string;
let started = false;

/** 첫 useLoader가 suspend하기 전에 각각의 기존 캐시 키로 로드를 모두 시작한다. */
export function preloadVillageModelParts() {
  if (started || !useLoader.preload) return;
  useLoader.preload(GLTFLoader, VILLAGE_MODEL_ASSET);
  // 광장 분수 모델(마을 모델과 따로 읽는다. lobby3d-village가 같은 파일을 읽는다)
  useLoader.preload(GLTFLoader, villageFountainAsset());
  // 광장 가로등 모델(마을 모델과 따로 읽는다. lobby3d-village가 같은 파일을 읽는다)
  useLoader.preload(GLTFLoader, villageStreetlampAsset());
  // 미용실·메이크업 숍과 이웃집 외관을 같은 배치 순서로 미리 읽는다.
  // 마을이 읽는 것과 같은 배열로 미리 읽는다(react-three-fiber 캐시 키가 같아야 마을에 들어갈 때 다시 읽지 않는다)
  useLoader.preload(GLTFLoader, separateVillageBuildingAssets());
  started = true;
}

export function retryVillageModelParts() {
  started = false;
  useLoader.clear(GLTFLoader, VILLAGE_MODEL_ASSET);
  useLoader.clear(GLTFLoader, separateVillageBuildingAssets());
  useLoader.clear(GLTFLoader, villageFountainAsset());
  useLoader.clear(GLTFLoader, villageStreetlampAsset());
}
