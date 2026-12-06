import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { ROOM, type PlaceId } from "@/lib/lobby3d/engine";
import { layoutGeometry, type LobbyLayout } from "@/lib/lobby3d/lobby-layout";
import { currentRoom, roomExitCorridor } from "@/lib/lobby3d/room";
import { buildExitCorridor } from "../exit-corridor-mesh";
import { buildPlacements, placementKey, type FurniturePlacement } from "@/lib/lobby3d/furniture-layout";
import { WorldKit } from "./world-kit";
import { blobTexture, floorTextureFor, softRectTexture, wallpaperTextureFor } from "./textures";

/**
 * 구석 어둠을 꼭짓점 색으로 굽는다(조명은 그대로라 라룹이 명암이 바뀌지 않는다).
 * 바닥·뒷벽·양옆 벽에 가까울수록 어둡고, 벽은 위로 갈수록 조금 밝다. 자기가 붙은 면(거리 0 이하)은 빼고 계산한다.
 */
export function bakeCornerShade(geometry: THREE.BufferGeometry) {
  const pos = geometry.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const near = (d: number) => (d > 0.01 ? 1 - 0.34 * Math.exp(-d / 0.5) : 1);
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    let k = near(y) * near(z) * near(x) * near(ROOM.width - x);
    if (y > 0.01) k *= 0.9 + 0.1 * Math.min(1, y / ROOM.wallHeight);
    colors.set([k, k, k], i * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
}

/** 벽에 건 가구 뒤 그림자를 걸린 벽 안쪽 면 바로 앞에 둔다(뒷벽 z = 0, 왼벽 x = 0, 오른벽 x = 방 폭). 앞면이 방 안쪽을 본다. */
export function placeWallShadow(m: THREE.Object3D, place: { x: number; y: number; z: number; rotY: number }) {
  const inward = { x: Math.sin(place.rotY), z: Math.cos(place.rotY) };
  const along = { x: Math.cos(place.rotY), z: -Math.sin(place.rotY) };
  const onWall =
    Math.abs(inward.z) > 0.5 ? { x: place.x, z: 0 } : inward.x > 0 ? { x: 0, z: place.z } : { x: ROOM.width, z: place.z };
  m.rotation.set(0, place.rotY, 0);
  m.position.set(onWall.x + inward.x * 0.01 + along.x * 0.07, place.y - 0.1, onWall.z + inward.z * 0.01 + along.z * 0.07);
}

/** 밖으로 장소 이름표 자리: 방 앞 출구 통로 가운데 위. */
function corridorLabelPoint(): THREE.Vector3 {
  const { slab } = roomExitCorridor(currentRoom());
  return new THREE.Vector3((slab.x0 + slab.x1) / 2, 0.4, (ROOM.depth + slab.z1) / 2);
}

/** 이름표 자리: 장소 가구(옷장 포함)는 배치를 따라가고, 밖으로 가는 출구 통로는 고정이다. */
export function computeLabelPoints(layout: LobbyLayout): Partial<Record<PlaceId, THREE.Vector3>> {
  const geometry = layoutGeometry(layout, ROOM.width);
  const places = geometry.places;
  const at = (p: { x: number; y: number; z: number }) => new THREE.Vector3(p.x, p.y, p.z);
  const points: Partial<Record<PlaceId, THREE.Vector3>> = {
    board: at(places.board.label),
    window: at(places.window.label),
    door: corridorLabelPoint(),
    desk: at(places.desk.label),
    bookcase: at(places.bookcase.label)
  };
  for (const closet of geometry.closets) points[closet.id] = at(closet.label);
  return points;
}

export interface World {
  root: THREE.Group;
  /** 방에만 있는 것(껍데기, 가구와 그 그림자, 방 조명). 마을에서는 통째로 숨긴다. 라룹이 발밑 그림자는 root에 따로 있다. */
  room: THREE.Group;
  kit: WorldKit;
  /** 라이트루프 발밑 그림자. 모델은 따로 불러와 붙인다(lobby3d-character). */
  shadow: THREE.Mesh;
  markObjects: { id: PlaceId; object: THREE.Object3D }[];
  /** 방의 장소 이름표 자리(옷장은 놓인 것만). 배치를 바꾸면 통째로 다시 계산한다. */
  labelPoints: Partial<Record<PlaceId, THREE.Vector3>>;
  floor: THREE.Mesh;
  /** 바닥 크기(칸). 바닥 그림은 처음 그릴 때 만드니, 그림의 반복은 방을 지을 때의 크기로 정한다. */
  floorSize: { width: number; depth: number };
  /** 코드로 지은 방 껍데기(바닥, 벽, 걸레받이, 바닥판, 입구 발판). 구운 방(lobby3d-room)이 뜨면 숨긴다. */
  shell: THREE.Group;
  /** 장소가 아닌 가구. 누르면 움직이지 않는다. */
  blockers: THREE.Object3D[];
  /** 편집 모드에서 누르기 판정을 받는 가구(입구 발판 빼고 모두). */
  pieceObjects: THREE.Object3D[];
  /** 코드로 만든 대체 가구. Kenney 가구 묶음(lobby3d-furniture)이 뜨면 숨기지만, 보이지 않는 채로 누르기 판정을 맡는다. */
  furniture: THREE.Group;
  /** 방 조명. 하루의 때에 따라 색·세기가 바뀐다(lobby3d-daylight). */
  ambient: THREE.AmbientLight;
  sun: THREE.DirectionalLight;
  /** 이미 만든 가구 자리(placementKey). 꾸미기 중 새 가구를 붙일 때 겹쳐 만들지 않게 한다. */
  builtKeys: Set<string>;
  /** 가구 밑·벽 그림자 그림(가구를 붙일 때도 함께 쓴다). */
  softRect: THREE.Texture;
  /** 코드로 지은 벽의 안쪽 면 재질과 그 벽 가로 길이(칸). 벽지를 바꾸면 그림만 갈아 끼운다. */
  papers: { material: THREE.MeshLambertMaterial; length: number }[];
  /** 지금 칠한(또는 칠할) 벽지·바닥재 스타일(인테리어 공방). */
  roomStyle: RoomStyle;
}

/** 방 안 벽지·바닥재 스타일 id. */
export interface RoomStyle {
  wallpaper: string;
  floor: string;
}

export const BASIC_ROOM_STYLE: RoomStyle = Object.freeze({ wallpaper: "wallpaper-basic", floor: "floor-basic" });

/** 보관함 가구의 3D 물체를 숨기거나 보인다. 숨긴 물체는 누르기 판정도 받지 않는다(userData.stowed). */
export function setStowed(object: THREE.Object3D, stowed: boolean) {
  object.visible = !stowed;
  object.traverse((o) => {
    o.userData.stowed = stowed;
  });
}

export function buildWorld(layout: LobbyLayout, roomStyle: RoomStyle = BASIC_ROOM_STYLE): World {
  // 가구 자리는 받은 배치에서 계산한다. 보관함 가구도 만들어 숨겨 둔다(꾸미기에서 꺼내면 보인다)
  const placements = buildPlacements(layout);
  const kit = new WorldKit();
  const root = new THREE.Group();
  const room = new THREE.Group();
  room.name = "home-room";
  root.add(room);
  const W = ROOM.width;
  const H = ROOM.wallHeight;

  // 앞이 트인 상자 같은 방(디오라마): 바닥, 뒷벽, 양옆 벽(두께와 윗면), 걸레받이, 앞 가운데 입구 발판. 그 밖은 검정.
  // 바닥과 벽은 꼭짓점 색으로 구석 어둠을 굽기 위해 잘게 나누고, 모양을 월드 좌표로 옮겨 둔다.
  const D = ROOM.depth;
  const T = ROOM.wallThickness;
  const floorGeometry = new THREE.PlaneGeometry(W, D, 32, 44);
  floorGeometry.rotateX(-Math.PI / 2);
  floorGeometry.translate(W / 2, 0, D / 2);
  bakeCornerShade(floorGeometry);
  const shell = new THREE.Group();
  room.add(shell);
  // 바닥 그림은 코드로 지은 방이 처음 그려질 때 만든다(paintShownFloor). 기본 방에서 구운 방 껍데기가 먼저 들어오면 만들지 않는다
  const floor = new THREE.Mesh(floorGeometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
  shell.add(floor);
  // 바닥판의 두께(앞쪽 잘린 면이 보인다). 윗면을 바닥보다 조금 낮춰, 멀리서 둘이 겹쳐 번갈아 그려지지 않게 한다.
  kit.part(new THREE.BoxGeometry(W + T * 2, 0.22, D + T), 0x8a5230, 0, shell).position.set(W / 2, -0.13, (D - T) / 2);
  // 벽: 안쪽 면만 벽지, 윗면·잘린 면은 벽 단면 색
  const paper = wallpaperTextureFor(roomStyle.wallpaper);
  const papers: World["papers"] = [];
  const cut = new THREE.MeshLambertMaterial({ color: 0xc4a47c, vertexColors: true });
  const wall = (w: number, h: number, d: number, center: THREE.Vector3, inner: number, length: number) => {
    const geometry = new THREE.BoxGeometry(w, h, d, Math.max(1, Math.round(w * 4)), 16, Math.max(1, Math.round(d * 4)));
    geometry.translate(center.x, center.y, center.z);
    bakeCornerShade(geometry);
    const map = paper.clone();
    map.repeat.set(length, 1);
    map.needsUpdate = true;
    const papered = new THREE.MeshLambertMaterial({ map, vertexColors: true });
    papers.push({ material: papered, length });
    // BoxGeometry 면 순서: +x, -x, +y, -y, +z, -z
    const materials = [0, 1, 2, 3, 4, 5].map((face) => (face === inner ? papered : cut));
    shell.add(new THREE.Mesh(geometry, materials));
  };
  wall(W + T * 2, H, T, new THREE.Vector3(W / 2, H / 2, -T / 2), 4, W + T * 2);
  wall(T, H, D + T, new THREE.Vector3(-T / 2, H / 2, (D - T) / 2), 0, D + T);
  wall(T, H, D + T, new THREE.Vector3(W + T / 2, H / 2, (D - T) / 2), 1, D + T);
  // 걸레받이
  kit.part(new RoundedBoxGeometry(W, 0.2, 0.06, 2, 0.02), 0xb57a45, 0, shell).position.set(W / 2, 0.1, 0.03);
  for (const bx of [0.03, W - 0.03]) kit.part(new RoundedBoxGeometry(0.06, 0.2, D, 2, 0.02), 0xb57a45, 0, shell).position.set(bx, 0.1, D / 2);
  // 앞 가운데 출구 통로: 예전 입구 발판(바닥보다 6cm 낮았다) 자리에서 바닥 높이로 앞으로 나온 현관 발판. 걸어 들어가 설 수 있다.
  // 구운 방(lobby3d-room)이 뜨면 껍데기는 숨지만 통로는 방 묶음에 있어 그대로 보인다(구운 방의 입구 발판은 숨긴다)
  const corridor = buildExitCorridor(roomExitCorridor(currentRoom()));
  for (const mesh of corridor.meshes) mesh.raycast = () => {};
  room.add(corridor.group);

  // 가구 밑과 벽에 건 것 뒤의 옅은 그림자, 라룹이 발밑 그림자
  const blob = blobTexture();
  const softRect = softRectTexture();
  const furniture = new THREE.Group();
  room.add(furniture);
  // 이름표 자리는 가구를 따라간다(받은 배치에서 계산). 밖으로 가는 입구 발판은 고정이다
  const labelPoints = computeLabelPoints(layout);

  // 방 조명. 해는 앞쪽 왼편 위에서 가구 앞면을 비춘다(실제 해 방향은 바닥의 창문 빛이 맡는다). 색·세기는 하루의 때를 따른다.
  const ambient = new THREE.AmbientLight(0xffffff, 1.35);
  room.add(ambient);
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(-3, 8, 6);
  room.add(sun);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15 * 0.8, 1.15 * 0.8),
    new THREE.MeshBasicMaterial({ map: blob, color: 0x2b1810, transparent: true, opacity: 0.38, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.01;
  shadow.name = "player-shadow";
  root.add(shadow);

  const world: World = {
    root,
    room,
    kit,
    shadow,
    markObjects: [],
    blockers: [],
    pieceObjects: [],
    labelPoints,
    floor,
    floorSize: { width: W, depth: D },
    shell,
    furniture,
    ambient,
    sun,
    builtKeys: new Set(),
    softRect,
    papers,
    roomStyle
  };
  addWorldPieces(world, placements);
  return world;
}

/**
 * 코드로 지은 방이 보이면 그 프레임을 그리기 전에 바닥 그림을 만들어 붙인다(한 번만).
 * 512×512를 JS로 계산해 0.25초쯤 걸려서, 방을 지을 때 미리 만들지 않는다.
 */
export function paintShownFloor(world: World) {
  const material = world.floor.material as THREE.MeshLambertMaterial;
  if (material.map || !world.shell.visible) return;
  material.map = floorTextureFor(world.roomStyle.floor, world.floorSize.width, world.floorSize.depth);
  material.needsUpdate = true;
}

/**
 * 벽지·바닥재를 바꾼다(인테리어 공방에서 장착하면 바로 따라간다). 같은 스타일이면 하지 않는다.
 * 벽지는 벽마다 새 그림으로 갈아 끼우고, 바닥 그림은 버려 두었다가 코드로 지은 방이 보일 때 다시 그린다(paintShownFloor).
 */
export function setRoomStyle(world: World, style: RoomStyle) {
  const prev = world.roomStyle;
  if (prev.wallpaper === style.wallpaper && prev.floor === style.floor) return;
  world.roomStyle = { wallpaper: style.wallpaper, floor: style.floor };
  if (prev.wallpaper !== style.wallpaper) {
    const paper = wallpaperTextureFor(style.wallpaper);
    for (const { material, length } of world.papers) {
      material.map?.dispose();
      const map = paper.clone();
      map.repeat.set(length, 1);
      map.needsUpdate = true;
      material.map = map;
      material.needsUpdate = true;
    }
    paper.dispose();
  }
  if (prev.floor !== style.floor) {
    const material = world.floor.material as THREE.MeshLambertMaterial;
    material.map?.dispose();
    material.map = null;
    material.needsUpdate = true;
    paintShownFloor(world);
  }
}
/**
 * 가구 자리들의 대체 가구(누르기 판정 포함)와 옅은 그림자를 만들어 방에 더한다. 이미 만든 자리는 건너뛴다.
 * 방을 지을 때 모든 가구에 쓰고, 꾸미기 중 미리 만들지 않은 가구가 나오면 그 가구만 더할 때도 쓴다(방을 다시 짓지 않는다).
 */
export function addWorldPieces(world: World, placements: FurniturePlacement[]) {
  const { room: root, kit, furniture, markObjects, blockers, pieceObjects, softRect } = world;
  const fresh = placements.filter((place) => !world.builtKeys.has(placementKey(place)));
  for (const place of fresh) world.builtKeys.add(placementKey(place));
  // 가구마다 까는 옅은 그림자(실시간 아님, 카탈로그 값). floor는 바닥에 닿은 넓이(가구 앞면 기준 가로·깊이), wall은 벽에 건 것 뒤 벽에 비치는 넓이(가로·세로)다.
  for (const place of fresh) {
    const shade = place.shadow;
    if (!shade) continue;
    if (shade.floor) {
      const [w, d, opacity] = shade.floor;
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, d),
        new THREE.MeshBasicMaterial({ map: softRect, color: 0x3a2214, transparent: true, opacity, depthWrite: false })
      );
      m.rotation.set(-Math.PI / 2, place.rotY, 0, "YXZ");
      m.position.set(place.x, 0.006, place.z);
      m.raycast = () => {};
      // 편집 모드에서 가구를 따라 옮긴다(poseFurniture)
      m.userData.shadowOf = placementKey(place);
      if (place.stowed) setStowed(m, true);
      root.add(m);
    }
    if (shade.wall) {
      // 벽에 건 것은 걸린 벽 안쪽 면 바로 앞에 둔다(뒷벽 z = 0, 왼벽 x = 0, 오른벽 x = 방 폭). 앞면이 방 안쪽을 본다
      const [w, h, opacity] = shade.wall;
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ map: softRect, color: 0x3a2214, transparent: true, opacity, depthWrite: false })
      );
      placeWallShadow(m, place);
      m.raycast = () => {};
      m.userData.shadowOf = placementKey(place);
      m.userData.shadowWall = true;
      if (place.stowed) setStowed(m, true);
      root.add(m);
    }
  }

  // 가구. Kenney 가구 묶음(lobby3d-furniture)이 뜨기 전이나 불러오지 못했을 때 보이는 간단한 모양이고,
  // 묶음이 뜬 뒤에도 보이지 않는 채로 남아 장소·가구를 누르는 판정을 맡는다(three의 누르기 판정은 보이는지와 상관없다).
  // 자리는 받은 배치를 따르고, 크기는 칸에 맞춘 모델 크기다.
  const makePiece = (place: FurniturePlacement): THREE.Group => {
    const g = new THREE.Group();
    if (place.piece === "exit") {
      // 출구 통로(지금 방의 출입구 폭, 방 앞끝에서 통로 끝까지)만 덮는 보이지 않는 상자. 방 앞쪽 바닥은 덮지 않는다.
      // 보이지 않아도 누르기 판정은 받는다(누르면 통로 안까지 걸어 들어간다).
      const { slab } = roomExitCorridor(currentRoom());
      const hit = new THREE.Mesh(new THREE.BoxGeometry(slab.x1 - slab.x0, 0.3, slab.z1 - ROOM.depth), new THREE.MeshBasicMaterial());
      hit.position.y = -0.1;
      hit.visible = false;
      g.add(hit);
      return g;
    }
    // 가구마다 따로 짓지 않고 모델 실제 크기만 한 상자로 만든다(벽 가구는 기준점이 가운데, 바닥 가구는 바닥 가운데)
    const box = place.box ?? { width: 1, height: 1, depth: 1 };
    const radius = Math.min(0.04, box.width / 4, box.height / 4, box.depth / 4);
    const part = kit.part(new RoundedBoxGeometry(box.width, Math.max(0.02, box.height), box.depth, 2, radius), 0xe39a64, 0.03, g);
    part.position.y = place.mount === "wall" ? 0 : box.height / 2;
    // 작은 소품(탁상형)은 모델보다 넓은 보이지 않는 상자로도 누른다(누르기 판정은 보이는지와 상관없다)
    if (place.pickBox) {
      const pick = new THREE.Mesh(new THREE.BoxGeometry(place.pickBox.width, place.pickBox.height, place.pickBox.depth), new THREE.MeshBasicMaterial());
      pick.position.y = place.pickBox.height / 2;
      pick.visible = false;
      // 넓힌 판정은 꾸미기에서만 쓴다(꾸미기 밖에서는 모델 크기로만 누른다)
      pick.userData.widePick = true;
      g.add(pick);
    }
    return g;
  };
  for (const place of fresh) {
    const g = makePiece(place);
    g.position.set(place.x, place.y, place.z);
    g.rotation.y = place.rotY;
    if (place.companion) g.userData.chairBase = { x: place.x, z: place.z };
    furniture.add(g);
    if (place.piece !== "exit") {
      g.userData.furnitureOf = placementKey(place);
      g.userData.view = Boolean(place.view);
      // 누르면 그 가구(딸린 의자는 책상)를 고른다
      const id = place.item;
      g.traverse((o) => {
        o.userData.pickPiece = id;
      });
      pieceObjects.push(g);
    }
    if (place.mark) {
      const id = place.mark;
      g.traverse((o) => {
        o.userData.mark = id;
      });
      markObjects.push({ id, object: g });
    }
    if (place.blocker) {
      g.traverse((o) => {
        o.userData.blocker = true;
      });
      blockers.push(g);
    }
    if (place.stowed) setStowed(g, true);
  }
}
