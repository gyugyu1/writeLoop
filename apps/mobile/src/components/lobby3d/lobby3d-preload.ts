import "@/lib/lobby3d/hermes-polyfills";
import "@/lib/lobby3d/model-file-loader";
import { removeOldEmbeddedImageFiles } from "@/lib/lobby3d/texture-file-loader";
import { useLoader } from "@react-three/fiber/native";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { bundledFurnitureModels } from "@/lib/lobby3d/furniture-files";
import { villageFlowersAsset, villageGroundTextureAssets } from "./village-ground-assets";
import { treeModelAssets } from "./tree-models";
import { villageFountainAsset } from "./village-fountain";
import { villageStreetlampAsset } from "./village-streetlamp";
import { separateVillageBuildingAssets } from "./village-buildings";

// 로비의 3D 모델(방 껍데기, 메인 플레이어, 앱에 든 처음 방 가구 일곱)을 앱이 시작되면 미리 읽어 둔다. 읽어 푸는 데 몇 초가 걸린다.
// 이 파일들은 계정·배치와 상관없이 같다(서버에서 받는 가구는 로비가 필요할 때 읽는다). 방을 짓고 그리는 것은 로비가 배치를 정한 뒤에 한다.
// 로비의 각 부분(lobby3d-room, lobby3d-character, lobby3d-furniture)이 useLoader로 읽는 파일과 같아야 같은 것을 함께 쓴다.

/* eslint-disable @typescript-eslint/no-require-imports */
const LOBBY_MODEL_ASSETS = [
  require("../../../assets/models/lobby-room.glb"),
  // 메인 플레이어(사람형). 라룹이 writeloop.glb와 라룹이 고글은 플레이어가 쓰지 않아 미리 읽지 않는다
  require("../../../assets/models/player-human.glb")
] as string[];
// 바깥 마을 모델. 방에서 '나가기'를 누르기 전에 읽어 두어 마을이 바로 뜨게 한다(lobby3d-village가 같은 파일을 읽는다)
const VILLAGE_MODEL_ASSET = require("../../../assets/models/lobby-village.glb") as string;
/* eslint-enable @typescript-eslint/no-require-imports */

let oldImagesCleaned = false;
let villagePreloaded = false;
let villagePreloadTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * 방 모델은 바로 읽고, 시작 시 부하를 줄이기 위해 마을 모델과 텍스처는 500ms 뒤에 읽는다.
 */
export function preloadLobbyModels(): void {
  // 예전 방식으로 캐시에 쌓인 모델 안 그림 파일을 한 번 치운다(지금은 그림 내용 이름으로 한 파일만 둔다. 기다리지 않는다)
  if (!oldImagesCleaned) {
    oldImagesCleaned = true;
    void removeOldEmbeddedImageFiles();
  }
  for (const asset of LOBBY_MODEL_ASSETS) {
    useLoader.preload(GLTFLoader, asset);
  }
  // 앱에 든 처음 방 가구 일곱은 로비 가구(lobby3d-furniture)가 읽는 것과 같은 목록 하나로 읽는다(같은 목록이어야 같은 것을 함께 쓴다)
  useLoader.preload(GLTFLoader, bundledFurnitureModels() as unknown as string[]);

  if (!villagePreloaded && villagePreloadTimer === undefined) {
    villagePreloadTimer = setTimeout(preloadVillageModels, 500);
  }
}

export function preloadVillageModels(): void {
  if (villagePreloaded) {
    return;
  }
  villagePreloaded = true;
  if (villagePreloadTimer !== undefined) {
    clearTimeout(villagePreloadTimer);
    villagePreloadTimer = undefined;
  }

  useLoader.preload(GLTFLoader, VILLAGE_MODEL_ASSET);
  // 광장 분수 모델(마을 모델과 따로 읽는다. lobby3d-village가 같은 파일을 읽는다)
  useLoader.preload(GLTFLoader, villageFountainAsset());
  // 광장 가로등 모델(마을 모델과 따로 읽는다. lobby3d-village가 같은 파일을 읽는다)
  useLoader.preload(GLTFLoader, villageStreetlampAsset());
  // 미용실·메이크업 숍과 이웃집 외관을 같은 배치 순서로 미리 읽는다.
  // 마을이 읽는 것과 같은 배열로 미리 읽는다(react-three-fiber 캐시 키가 같아야 마을에 들어갈 때 다시 읽지 않는다)
  useLoader.preload(GLTFLoader, separateVillageBuildingAssets());
  // 마을 땅 꾸밈의 그림 여덟 장과 꽃 모델도 읽어 둔다. 마을에 나가는 순간 읽기 시작하면 3D 화면이 읽기를 기다렸다가 크게 다시 그리고,
  // 땅 무늬·흩뿌림·꽃이 몇 초 늦게 뜬다(땅 꾸밈이 같은 목록을 읽는다)
  useLoader.preload(THREE.TextureLoader, villageGroundTextureAssets());
  useLoader.preload(GLTFLoader, villageFlowersAsset());
  // 나무 모델 여섯(마을 나무와 방 창밖 나무가 같은 목록을 읽는다). 목록을 만들지 못해도 앱 시작은 이어진다(그때는 마을·창밖에서 나무만 빠진다)
  try {
    useLoader.preload(GLTFLoader, treeModelAssets());
  } catch (error) {
    console.warn("[lobby3d] 나무 모델을 미리 읽지 못했습니다", error);
  }
}
