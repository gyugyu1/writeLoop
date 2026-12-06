// 마을의 내 집 증축(Lv.2~4)과 외관 리모델링(인테리어 공방, 2026-12-06).
// - 증축한 집은 구운 Lv.1 집(bld-home) 대신 따로 놓는 모델(player-house-lv2~4.glb)이고, 배율 1로 원점을 구운 집 외곽 가운데(땅 평행이동 그대로)에 둔다.
// - 집 문 앞 장소는 그 모델의 문 가운데로 옮기고, 문 노드(door-home)의 걸어 들어갈 깊이(1.25)를 문 틀 재기가 쓴다. 연출이 끝나면 문이 닫힌다.
// - 외관 스타일: 증축한 집은 mat-house-roof·wall·door 슬롯 색을 바꾸고(청록 탑 등 다른 슬롯은 그대로), Lv.1 집은 그림 색 다시 칠하기 유니폼을 켠다.
import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { buildSeparateBuildings, placeHomeUpgrade, separateVillageBuildings } from "@/components/lobby3d/village-buildings";
import { closeVillageDoors, collectVillageDoors, measureDoorFrames, poseVillageDoors } from "@/components/lobby3d/village-doors";
import {
  addHomeSlotMaterial, applyHomeExterior, emptyHomeExteriorTargets, enableBakedHomeRemap, houseSlotOfMaterial, isHouseModelMaterial
} from "@/components/lobby3d/village-home-style";
import { DOOR_OPEN_ANGLE, DOOR_WALK_IN_DEPTH, type DoorwayMotion } from "@/lib/lobby3d/engine";
import { HOME_UPGRADE_WALK_IN_DEPTH } from "@/lib/lobby3d/engine/doorway";
import { houseExteriorColor } from "@/lib/house-upgrade";
import { DEFAULT_VILLAGE_DATA, DEFAULT_VILLAGE_LAYOUT, HOME_UPGRADE_DOOR_X, HOME_UPGRADE_ORIGIN, buildVillageData, homeDoorX } from "@/lib/lobby3d/village";
import { findPath, isFree } from "@/lib/lobby3d/engine";

jest.unmock("@/components/lobby3d/village-buildings");
jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});
jest.mock("three/examples/jsm/loaders/GLTFLoader.js", () => ({ GLTFLoader: class {} }));
jest.mock("@react-three/fiber/native", () => ({ useLoader: jest.fn() }));

const home = DEFAULT_VILLAGE_LAYOUT.buildings.find((b) => b.id === "home")!;

/** 증축한 집 모델 흉내: 경첩 노드 door-home(경첩 자리)과 문짝. */
function fakeHouse(hinge: [number, number, number]): THREE.Object3D {
  const scene = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(4, 3, 3));
  const door = new THREE.Group();
  door.name = "door-home";
  door.position.set(...hinge);
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.86, 1.6, 0.06).translate(0.43, 0.8, 0));
  door.add(leaf);
  scene.add(body, door);
  return scene;
}

describe("증축한 집의 마을 데이터", () => {
  it.each([2, 3, 4] as const)("Lv.%i 집 문 앞은 그 모델의 문 가운데(원점 + doorCenterX)로 옮기고, 집 앞에서 마을 장소에 걸어갈 수 있다", (level) => {
    const data = buildVillageData(DEFAULT_VILLAGE_LAYOUT, { homeLevel: level });
    const doorX = home.rect[0] + HOME_UPGRADE_ORIGIN.x + HOME_UPGRADE_DOOR_X[level];
    expect(data.homeLevel).toBe(level);
    expect(homeDoorX(home, level)).toBeCloseTo(doorX, 9);
    expect(data.places.home.approach).toEqual([{ x: doorX, z: home.rect[3] + 0.9 }]);
    expect(data.start).toMatchObject({ x: doorX, z: home.rect[3] + 0.9 });
    expect(isFree(data.start.x, data.start.z, data.solidTiles, data.size)).toBe(true);
    for (const id of ["townHall", "interiorShop", "furnitureShop"] as const) {
      expect(findPath(data.start, data.places[id].approach, data.solidTiles, data.size)).not.toBeNull();
    }
  });

  it("Lv.1(기본)은 배치 파일의 문 자리 그대로이고 따로 놓는 집이 없다", () => {
    expect(DEFAULT_VILLAGE_DATA.homeLevel).toBe(1);
    expect(DEFAULT_VILLAGE_DATA.places.home.approach[0].x).toBe(home.door);
    expect(separateVillageBuildings(DEFAULT_VILLAGE_DATA).some((b) => b.id === "home")).toBe(false);
    expect(separateVillageBuildings(DEFAULT_VILLAGE_DATA).some((b) => b.id === "interiorShop")).toBe(true);
  });

  it("증축한 집은 따로 놓는 건물에 들고, 배율 1로 원점을 구운 집 외곽 가운데에 둔 bld-home 묶음이 된다", () => {
    const data = buildVillageData(DEFAULT_VILLAGE_LAYOUT, { homeLevel: 3 });
    const separate = separateVillageBuildings(data);
    expect(separate[0].id).toBe("home");
    const gltfs = separate.map((b) => ({ scene: b.id === "home" ? fakeHouse([-0.43, 0.18, 1.19]) : new THREE.Group() }) as unknown as GLTF);
    const groups = buildSeparateBuildings(gltfs, data);
    const group = groups[0];
    expect(group.name).toBe("bld-home");
    expect(group.scale.toArray()).toEqual([1, 1, 1]);
    expect(group.position.toArray()).toEqual([home.rect[0] + HOME_UPGRADE_ORIGIN.x, 0, home.rect[1] + HOME_UPGRADE_ORIGIN.z]);
  });
});

describe("증축한 집 문", () => {
  const motion = (kind: DoorwayMotion["kind"]): DoorwayMotion => ({ kind, building: "home", startMs: 0, from: { x: 0, z: 0 }, to: { x: 0, z: -1 }, heading: Math.PI });

  it.each([
    [2, [-1.29, 0.18, 1.38]],
    [3, [-0.43, 0.18, 1.19]],
    [4, [-0.33, 0.255, 0.94]]
  ] as const)("Lv.%i: door-home이 내 집 문으로 잡히고, 경첩 면과 걸어 들어갈 깊이 1.25로 재며, 연출대로 열리고 끝나면 닫힌다", (_level, hinge) => {
    const root = new THREE.Group();
    root.add(placeHomeUpgrade(fakeHouse([...hinge]), home));
    root.updateWorldMatrix(true, true);
    const doors = collectVillageDoors(root);
    expect([...doors.keys()]).toEqual(["home"]);
    const frames = measureDoorFrames(doors);
    expect(frames.home?.front).toBeCloseTo(home.rect[1] + HOME_UPGRADE_ORIGIN.z + hinge[2], 6);
    expect(frames.home?.depth).toBe(HOME_UPGRADE_WALK_IN_DEPTH);
    expect(HOME_UPGRADE_WALK_IN_DEPTH).not.toBe(DOOR_WALK_IN_DEPTH.home);
    const node = doors.get("home")!;
    expect(poseVillageDoors(doors, motion("enter"), 2_000)).toBe(true);
    expect(node.rotation.y).toBeCloseTo(DOOR_OPEN_ANGLE, 6);
    expect(poseVillageDoors(doors, null, 2_000)).toBe(true);
    expect(node.rotation.y).toBe(0);
    poseVillageDoors(doors, motion("enter"), 2_000);
    closeVillageDoors(doors);
    expect(node.rotation.y).toBe(0);
  });
});

describe("외관 리모델링 색", () => {
  it("증축한 집 재질: 지붕·외벽·문 슬롯만 고르고 청록 탑 지붕·창틀 등은 고르지 않는다", () => {
    expect(houseSlotOfMaterial("mat-house-roof")).toBe("roof");
    expect(houseSlotOfMaterial("mat-house-wall")).toBe("wall");
    expect(houseSlotOfMaterial("mat-house-door")).toBe("door");
    for (const name of ["mat-house-turret-roof", "mat-house-trim", "mat-house-glass", "mat-house-glow", "paint"]) expect(houseSlotOfMaterial(name)).toBeNull();
    expect(isHouseModelMaterial("mat-house-turret-roof")).toBe(true);
    expect(isHouseModelMaterial("warm cream and timber")).toBe(false);
  });

  it("증축한 집: 스타일 색으로 바꾸고, 기본 스타일로 돌리면 모델 기본색으로 돌아온다", () => {
    const targets = emptyHomeExteriorTargets();
    const roof = new THREE.MeshLambertMaterial({ color: 0xc76949 });
    const door = new THREE.MeshLambertMaterial({ color: 0x769448 });
    addHomeSlotMaterial(targets, "roof", roof);
    addHomeSlotMaterial(targets, "door", door);
    applyHomeExterior(targets, { roof: "roof-slate", wall: "wall-basic", door: "door-blue" });
    expect(roof.color.getHex()).toBe(new THREE.Color(houseExteriorColor("roof-slate")!).getHex());
    expect(door.color.getHex()).toBe(new THREE.Color(houseExteriorColor("door-blue")!).getHex());
    applyHomeExterior(targets, { roof: "roof-basic", wall: "wall-basic", door: "door-basic" });
    expect(roof.color.getHex()).toBe(0xc76949);
    expect(door.color.getHex()).toBe(0x769448);
  });

  it("Lv.1 집: 몸체는 지붕·외벽, 문짝은 문만 다시 칠하고, 기본 스타일이면 끈다(원래 그림). 셰이더는 그림 뒤에 다시 칠하기를 넣는다", () => {
    const targets = emptyHomeExteriorTargets();
    const body = new THREE.MeshLambertMaterial();
    const leaf = new THREE.MeshLambertMaterial();
    enableBakedHomeRemap(targets, body, ["roof", "wall"]);
    enableBakedHomeRemap(targets, leaf, ["door"]);
    applyHomeExterior(targets, { roof: "roof-sage", wall: "wall-brick", door: "door-oak" });
    const [bodyRemap, leafRemap] = targets.remaps;
    expect(bodyRemap.uniforms.houseRemapOn.value.toArray()).toEqual([1, 1, 0]);
    expect(leafRemap.uniforms.houseRemapOn.value.toArray()).toEqual([0, 0, 1]);
    expect(bodyRemap.uniforms.houseRoofColor.value.getHex()).toBe(new THREE.Color(houseExteriorColor("roof-sage")!).getHex());
    expect(leafRemap.uniforms.houseDoorColor.value.getHex()).toBe(new THREE.Color(houseExteriorColor("door-oak")!).getHex());
    applyHomeExterior(targets, { roof: "roof-basic", wall: "wall-cream", door: "door-basic" });
    expect(bodyRemap.uniforms.houseRemapOn.value.toArray()).toEqual([0, 1, 0]);
    expect(leafRemap.uniforms.houseRemapOn.value.toArray()).toEqual([0, 0, 0]);
    // 셰이더 고치기: 그림을 읽은 뒤 다시 칠하고, 프로그램 키가 따로다(다른 건물 셰이더와 섞이지 않는다)
    const shader = { uniforms: {}, fragmentShader: "#include <common>\nvoid main() {\n#include <map_fragment>\n}", vertexShader: "" } as unknown as THREE.WebGLProgramParametersWithUniforms;
    body.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    expect(shader.fragmentShader).toContain("diffuseColor.rgb = houseRemap(diffuseColor.rgb);");
    expect(Object.keys(shader.uniforms)).toEqual(expect.arrayContaining(["houseRoofColor", "houseWallColor", "houseDoorColor", "houseRemapOn"]));
    expect(body.customProgramCacheKey()).toContain("house-remap");
  });
});
