// three보다 먼저 불러와야 한다(Hermes에 없는 FinalizationRegistry 대체).
import { npcBumpFx } from "@/lib/lobby3d/npc-bump";
import "@/lib/lobby3d/hermes-polyfills";
// 모델 파일을 바이트로 바로 읽게 r3f의 파일 읽기를 바꾼다.
import "@/lib/lobby3d/model-file-loader";
// 둥근 지평선 셰이더 조각을 첫 셰이더 컴파일 전에 설치한다
import "@/lib/lobby3d/world-curve-shader";
import "@/lib/lobby3d/occlusion-dither-shader";
import { Canvas, useFrame, useThree } from "@react-three/fiber/native";
import { memo, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type MutableRefObject, type RefObject } from "react";
import { StyleSheet, View, type GestureResponderEvent } from "react-native";
import * as THREE from "three";
import {
  CHAIR,
  ROOM,
  SHOP_MARK_IDS,
  clothingFloorOf,
  currentArea,
  VILLAGE_MARK_IDS,
  activeLobbyLayout,
  DIALOGUE_SHEET_COVER,
  PET_TALK_COVER,
  ROOM_EDIT_VIEW,
  cameraPose,
  dialogueCameraPose,
  guardDialogueCamera,
  fittingCameraPose,
  monologueCameraPose,
  type CameraPose,
  type DialoguePerson,
  roomPlaceIds,
  type PlaceId,
  type PointerHit
} from "@/lib/lobby3d/engine";
import { CameraSpring, copyCameraPose } from "@/lib/lobby3d/engine/camera";
import { damp, frameSeconds } from "@/lib/lobby3d/engine/damping";
import { DEFAULT_VILLAGE_DATA, villageSceneOf } from "@/lib/lobby3d/village";
import { SHOP_LABEL_POINTS, type ShopPlaceId } from "@/lib/lobby3d/shop";
import { CLOTHING_LABEL_POINTS, CLOTHING_PLACE_IDS, type ClothingPlaceId } from "@/lib/lobby3d/clothing-shop";
import type { LobbyLayout } from "@/lib/lobby3d/lobby-layout";
import { BASIC_ROOM, currentRoom } from "@/lib/lobby3d/room";
import { buildPlacements, furniturePlacements, type FurniturePlacement } from "@/lib/lobby3d/furniture-layout";
import { BUBBLE_HEIGHT, Character, CharacterErrorBoundary, type CharacterHandle } from "./lobby3d-character";
import { Pet, PetErrorBoundary, type PetHandle } from "./lobby3d-pet";
import { footstepSurfaceAt, villageFootstepSurfaceAt } from "@/lib/lobby3d/footstep-surface";
import { createVillageFootstepEffects } from "./village-footstep-effects";
import { createNpcBumpDust } from "./npc-bump-dust";
import { buildGiftHandoff, type BuiltGiftHandoff } from "./gift-handoff-fx";
import { mountFootsteps, type FootstepGait } from "@/lib/audio/footsteps";
import { setVillageOceanProximity } from "@/lib/audio/village-bgm";
import { playSfx } from "@/lib/audio/sfx";
import { GiftHandoffFx, giftSafeNear } from "@/lib/lobby3d/gift-handoff";
import { coastProximityAt } from "@/lib/lobby3d/coast-proximity";
import { terrainLift } from "@/lib/lobby3d/village-terrain";
import { PLAYER_RATIO } from "@/lib/lobby3d/player";
import { DaylightRig, createDaylightActivity, createDaylightState, daylightActivityKey } from "./lobby3d-daylight";
import { isRainy } from "@/lib/lobby3d/weather";
import { warmUpStandInsOf } from "./weather-fx";
import { VillageWeather, useSceneFog } from "./lobby3d-weather";
import { BakedFurniture, BakedFurnitureErrorBoundary } from "./lobby3d-furniture";
import { useLobbyWindowFrames } from "./window-render-pass";
import { BakedRoom, BakedRoomErrorBoundary } from "./lobby3d-room";
import { freezeMatrices } from "./static-matrices";
import { RESIDENT_INTERIORS, isResidentInterior } from "@/lib/lobby3d/resident-interiors";
import { npcRelationshipTone, npcRelationshipsRevision, subscribeNpcRelationships } from "@/lib/npc-relationship-cache";
import type * as ClothingModule from "./lobby3d-clothing-shop";
import { startLobbyFrameLoop } from "@/lib/lobby3d/frame-loop";
import type { BuiltNpc } from "./lobby3d-npc";
import { ProjectionCache, projectToScreen } from "./lobby3d-overlay-projection";
import { bindWorldCurve, setWorldCurve, updateSceneCurve } from "@/lib/lobby3d/world-curve";
import { villageDialogueObstacles } from "@/lib/lobby3d/dialogue-obstacles";
import { resetOcclusionView, updateOcclusionView } from "@/lib/lobby3d/occlusion-dither";
import { WorldCurveCulling } from "./world-curve-culling";
import { disposeEditGrid, disposeWorld } from "./canvas/dispose";
import { buildEditGrid, drawEditMarks } from "./canvas/edit-overlay";
import { liftObjects, poseFurniture, type LiftedObject } from "./canvas/furniture-pose";
import { ClothingLayer, ResidentLayer, RoamersLayer, RoomVillagePrewarm, Settled, ShopLayer, VillageLayer } from "./canvas/layers";
import { createPicker } from "./canvas/picking";
import { createFurnitureFx } from "./canvas/furniture-fx";
import type { Lobby3dCanvasProps, LobbyPointerPhase } from "./canvas/types";
import { ROOM_SETTLE_LIMIT_S, ROOM_SMOOTH_FRAMES, ROOM_SMOOTH_FRAME_S, framesSettled, warmUpScenes, warmUpStandIns } from "./canvas/warmup";
import { BASIC_ROOM_STYLE, buildWorld, computeLabelPoints, addWorldPieces, paintShownFloor, setRoomStyle, type RoomStyle } from "./canvas/world";
import type { EditMark, EditWallMark, EditZone } from "@/lib/lobby3d/lobby-edit";

// 3D 로비 그리기. 동작 규칙은 LobbySim(화면이 가진다)에 있고, 여기서는 매 프레임 그 상태를 그림으로 옮긴다.
// 테스트에서는 이 모듈을 가짜로 바꾼다(three·expo-gl은 Jest에서 돌지 않는다).
// 책임별 부분은 canvas/ 아래에 있다: types(속성·타입), textures(절차 그림), world-kit·world(방 짓기), furniture-pose(가구 자리·띄우기),
// edit-overlay(꾸미기 격자·칸 칠), picking(누르기 판정), warmup(셰이더·그림 미리 준비), layers(마을·가구점·옷집 층), dispose(자원 해제).

/** 모델 키가 1.0 이상인 주민(이름표 자리를 더 높게 둔다). 헤이즐·셀린은 0.9대라 낮은 자리를 쓴다. */
const TALL_RESIDENTS: ReadonlySet<string> = new Set(["oliver", "leo", "milo", "luna", "kyle", "bruno"]);

// 밖으로 내보내는 타입은 예전 자리(이 파일)에서 그대로 가져가게 다시 내보낸다.

export type { LobbyCanvasEdit, Lobby3dCanvasProps, LobbyPointerPhase, LobbyProjection, ToonSettings, VillageOutdoorPreview } from "./canvas/types";

export default function Lobby3dCanvas({ viewWidth, ...props }: Lobby3dCanvasProps) {
  const viewWidthRef = useRef(viewWidth);
  const wakeRef = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    viewWidthRef.current = viewWidth;
    wakeRef.current?.();
  }, [viewWidth]);
  return <Lobby3dSurface {...props} viewWidthRef={viewWidthRef} wakeRef={wakeRef} />;
}

type Lobby3dSurfaceProps = Omit<Lobby3dCanvasProps, "viewWidth"> & { viewWidthRef: RefObject<number>; wakeRef: RefObject<(() => void) | null> };

// 카메라 거리는 프레임에서 직접 읽는다. 슬라이더를 움직여도 3D 장면을 다시 그리지 않는다.
const Lobby3dSurface = memo(function Lobby3dSurface(props: Lobby3dSurfaceProps) {
  const pickRef = useRef<((x: number, y: number, phase?: LobbyPointerPhase) => PointerHit | null) | null>(null);
  const send = (phase: LobbyPointerPhase, event: GestureResponderEvent) => {
    props.wakeRef.current?.();
    const { locationX, locationY } = event.nativeEvent;
    const hit = phase === "cancel" || phase === "up" ? null : pickRef.current?.(locationX, locationY, phase) ?? null;
    props.onPointer(phase, hit, locationX, locationY);
  };
  return (
    <View
      style={styles.fill}
      onStartShouldSetResponderCapture={() => true}
      onMoveShouldSetResponderCapture={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(event) => send("down", event)}
      onResponderMove={(event) => send("move", event)}
      onResponderRelease={(event) => send("up", event)}
      onResponderTerminate={(event) => send("cancel", event)}
    >
      <Canvas
        style={styles.fill}
        frameloop={props.paused ? "never" : "demand"}
        camera={{ position: [4, 12, 24], fov: ROOM.fovDeg, near: 1, far: 200 }}
        gl={{ antialias: true }}
      >
        <Scene {...props} pickRef={pickRef} />
      </Canvas>
    </View>
  );
});

function Scene({
  house,
  villageData = DEFAULT_VILLAGE_DATA,
  villageLayoutKey,
  villagePreparation,
  roomIdle,
  sim,
  pet = null,
  petShown = true,
  viewWidthRef,
  wakeRef,
  paused,
  idleBehindSheet,
  toon,
  onFrame,
  onProject,
  onOverlayFrame,
  daylight,
  daylightSelection = "",
  meteorRequest = 0,
  layoutKey = 0,
  edit = null,
  editLive,
  outdoorEditing = false,
  outdoorPreview = null,
  outdoorPreviewLive,
  onRoomShown,
  onRoomReady,
  loadOutdoorTrees,
  onSceneStart,
  settleKey = 0,
  onRoomSettled,
  area = "room",
  onVillageReady,
  onVillageFailed,
  onShopReady,
  npcReaction,
  giftHandoff = null,
  onNeighborGreeted,
  roaming = null,
  awayHouses,
  suggestionBoard,
  onShopFailed,
  onClothingReady,
  onClothingFailed,
  clothingSelected = null,
  clothingCurtainClosed = null,
  clothingFittingFocus = null,
  wear,
  look,
  pickRef
}: Lobby3dSurfaceProps & { pickRef: MutableRefObject<((x: number, y: number, phase?: LobbyPointerPhase) => PointerHit | null) | null> }) {
  // 3D 가구는 지금 배치(보관함 가구는 숨겨서)로 만들고, 배치 표시 수(layoutKey)가 바뀌면 다시 만든다(서버 배치 받기 등).
  // 그 밖에는 다시 만들지 않는다. 끌기·돌리기는 자리만, 치우기·꺼내기는 보이기만 바꾼다(poseFurniture).
  // 꾸미기 '완료'로 지금 배치가 바뀌어도(layoutKey는 그대로) 꾸미던 3D를 그대로 쓰고, poseFurniture가 지금 배치로 맞춘다.
  // 미리 만들지 않은 가구가 방에 나오면(새로 더한 가구 등) 그 가구의 3D만 만들어 붙인다(added). 취소하면 붙인 가구는 숨긴 채 둔다(다시 더하면 같은 id라 그 3D를 다시 쓴다).
  const live = activeLobbyLayout();
  const built = useRef<{ layout: LobbyLayout; layoutKey: number; ids: Set<string>; added: FurniturePlacement[] } | null>(null);
  if (!built.current || built.current.layoutKey !== layoutKey) {
    const from = edit?.layout ?? live;
    // 실제로 3D를 만든 가구만 센다(받침 가구가 없어 만들지 않은 탁상형 보관함 가구는 꺼낼 때 붙인다)
    built.current = { layout: from, layoutKey, ids: new Set(buildPlacements(from).map((place) => place.item)), added: [] };
  } else {
    const current = built.current;
    const want = edit?.layout ?? live;
    const missing = new Set(want.items.filter((item) => !current.ids.has(item.id)).map((item) => item.id));
    if (missing.size > 0) {
      // 그 배치에서 그 가구(딸린 의자 포함)의 자리만 골라 붙인다. 자리는 그 뒤 poseFurniture가 맞춘다
      const fresh = buildPlacements(want).filter((place) => missing.has(place.item));
      built.current = { ...current, ids: new Set([...current.ids, ...missing]), added: [...current.added, ...fresh] };
    }
  }
  const furnitureLayout = built.current.layout;
  const addedPieces = built.current.added;
  // 방 벽지·바닥재(인테리어 공방). 바꾸면 방을 다시 짓지 않고 그림만 갈아 끼운다(setRoomStyle)
  const wallpaperStyle = house?.equipped.wallpaper ?? BASIC_ROOM_STYLE.wallpaper;
  const floorStyle = house?.equipped.floor ?? BASIC_ROOM_STYLE.floor;
  const roomStyle = useMemo<RoomStyle>(() => ({ wallpaper: wallpaperStyle, floor: floorStyle }), [wallpaperStyle, floorStyle]);
  const roomStyleRef = useRef(roomStyle);
  roomStyleRef.current = roomStyle;
  // 집 단계가 바뀌면 방(크기)이 바뀌어 방 껍데기·가구를 다시 짓는다(화면이 방을 바꾸며 배치 표시 수도 올린다)
  const roomSpec = currentRoom();
  const world = useMemo(() => buildWorld(furnitureLayout, roomStyleRef.current), [furnitureLayout, roomSpec]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setRoomStyle(world, roomStyle), [world, roomStyle]);
  // 구운 방 껍데기(빛을 구운 lobby-room.glb)는 기본 방에 기본 벽지·바닥일 때만 쓴다. 넓힌 방이나 다른 벽지·바닥은 코드로 지은 방에 칠한다
  const bakedShell = roomSpec.id === BASIC_ROOM.id && wallpaperStyle === BASIC_ROOM_STYLE.wallpaper && floorStyle === BASIC_ROOM_STYLE.floor;
  const bakedShellRef = useRef(bakedShell);
  bakedShellRef.current = bakedShell;
  // 마을 내 집 외관(지붕·외벽·문). 바꾸면 마을을 다시 짓지 않고 색만 바꾼다
  const roofStyle = house?.equipped.roof ?? "roof-basic";
  const wallStyle = house?.equipped.wall ?? "wall-basic";
  const doorStyle = house?.equipped.door ?? "door-basic";
  const homeExterior = useMemo(() => ({ roof: roofStyle, wall: wallStyle, door: doorStyle }), [roofStyle, wallStyle, doorStyle]);
  // 붙일 가구의 대체 모양(누르기 판정)과 그림자를 방에 더한다. 이미 만든 자리는 건너뛰어 여러 번 불러도 같다
  useMemo(() => addWorldPieces(world, addedPieces), [world, addedPieces]);
  // 꾸미기 밖에서는 이름표 자리를 지금 배치로 맞춘다(꾸미기 '완료'로 다시 짓지 않고 배치가 바뀐 때). 꾸미기 중에는 그대로 둔다
  const labelLayout = edit ? null : live;
  useMemo(() => {
    if (!labelLayout || labelLayout === furnitureLayout) return;
    const nextLabels = computeLabelPoints(labelLayout);
    for (const id of Object.keys(world.labelPoints) as PlaceId[]) if (!(id in nextLabels)) delete world.labelPoints[id];
    Object.assign(world.labelPoints, nextLabels);
  }, [world, labelLayout, furnitureLayout]);
  // 시각에 따른 빛: 지금 보이는 색감(부드럽게 넘어가는 중인 값)과 구운 방에 곱하는 색
  const daylightState = useMemo(() => createDaylightState(daylight), []); // eslint-disable-line react-hooks/exhaustive-deps
  const roomTint = useMemo(() => new THREE.Color(0xffffff), []);
  const { camera, gl, size, scene, internal, advance, get: getRootState } = useThree();
  // 장면은 늘 안개를 단다(맑으면 아주 멀다). 마을 날씨가 안개를 당겨도 재질 셰이더를 다시 짓지 않게 처음부터 단다
  useSceneFog(scene);
  // 마을 날씨(비·눈·꽃잎·섬광·별똥별)가 빨리 움직이는 중인지. 그동안은 화면이 쉬지 않고 그린다
  const weatherActivity = useRef<(() => boolean) | null>(null);
  // 마을 날씨의 숨은 셰이더 대역을 만드는 함수(VillageWeather가 둔다). 방·마을 준비 때 함께 미리 compile한다
  const weatherStandIns = useRef<(() => THREE.Object3D[]) | null>(null);
  // 1분 정기 갱신(하루의 때·날씨·개발 화면 선택이 그대로)은 활성 속도로 올리지 않는다
  const daylightKey = daylightActivityKey(daylight, daylightSelection);
  const daylightActivity = useMemo(() => createDaylightActivity(), []);
  // 방 가구 상호작용 효과(Zzz·별빛·반짝임·물방울·화분 흔들림·스탠드 불빛·책상 앞 둥근 의자). 방과 함께 짓고 함께 버린다
  const furnitureFx = useMemo(() => {
    const fx = createFurnitureFx();
    world.room.add(fx.group);
    return fx;
  }, [world]);
  /** 가구에 눕거나 앉았을 때 카메라를 당기는 배율(부드럽게 따라간다). */
  const cozyZoom = useRef(1);
  useLayoutEffect(() => {
    daylightActivity.mark();
  }, [daylightActivity, daylightKey]);
  const warmOutdoor = useCallback((outdoor: THREE.Scene, eye: THREE.Camera) => {
    warmUpScenes(gl, eye, [outdoor]);
    warmUpStandIns(gl, eye, warmUpStandInsOf(outdoor), outdoor);
  }, [gl]);
  const warmPet = useCallback((root: THREE.Object3D) => {
    try {
      warmUpScenes(gl, camera, [root], scene);
    } catch (error) {
      console.warn("[lobby3d] 펫 셰이더·그림을 미리 준비하지 못했습니다", error);
    }
    wakeRef.current?.();
  }, [gl, camera, scene, wakeRef]);
  // 위치 행렬: 장면 루트와 3D 묶음(방·그림자를 담은 것)은 움직이지 않으니 한 번 계산해 두고 다시 계산하지 않는다.
  // 장면이 자동 갱신이면 아래 모든 물체가 프레임마다 다시 곱해진다. 그림자는 라룹이를 따라 움직이고, 방은 아래에서 따로 다룬다
  useEffect(() => {
    scene.matrixAutoUpdate = false;
    scene.updateMatrix();
    scene.matrixWorldNeedsUpdate = true;
    const thaw = freezeMatrices(world.root, [world.shadow, world.room]);
    return () => {
      thaw();
      scene.matrixAutoUpdate = true;
    };
  }, [scene, world]);
  // 둥근 지평선 유니폼은 이 장면을 그리는 동안에만 장면 곡률을 갖는다(옷장 미리보기 같은 다른 GL 화면은 굽지 않는다).
  // 화면을 떠나면 장면 곡률도 끈다
  useEffect(() => {
    const unbind = bindWorldCurve(scene);
    return () => {
      unbind();
      setWorldCurve(false, 0, 0);
      resetOcclusionView();
    };
  }, [scene]);
  // JSX 모델은 계속 마운트해 두고, 방 전용 자식은 같은 Three 묶음 아래에 붙인다.
  const roomOnly = useMemo(() => {
    const parts = new THREE.Group();
    parts.name = "room-models";
    return parts;
  }, [world]);
  const attachRoomParts = useCallback((_: THREE.Object3D, parts: THREE.Object3D) => {
    world.room.add(parts);
    return () => { world.room.remove(parts); };
  }, [world]);
  const inRoom = area === "room";
  const windowActive = useLobbyWindowFrames(gl, inRoom && !paused, daylight, idleBehindSheet);
  useLayoutEffect(() => {
    if (inRoom && world.room.parent !== world.root) world.root.add(world.room);
    if (!inRoom) world.room.removeFromParent();
  }, [world, inRoom]);
  const target = useRef(new THREE.Vector3(sim.x, 0, sim.z));
  const cameraSpring = useMemo(() => new CameraSpring(), []);
  // 대화 종료 후에도 복귀하는 동안에는 마지막 대화 상대의 머리·몸을 보호한다.
  const dialogueCamera = useRef<{
    npc: DialoguePerson | null;
    /** 함께 담는 사람(마을 수다 엿듣기의 두 번째 이웃). */
    others: readonly DialoguePerson[];
    /** 플레이어 혼잣말 클로즈업(npc는 돌아보는 바닥 점이라 몸으로 지키지 않는다). */
    solo: boolean;
    out: CameraPose & { near: number };
  }>({
    npc: null,
    others: NO_BYSTANDERS,
    solo: false,
    out: { position: { x: 0, y: 0, z: 0 }, lookAt: { x: 0, y: 0, z: 0 }, fovDeg: ROOM.fovDeg, near: CAMERA_NEAR }
  });
  const character = useRef<CharacterHandle | null>(null);
  const petHandle = useRef<PetHandle | null>(null);
  const petPoint = useMemo(() => new THREE.Vector3(), []);
  const bubbleFallback = useMemo(() => new THREE.Vector3(), []);
  const overlayView = useRef({ bubble: { x: 0, y: 0 }, pet: { x: 0, y: 0 } });
  const curveCulling = useRef(new WorldCurveCulling());
  const labelCache = useRef(new ProjectionCache<{ labels: Partial<Record<PlaceId, { x: number; y: number }>>; productLabel: { x: number; y: number } | null }>());
  const fps = useRef({ frames: 0, since: 0, value: 0, lastSent: 0 });
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const editRef = useRef(edit);
  editRef.current = edit;
  const outdoorEditingRef = useRef(outdoorEditing);
  outdoorEditingRef.current = outdoorEditing;
  const areaRef = useRef(area);
  areaRef.current = area;
  // 발소리: 발을 디딘 자리의 바닥 재질(구역·계절·방의 깔개)로 소리를 고른다. 로비를 떠나면 플레이어를 놓는다
  const seasonRef = useRef(daylight.season);
  seasonRef.current = daylight.season;
  // 마을 바닥 상태(설경·초겨울·젖음). 발소리·눈가루가 땅 그림과 같은 규칙을 따른다
  const surfaceRef = useRef(daylight.surface);
  surfaceRef.current = daylight.surface;
  const footsteps = useRef<ReturnType<typeof mountFootsteps> | null>(null);
  const footEffects = useRef<ReturnType<typeof createVillageFootstepEffects> | null>(null);
  const footPoint = useMemo(() => new THREE.Vector3(), []);
  const oceanAt = useRef({ x: Number.NaN, z: Number.NaN });
  useLayoutEffect(() => {
    if (area !== "village") return;
    const effects = createVillageFootstepEffects();
    scene.add(effects.mesh);
    footEffects.current = effects;
    return () => {
      footEffects.current = null;
      effects.dispose();
    };
  }, [area, scene, villageLayoutKey]);
  // NPC와 부딪힌 자리의 발밑 먼지(모든 구역)
  const bumpDust = useRef<ReturnType<typeof createNpcBumpDust> | null>(null);
  useLayoutEffect(() => {
    const dust = createNpcBumpDust();
    scene.add(dust.mesh);
    bumpDust.current = dust;
    return () => {
      bumpDust.current = null;
      dust.dispose();
    };
  }, [scene]);
  // 이웃 선물 건네기: 상자·스파클은 한 번 만들어 두고 재생마다 자리만 바꾼다. 요청 id가 바뀌면 지금 대화 상대와 한 번 재생한다
  const [giftFx] = useState(() => new GiftHandoffFx());
  const giftMesh = useRef<BuiltGiftHandoff | null>(null);
  useLayoutEffect(() => {
    const built = buildGiftHandoff();
    scene.add(built.group);
    giftMesh.current = built;
    return () => {
      giftMesh.current = null;
      built.dispose();
    };
  }, [scene]);
  useEffect(() => {
    const session = mountFootsteps();
    footsteps.current = session;
    return () => {
      footsteps.current = null;
      session.release();
    };
  }, []);
  // 마을 나무 다리(아치)·부두 판 위 바닥 높이. 방·가게 안은 0
  const groundLift = useCallback(
    (x: number, z: number) => (areaRef.current === "village" ? terrainLift(villageData.terrain, x, z) : 0),
    [villageData]
  );
  // 구역이 바뀌면 건너가던 선물을 지운다. 그 뒤 요청 id가 바뀌면 지금 대화 상대와 한 번 재생한다(대화 중이 아니면 무시)
  useEffect(() => giftFx.clear(), [area, giftFx]);
  useEffect(() => {
    if (giftFx.request(giftHandoff, { x: sim.x, z: sim.z }, sim.dialogue, Date.now(), groundLift)) wakeRef.current?.();
  }, [giftHandoff, giftFx, sim, groundLift, wakeRef]);
  const onFootstep = useCallback(
    (gait: FootstepGait, loudness: number, foot: THREE.Object3D | undefined) => {
      const where = areaRef.current;
      const hasSnowCover = surfaceRef.current?.hasSnowCover ?? false;
      const surface = footstepSurfaceAt({ villageData, area: where, x: sim.x, z: sim.z, hasSnowCover, layout: where === "room" ? activeLobbyLayout() : null });
      footsteps.current?.playFootstep(surface, gait, loudness);
      if (where === "village" && foot && footEffects.current) {
        foot.getWorldPosition(footPoint);
        // 발소리와 같은 규칙(눈에 덮였을 때만 풀밭에서 눈가루가 튄다). 눈 없는 초겨울 풀밭은 마른 풀잎색(가을 색)으로 튄다
        const ground = villageFootstepSurfaceAt(footPoint.x, footPoint.z, hasSnowCover, villageData);
        // 나무 다리·부두 판 위에서는 풀잎·가루가 튀지 않는다(발소리만 난다)
        if (ground === "wood") return;
        const fleckSeason = surfaceRef.current?.groundMood === "bareWinter" ? "autumn" : seasonRef.current;
        footEffects.current.pool.spawn(ground, fleckSeason, footPoint.x, footPoint.z, sim.heading, gait, loudness, Math.random());
      }
    },
    [sim, villageData, footPoint]
  );
  // 마을에서 누르기 판정을 받는 건물·소품(마을 모델이 채운다)
  const villagePick = useRef<THREE.Object3D[]>([]);
  // 가구점에서 누르기 판정을 받는 실내 부품·아서·진열 상품(가구점 모델이 채운다)과 이름표 자리
  const shopPick = useRef<THREE.Object3D[]>([]);
  // 옷집 지금 층의 누르기 대상과 장소 이름표 자리
  const clothingPick = useRef<THREE.Object3D[]>([]);
  // 마을을 산책하는 이웃의 누르기 판정(산책 이웃 그리기가 채운다)
  const roamerPick = useRef<THREE.Object3D[]>([]);
  const clothingBuilt = useRef<ClothingModule.BuiltClothingFloor | null>(null);
  const clothingSelectedRef = useRef<string | null>(clothingSelected);
  const fittingFocusRef = useRef(clothingFittingFocus);
  fittingFocusRef.current = clothingFittingFocus;
  clothingSelectedRef.current = clothingSelected;
  const clothingLabels = useMemo(
    () =>
      Object.fromEntries(
        (Object.keys(CLOTHING_LABEL_POINTS) as ClothingPlaceId[]).map((id) => [
          id,
          new THREE.Vector3(CLOTHING_LABEL_POINTS[id].x, CLOTHING_LABEL_POINTS[id].y, CLOTHING_LABEL_POINTS[id].z)
        ])
      ) as Record<ClothingPlaceId, THREE.Vector3>,
    []
  );
  const shopLabels = useMemo(
    () =>
      Object.fromEntries(
        [
          ...(Object.keys(SHOP_LABEL_POINTS) as ShopPlaceId[]).map((id) => [id, new THREE.Vector3(SHOP_LABEL_POINTS[id].x, SHOP_LABEL_POINTS[id].y, SHOP_LABEL_POINTS[id].z)]),
          ...Object.values(RESIDENT_INTERIORS).flatMap((h) => [
            [h.exit.id, new THREE.Vector3(h.door.x, 0.55, h.door.z)],
            [h.id, new THREE.Vector3(h.stand.x, TALL_RESIDENTS.has(h.id) ? 2.7 : 2.3, h.stand.z)]
          ])
        ]
      ) as Record<PlaceId, THREE.Vector3>,
    []
  );
  // 마을 이름표 자리(문 위)
  const baseVillageScene = villageSceneOf(villageData);
  const villageLabels = useMemo(
    () =>
      Object.fromEntries(
        Object.values(baseVillageScene.places).map((place) => [place.id, new THREE.Vector3(place.labelPoint.x, place.labelPoint.y, place.labelPoint.z)])
      ) as Record<PlaceId, THREE.Vector3>,
    [baseVillageScene]
  );
  const editLiveRef = useRef(editLive);
  editLiveRef.current = editLive;
  /** 지금 편집 모습(매 프레임 직접 읽는 곳이 있으면 그것). */
  const currentEdit = () => (editLiveRef.current ? editLiveRef.current.current : editRef.current);

  useEffect(() => {
    scene.background = new THREE.Color(0x000000);
  }, [scene]);

  // 구역을 바꾸면 카메라가 새 자리로 바로 옮긴다(옛 자리에서 미끄러져 오지 않게)
  useLayoutEffect(() => {
    target.current.set(sim.x, groundLift(sim.x, sim.z), sim.z);
    cameraSpring.reset();
    dialogueCamera.current.npc = null;
  }, [area, villageLayoutKey, sim, cameraSpring, groundLift]);

  useEffect(() => {
    world.kit.applyToon(toon);
  }, [world, toon]);

  useEffect(() => () => disposeWorld(world, roomOnly), [world, roomOnly]);

  // 누르기 판정. 장면 부분이 다시 만들어질 때 새 것이 먼저 넣고 옛 것의 정리가 뒤에 돌 수 있어, 정리는 자기가 넣은 판정일 때만 지운다
  useEffect(() => {
    const pick = createPicker({ size, camera, raycaster, world, villageData: baseVillageScene, villageLabels, shopLabels, clothingLabels, areaRef, character, petHandle, villagePick, shopPick, clothingPick, roamerPick, roaming, currentEdit, outdoorEditingRef });
    pickRef.current = pick;
    return () => {
      if (pickRef.current === pick) pickRef.current = null;
    };
  }, [camera, size, raycaster, world, pickRef, baseVillageScene, villageLabels, shopLabels, roaming, clothingLabels]);


  // 일기 책상 의자(대체 모양과 가구 묶음). 가구 묶음은 나중에 불러와지므로 가끔 다시 찾는다.
  const chairs = useRef<{ list: THREE.Object3D[]; scannedAt: number }>({ list: [], scannedAt: -Infinity });
  useEffect(() => {
    chairs.current = { list: [], scannedAt: -Infinity };
  }, [world]);

  // 편집 모드: 가구를 편집 중인 배치대로 옮긴다. 가구 묶음은 나중에 불러와지므로 편집하는 동안 가끔 다시 옮긴다.
  // 편집을 마치면 지금 배치로 되돌린다(배치가 바뀌었으면 방을 다시 만들어 어차피 지금 배치다).
  const posed = useRef<{ layout: LobbyLayout | null; lifted: string | null; at: number; raised: LiftedObject[] }>({
    layout: null,
    lifted: null,
    at: 0,
    raised: []
  });
  useEffect(() => {
    posed.current = { layout: null, lifted: null, at: 0, raised: [] };
  }, [world]);
  // 바닥에 칠한 칸과 벽에 칠한 자리. 칠할 것이 바뀌면 매 프레임(다시 그리기를 기다리지 않고) 다시 만든다
  const markGroup = useMemo(() => new THREE.Group(), []);
  // 편집 모드에서만 보이는 격자(바닥 칸, 벽 반 칸)
  const editGrid = useMemo(buildEditGrid, []);
  useEffect(() => () => disposeEditGrid(editGrid), [editGrid]);
  const shownMarks = useRef<{ marks: EditMark[] | undefined; wallMarks: EditWallMark[] | undefined; zone: EditZone | null | undefined }>({
    marks: undefined,
    wallMarks: undefined,
    zone: undefined
  });

  // 창밖 장면·창문 빛이 따를 배치: 편집 중이면 놓인 배치(끄는 동안은 끌기 전 배치), 아니면 지금 배치
  const lightLayout = useRef<LobbyLayout>(activeLobbyLayout());
  // 고른 창문이 떠 있는 만큼(창밖 장면도 함께 옮긴다)
  const windowLift = useRef({ x: 0, y: 0, z: 0 });

  // GL 장면을 새로 지을 때 현재 구역이 처음 보이면 알린다(onRoomShown).
  // 방은 부분마다 모델이 장면에 들어오거나 못 읽어 대신 그리게 되면 끝난 것으로 센다.
  // 다 끝나면 화면이 준비 표시로 가린 동안 셰이더와 그림을 미리 준비하고(warmUpScenes), 프레임이 고르게 그려지면
  // (연달아 ROOM_SMOOTH_FRAMES 프레임이 각각 ROOM_SMOOTH_FRAME_S 안) 알린다. 다 끝난 때부터 ROOM_SHOW_LIMIT_S가 지나면 고르지 않아도 알린다.
  // 그 뒤로는 방을 다시 지어도 알리지 않는다(장면 부분이 새로 들어오면, 곧 GL 화면이 바뀌어 장면을 다시 지으면 다시 센다)
  const sceneReadiness = useRef({ settled: new Set<string>(), told: false, roomWarmed: false });
  // 장면을 새로 짓기 시작했음을 알린다(처음과 GL 화면이 바뀌어 장면을 다시 지을 때). 이 장면 부분이 들어올 때 한 번
  const sceneStart = useRef(onSceneStart);
  sceneStart.current = onSceneStart;
  const [roomDetailsReady, setRoomDetailsReady] = useState(false);
  const readyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useLayoutEffect(() => {
    sceneStart.current?.();
    return () => {
      if (readyTimer.current !== null) clearTimeout(readyTimer.current);
    };
  }, []);
  const outdoorScene = useRef<THREE.Scene | null>(null);
  const roomSettled = useCallback(() => {
    sceneReadiness.current.settled.add("room");
  }, []);
  const furnitureSettled = useCallback(() => {
    sceneReadiness.current.settled.add("furniture");
  }, []);
  const characterSettled = useCallback(() => {
    sceneReadiness.current.settled.add("character");
  }, []);
  // 방문마다 별도 준비 상태를 둬서 이전 방문의 콜백이 새 구역의 프레임을 감속하지 않게 한다.
  const visitKey = area === "village" ? `village:${villageLayoutKey ?? "default"}` : area;
  const visit = useMemo(() => ({ key: visitKey, pending: true, warmed: false, since: 0, smooth: 0, frames: 0 }), [visitKey]);
  const onReady = area === "village" ? onVillageReady : clothingFloorOf(area) ? onClothingReady : onShopReady;
  useFrame((state, delta) => {
    const shown = sceneReadiness.current;
    if ((shown.told && !visit.pending) || !shown.settled.has("character")) return;
    if (visit.pending && visit.key === "room") {
      if (!shown.settled.has("furniture") || (bakedShellRef.current && !shown.settled.has("room"))) return;
      if (!visit.warmed) {
        visit.warmed = true;
        try {
          // 방은 마을에 있는 동안에도 마운트되어 GL 자원이 유지된다.
          if (!shown.roomWarmed) {
            warmUpScenes(state.gl, state.camera, [state.scene, outdoorScene.current]);
            // 아직 장면에 없거나 숨은 날씨(마을 비·눈·꽃잎·낙엽·하늘 띠·무지개·별똥별, 창밖 빗줄기)도 첫 날씨 전환에서 끊기지 않게 함께 만든다
            warmUpStandIns(state.gl, state.camera, weatherStandIns.current?.() ?? [], state.scene);
            warmUpStandIns(state.gl, state.camera, warmUpStandInsOf(outdoorScene.current), outdoorScene.current);
            shown.roomWarmed = true;
          }
        } catch (error) {
          console.warn("[lobby3d] 방 셰이더·그림을 미리 준비하지 못했습니다", error);
        }
        return;
      }
      if (!framesSettled(visit, delta)) return;
      visit.pending = false;
      onRoomReady?.();
    } else if (visit.pending && visit.warmed && framesSettled(visit, delta)) {
      // 이동 중 GL이 재생성되어 플레이어가 목적지보다 늦게 들어온 경우.
      visit.pending = false;
      onReady?.();
    }
    if (visit.pending || shown.told) return;
    shown.told = true;
    readyTimer.current = setTimeout(() => {
      onRoomShown?.();
      setRoomDetailsReady(true);
    }, 0);
  });

  const onFailed = area === "village" ? onVillageFailed : clothingFloorOf(area) ? onClothingFailed : onShopFailed;
  const finishVisit = useCallback(() => {
    visit.warmed = true;
    if (!sceneReadiness.current.settled.has("character")) return;
    visit.pending = false;
    onReady?.();
  }, [visit, onReady]);
  const failVisit = useCallback(() => {
    visit.pending = false;
    onFailed?.();
  }, [visit, onFailed]);
  const residentNpc = useRef<BuiltNpc | null>(null);
  // 관계 톤 캐시 구독: 대화·화해·수첩 갱신 직후 10명 전원의 감정 표정·자세·시선 회피를 즉시 반영한다.
  const relationshipRevision = useSyncExternalStore(subscribeNpcRelationships, npcRelationshipsRevision, npcRelationshipsRevision);
  // settleKey가 바뀌면(꾸미기 '완료' 뒤) 방이 부드럽게 그려지는지 다시 센다
  const settle = useRef({ key: settleKey, since: 0, smooth: 0, told: true });
  useFrame((_, delta) => {
    const s = settle.current;
    if (s.key !== settleKey) {
      settle.current = { key: settleKey, since: 0, smooth: 0, told: settleKey === 0 };
      return;
    }
    if (s.told) return;
    s.since += delta;
    s.smooth = delta <= ROOM_SMOOTH_FRAME_S ? s.smooth + 1 : 0;
    if (s.smooth < ROOM_SMOOTH_FRAMES && s.since < ROOM_SETTLE_LIMIT_S) return;
    s.told = true;
    setTimeout(() => onRoomSettled?.(), 0);
  });

  const frameActivity = useRef<() => boolean>(() => false);
  useLayoutEffect(() => {
    frameActivity.current = () => {
      const editing = currentEdit();
      const follow = editing ? editing.focus ?? target.current : sim;
      const petVisible = petShown && !editing && !outdoorEditingRef.current && !clothingFittingFocus;
      const npc = residentNpc.current ?? clothingBuilt.current?.staff;
      const nowMs = Date.now();
      return !sceneReadiness.current.told || !settle.current.told || visit.pending ||
        sim.hasRenderActivity(nowMs) || Boolean(footEffects.current?.pool.active) || npcBumpFx.active(nowMs) || giftFx.active(nowMs) || Boolean(npc && npc.motion() !== "idle") ||
        (areaRef.current === "room" && (furnitureFx.busy() || Math.abs(cozyZoom.current - furnitureFx.cozyZoom(sim)) > 0.002)) ||
        Boolean(petVisible && pet?.hasRenderActivity(nowMs)) ||
        Math.abs(follow.x - target.current.x) + Math.abs(follow.z - target.current.z) + Math.abs(groundLift(sim.x, sim.z) - target.current.y) > 0.001 ||
        Boolean(editing?.dragging || editing?.lifted || clothingFittingFocus) || daylightActivity.busy(daylightState) ||
        cameraSpring.moving || cameraSpring.active !== Boolean(sim.dialogue && !editing && !clothingFittingFocus) || Boolean(npc?.turning()) ||
        daylightState.flash > 0 || Boolean(weatherActivity.current?.());
    };
  });
  const frameLoop = useRef<ReturnType<typeof startLobbyFrameLoop> | null>(null);
  useLayoutEffect(() => {
    if (!advance) return;
    // 렌더는 이 루프가 직접 그린다. R3F 내부 invalidate(속성 변경·저장소 변경 등)가 따로 프레임을
    // 만들어 60FPS 상한을 넘기지 못하게 internal.frames도 맡긴다.
    const loop = startLobbyFrameLoop(() => {
      const state = getRootState();
      // 새 GL 루트가 아직 활성화되기 전이거나 화면이 멈춘 동안은 그리지 않는다.
      if (!state.internal.active || state.frameloop === "never") return false;
      advance(performance.now() / 1000, true);
    }, () => frameActivity.current(), internal);
    frameLoop.current = loop;
    wakeRef.current = loop.wake;
    return () => {
      loop.stop();
      frameLoop.current = null;
      if (wakeRef.current === loop.wake) wakeRef.current = null;
    };
  }, [advance, getRootState, internal, wakeRef]);
  useLayoutEffect(() => {
    frameLoop.current?.setMode(paused ? "paused" : idleBehindSheet ? "idle" : "normal");
  }, [advance, getRootState, internal, wakeRef, paused, idleBehindSheet]);
  useLayoutEffect(() => {
    wakeRef.current?.();
  }, [wakeRef, area, size.width, size.height, settleKey, layoutKey, edit, outdoorEditing, outdoorPreview, daylightKey, meteorRequest, npcReaction,
    relationshipRevision, clothingSelected, clothingCurtainClosed, clothingFittingFocus, toon, wear, look, petShown]);

  // 같은 렌더 프레임의 문·창·모델이 모두 문턱 교대 후의 점유를 읽는다.
  useFrame((_, delta) => {
    if (area === "village") onFrame(Math.min(.05, delta), Date.now());
  }, -1);
  useFrame((_, delta) => {
    if (inRoom) paintShownFloor(world);
    const nowMs = Date.now();
    const dt = frameSeconds(delta);
    if (area !== "village") onFrame(dt, nowMs);
    const editing = currentEdit();
    if (inRoom) {
      if (editing?.marks !== shownMarks.current.marks || editing?.wallMarks !== shownMarks.current.wallMarks || editing?.zone !== shownMarks.current.zone) {
        drawEditMarks(markGroup, editing?.marks, editing?.wallMarks, editing?.zone);
        shownMarks.current = { marks: editing?.marks, wallMarks: editing?.wallMarks, zone: editing?.zone };
      }
      const want = editing?.layout ?? null;
      const lifted = editing?.lifted ?? null;
      if (want !== posed.current.layout || lifted !== posed.current.lifted || (want && nowMs - posed.current.at > 500)) {
        const raised = poseFurniture(scene, furniturePlacements(want ?? activeLobbyLayout()), lifted);
        posed.current = { layout: want, lifted, at: nowMs, raised };
      }
      liftObjects(posed.current.raised, nowMs / 1000, windowLift.current);
      if (!editing) lightLayout.current = activeLobbyLayout();
      else if (!editing.dragging) lightLayout.current = editing.layout;
    }
    if (character.current) character.current.group.visible = !editing;
    editGrid.visible = Boolean(editing);
    world.shadow.visible = !editing;
    const lift = character.current?.update(sim, dt, nowMs / 1000) ?? 0;
    bumpDust.current?.update(nowMs);
    // 선물 상자가 받는 사람 앞에 닿는 순간 반짝 소리
    if (giftFx.takeArrival(nowMs)) playSfx("giftReceive");
    giftMesh.current?.update(giftFx, nowMs);
    // 방 가구 상호작용 효과: 프레임마다 sim 상태로 입자·불빛·흔들림·의자를 직접 바꾼다
    if (inRoom) furnitureFx.update(sim, nowMs, dt, scene, Boolean(editing));
    // 바다 파도소리: 마을 밖에서 서 있는 자리의 해안 근접도를 알린다(자리가 바뀔 때만 계산하고, 볼륨은 소리 쪽에서 가려 바꾼다)
    if (areaRef.current === "village" && villageData.island && (sim.x !== oceanAt.current.x || sim.z !== oceanAt.current.z)) {
      oceanAt.current = { x: sim.x, z: sim.z };
      setVillageOceanProximity(coastProximityAt(sim.x, sim.z, villageData.shape));
    }
    footEffects.current?.update(delta, groundLift);
    // 라룹이 펫: 꾸미기·피팅 중에는 숨긴다(숨긴 동안은 믹서도 돌지 않는다)
    const petVisible = pet !== null && petShown && !editing && !outdoorEditingRef.current && fittingFocusRef.current === null;
    if (petHandle.current) {
      petHandle.current.setVisible(petVisible);
      if (pet && petVisible) petHandle.current.update(pet, dt);
    }
    // '들어가기' 때 의자를 책상 밑에서 뒤로 뺀다
    if (inRoom && chairs.current.list.length < 2 && nowMs - chairs.current.scannedAt > 1000) {
      const list: THREE.Object3D[] = [];
      scene.traverse((o) => {
        if (o.userData.chairBase) list.push(o);
      });
      chairs.current = { list, scannedAt: nowMs };
    }
    // 책상 앞쪽으로 뺀다
    if (inRoom) {
      const pull = sim.chairPull() * CHAIR.pull;
      for (const chair of chairs.current.list) {
        const base = chair.userData.chairBase as { x: number; z: number };
        chair.position.x = base.x + CHAIR.pullDir.x * pull;
        chair.position.z = base.z + CHAIR.pullDir.z * pull;
      }
    }
    // 도형 캐릭터 때와 같이, 몸이 들리면 그림자가 작아진다(들린 높이를 그때 단위 1.25로 나눠 같은 비율로).
    // 크기·들린 높이 단위는 라룹이 때 값을 플레이어 키 비율로 옮긴다
    const shrink = 1 - (lift / (1.25 * PLAYER_RATIO)) * 0.35;
    world.shadow.position.set(sim.x, 0.01 + groundLift(sim.x, sim.z), sim.z);
    world.shadow.scale.set(1.15 * PLAYER_RATIO * shrink, 0.8 * PLAYER_RATIO * shrink, 1);

    // 카메라: 따라갈 점(라룹이 자리)을 부드럽게 옮기고, 그 점으로 cameraPose가 정한 원근 카메라 자리를 그대로 쓴다.
    // 매 프레임 자리를 cameraPose가 정하므로 따라가는 도중에도 방 끝 너머는 보이지 않는다.
    const persp = camera as THREE.PerspectiveCamera;
    const aspect = size.width / Math.max(1, size.height);
    const follow = editing ? editing.focus ?? target.current : sim;
    const playerFeet = { x: sim.x, y: groundLift(sim.x, sim.z), z: sim.z };
    cameraSpring.follow(target.current, { x: follow.x, y: playerFeet.y, z: follow.z }, dt);
    // 피팅 중에는 라룹이 앞(매장 앞쪽)에서 전신을 크게 비춘다(피팅 창이 화면 아래쪽을 덮어 라룹이가 화면 위쪽에 오게 아래를 본다)
    const focus = fittingFocusRef.current;
    // 가구에 눕거나 앉으면 화면 폭을 줄여 포근하게 다가간다(방에서만, 꾸미기·"동작 줄이기"면 그대로). 다 따라가면 같은 폭을 써서 카메라 한계 계산을 다시 하지 않는다
    const cozyWant = inRoom && !editing ? furnitureFx.cozyZoom(sim) : 1;
    cozyZoom.current = damp(cozyZoom.current, cozyWant, 3, dt);
    if (Math.abs(cozyWant - cozyZoom.current) <= 0.002) cozyZoom.current = cozyWant;
    const shownViewWidth = cozyZoom.current === 1 ? viewWidthRef.current : Math.round(viewWidthRef.current * cozyZoom.current * 100) / 100;
    const basePose = focus ? fittingCameraPose(focus, aspect, FITTING_SHEET_COVER) : { ...cameraPose(target.current, shownViewWidth, aspect, editing ? ROOM_EDIT_VIEW : ROOM), near: CAMERA_NEAR };
    // NPC와 대화하는 동안: 두 사람이 화면 위쪽(아래는 대화창)에 함께 보이는 3/4 구도로 부드럽게 다가가고, 끝나면 평소 자리로 부드럽게 돌아온다
    const talk = editing || focus ? null : sim.dialogue;
    const talkCamera = dialogueCamera.current;
    let talkPose = null;
    if (talk) {
      // 라룹이 펫과의 대화(라룹이를 직접 눌렀을 때)도 아래 대화창으로 보이므로 NPC 대화와 같은 비율(PET_TALK_COVER)을 비운다
      // 혼잣말(외출 집 노크 뒤)은 플레이어 한 사람을 대화창 위 화면 가운데에 담는 클로즈업이다(마을 야외 땅 잘림 방지는 같다)
      const npc = { ...talk.npc, y: groundLift(talk.npc.x, talk.npc.z) };
      const others = talk.others?.map(p => ({ ...p, y: groundLift(p.x, p.z) })) ?? NO_BYSTANDERS;
      talkPose = talk.solo
        ? monologueCameraPose(playerFeet, npc, aspect, DIALOGUE_SHEET_COVER, currentArea() === "village")
        : dialogueCameraPose(
            playerFeet, npc,
            aspect,
            talk.npc.pet ? PET_TALK_COVER : DIALOGUE_SHEET_COVER,
            currentArea() === "village",
            others,
            // 마을 야외: 카메라→두 사람 시선을 나무·건물이 가리지 않는 옆 방향을 고른다
            currentArea() === "village" ? villageDialogueObstacles(villageData) : undefined
          );
      talkCamera.npc = npc;
      talkCamera.others = others;
      talkCamera.solo = Boolean(talk.solo);
    }
    const transition = cameraSpring.transition(basePose, talkPose, dt, sim.reduceMotion);
    // 섞는 도중의 자리도 두 사람의 머리·몸 구 밖에 두고, near가 두 사람과 따라다니는 라룹이 펫을 자르지 않게 줄인다
    const pose = cameraSpring.active && talkCamera.npc
      ? guardDialogueCamera(
          copyCameraPose(transition, talkCamera.out),
          talkCamera.solo ? [playerFeet] : [playerFeet, talkCamera.npc, ...talkCamera.others],
          pet && petVisible ? [{ x: pet.x, z: pet.z, y: groundLift(pet.x, pet.z), pet: true }] : NO_BYSTANDERS
        )
      : basePose;
    if (!cameraSpring.active) {
      talkCamera.npc = null;
      talkCamera.others = NO_BYSTANDERS;
      talkCamera.solo = false;
    }
    // 건너가는 선물 상자가 카메라 쪽에 있어도 near가 자르지 않게 한다(재생 중일 때만)
    const giftBox = giftMesh.current?.group.children[0];
    const near = giftBox?.visible ? Math.min(pose.near, giftSafeNear(pose, giftBox.position, giftBox.scale.x)) : pose.near;
    if (Math.abs(persp.fov - pose.fovDeg) > 0.01 || Math.abs(persp.aspect - aspect) > 0.001 || Math.abs(persp.near - near) > 0.001) {
      persp.fov = pose.fovDeg;
      persp.aspect = aspect;
      persp.near = near;
      persp.updateProjectionMatrix();
    }
    camera.position.set(pose.position.x, pose.position.y, pose.position.z);
    camera.lookAt(pose.lookAt.x, pose.lookAt.y, pose.lookAt.z);
    camera.updateMatrixWorld();
    // 둥근 지평선: 마을 야외에서만 켠다(가운데는 카메라가 보는 바닥 점이라 라룹이 둘레는 거의 평평하다). 실내·피팅은 0이라 평평하다.
    // 셰이더는 함께 쓰는 유니폼 값만 바뀌므로 다시 컴파일하지 않는다. 시야 판정 공은 곡률이 바뀐 프레임에만 다시 맞춘다
    const curveChanged = updateSceneCurve(currentArea(), Boolean(focus), pose.lookAt);
    curveCulling.current.update(scene, curveChanged);
    // 카메라 가림 디더: 마을 야외(꾸미기·피팅이 아님)일 때 켠다. 건물은 마을 그리기가(원뿔 안 세기), 건물·나무 셰이더는 시선 원뿔 유니폼을 읽는다.
    // NPC 대화 카메라로 들어가고 나오는 동안은 시선 원뿔을 대화하는 사람들(플레이어·이웃) 가운데로 옮기고 넓혀, 카메라 앞 나무가 두 사람을 가리지 않게 옅게 한다
    const villageArea = currentArea() === "village";
    const talkPeople = talkCamera.npc && cameraSpring.active && !talkCamera.solo
      ? [playerFeet, talkCamera.npc, ...talkCamera.others]
      : undefined;
    updateOcclusionView(
      villageArea && !editing && !focus,
      pose.position,
      pose.lookAt,
      playerFeet,
      dt,
      { leftVillage: !villageArea, people: talkPeople }
    );

    // 말풍선(플레이어·펫)은 움직이므로 매 프레임 투영하되 벡터·결과 객체는 재사용한다.
    // 정적 이름표(장소 라벨·상품 이름표)는 카메라 상태·구역·화면 크기가 바뀔 때만 다시 투영하고, 정지 중에는 지난 결과를 그대로 쓴다.
    const ov = overlayView.current;
    projectToScreen(character.current?.bubblePoint() ?? bubbleFallback.set(sim.x, playerFeet.y + BUBBLE_HEIGHT, sim.z), camera, size.width, size.height, ov.bubble);
    const bubble = ov.bubble;
    const areaNow = areaRef.current;
    const selectedId = clothingSelectedRef.current;
    const staticLabels = labelCache.current.get(
      camera,
      size.width,
      size.height,
      [areaNow, world, labelLayout, roomPlaceIds(), villageLabels, shopLabels, clothingLabels, selectedId, clothingBuilt.current],
      () => {
        const labels: Partial<Record<PlaceId, { x: number; y: number }>> = {};
        const toScreen = (v: THREE.Vector3) => {
          const at = { x: 0, y: 0 };
          projectToScreen(v, camera, size.width, size.height, at);
          return at;
        };
        if (areaNow === "village") {
          // 지금 마을 데이터에 없는 장소(예: 시청이 없는 예전 배치)는 건너뛴다
          for (const id of VILLAGE_MARK_IDS) if (villageLabels[id]) labels[id] = toScreen(villageLabels[id]);
        } else if (areaNow === "shop" || isResidentInterior(areaNow)) {
          const ids = areaNow === "shop" ? SHOP_MARK_IDS : RESIDENT_INTERIORS[areaNow].labelIds;
          for (const id of ids) labels[id] = toScreen(shopLabels[id]);
        } else if (clothingFloorOf(areaNow)) {
          for (const id of CLOTHING_PLACE_IDS[clothingFloorOf(areaNow)!]) labels[id] = toScreen(clothingLabels[id]);
        } else {
          for (const id of roomPlaceIds()) {
            const point = world.labelPoints[id];
            if (point) labels[id] = toScreen(point);
          }
        }
        // 옷집에서 선택한 상품의 이름표 자리(그 진열대 textAnchor). 이 층에 없거나 화면 뒤면 null
        let productLabel: { x: number; y: number } | null = null;
        if (selectedId && clothingFloorOf(areaNow)) {
          const point = clothingBuilt.current?.textAnchorPoint(selectedId) ?? null;
          if (point) {
            const at = { x: 0, y: 0 };
            if (projectToScreen(point, camera, size.width, size.height, at) < 1) productLabel = at;
          }
        }
        return { labels, productLabel };
      }
    );
    const labels = staticLabels.labels;
    const productLabel = staticLabels.productLabel;
    let petBubble: { x: number; y: number } | null = null;
    if (petVisible && petHandle.current) {
      projectToScreen(petHandle.current.bubblePoint(petPoint), camera, size.width, size.height, ov.pet);
      petBubble = ov.pet;
    }
    onOverlayFrame?.(bubble, labels, productLabel, petBubble);

    // 초당 프레임 수, 말풍선·이름표 위치(초당 약 15번 보낸다)
    const f = fps.current;
    f.frames += 1;
    if (nowMs - f.since >= 1000) {
      f.value = Math.round((f.frames * 1000) / Math.max(1, nowMs - f.since));
      f.frames = 0;
      f.since = nowMs;
    }
    if (nowMs - f.lastSent >= 66) {
      f.lastSent = nowMs;
      // 소비자(튜토리얼)가 보관하므로 재사용 객체가 아닌 복사본을 넘긴다
      onProject({ bubble: { x: bubble.x, y: bubble.y }, labels, fps: f.value });
    }
  });

  return (
    <>
      {/* react-three-fiber의 three 객체 속성(object)이라 RN 린트 규칙이 모르는 속성으로 본다. */}
      {/* eslint-disable-next-line react/no-unknown-property */}
      <primitive object={world.root} />
      {/* eslint-disable-next-line react/no-unknown-property */}
      <primitive object={roomOnly} attach={attachRoomParts} visible={inRoom}>
        {/* eslint-disable-next-line react/no-unknown-property */}
        <primitive object={markGroup} />
        {/* eslint-disable-next-line react/no-unknown-property */}
        <primitive object={editGrid} />
        <DaylightRig
          key={`daylight-${layoutKey}`}
          active={inRoom}
          state={daylightState}
          daylight={daylight}
          ambient={world.ambient}
          sun={world.sun}
          roomTint={roomTint}
          lightLayout={lightLayout}
        />
        <BakedFurnitureErrorBoundary onFailed={furnitureSettled}>
          <Suspense fallback={null}>
            <BakedFurniture
              key={`furniture-${layoutKey}`}
              active={windowActive}
              layout={furnitureLayout}
              added={addedPieces}
              fallback={world.furniture}
              daylight={daylightState}
              lightLayout={lightLayout}
              windowLift={windowLift}
              outdoorRef={outdoorScene}
              loadOutdoorTrees={loadOutdoorTrees ?? roomDetailsReady}
              onOutdoorTreesReady={gl ? warmOutdoor : undefined}
            />
            <Settled onSettled={furnitureSettled} />
          </Suspense>
        </BakedFurnitureErrorBoundary>
        {/* 구운 방 껍데기는 기본 방·기본 벽지·바닥 전용이다(넓힌 집·다른 벽지·바닥은 코드로 지은 방에 그 그림을 칠한다) */}
        {bakedShell ? (
          <BakedRoomErrorBoundary onFailed={roomSettled}>
            <Suspense fallback={null}>
              <BakedRoom fallback={world.shell} tint={roomTint} />
              <Settled onSettled={roomSettled} />
            </Suspense>
          </BakedRoomErrorBoundary>
        ) : null}
      </primitive>
      {inRoom && roomIdle && villagePreparation && villagePreparation.readySeason !== daylight.season ? (
        <RoomVillagePrewarm key={villageLayoutKey} data={baseVillageScene} preparation={villagePreparation} season={daylight.season} idle={roomIdle} />
      ) : null}
      {/* 날씨 묶음은 한 번 짓고 계속 둔다(마을에서만 장면에 붙인다). 마을에 다시 들어올 때 셰이더·그림을 다시 만들지 않는다 */}
      <VillageWeather daylight={daylightState} active={area === "village"} activity={weatherActivity} standIns={weatherStandIns} meteorRequest={meteorRequest} />
      {area === "village" ? (
        <VillageLayer key={villageLayoutKey} preparation={villagePreparation} villageData={villageData} sim={sim} daylight={daylightState} pickTargets={villagePick} weatherStandIns={weatherStandIns} awayHouses={awayHouses} residentDoors={roaming?.doorAngles} suggestionBoard={suggestionBoard} homeExterior={homeExterior} outdoorPreview={outdoorPreview} outdoorPreviewLive={outdoorPreviewLive} onReady={finishVisit} onFailed={failVisit} />
      ) : null}
      {area === "village" && roaming ? (
        <RoamersLayer roaming={roaming} kit={world.kit} outline={toon.outline} pickTargets={roamerPick}
          lookAt={character} motion={sim} reaction={npcReaction} raining={isRainy(daylight.weather.condition)} relationshipTone={npcRelationshipTone} />
      ) : null}
      {isResidentInterior(area) ? (
        <ResidentLayer key={area} occupied={!awayHouses?.has(area)} area={area} daylight={daylightState} kit={world.kit} outline={toon.outline} pickTargets={shopPick}
          keeperRef={residentNpc} lookAt={character} npcCue={sim} reaction={npcReaction} relationshipTone={npcRelationshipTone(RESIDENT_INTERIORS[area].id)} onGreeted={onNeighborGreeted} onReady={finishVisit} onFailed={failVisit} />
      ) : null}
      {area === "shop" ? (
        <ShopLayer daylight={daylightState} kit={world.kit} outline={toon.outline} pickTargets={shopPick} lookAt={character} npcCue={sim} reaction={npcReaction} relationshipTone={npcRelationshipTone("arthur")} onReady={finishVisit} onFailed={failVisit} />
      ) : null}
      {clothingFloorOf(area) ? (
        <ClothingLayer
          key={area}
          floor={clothingFloorOf(area)!}
          daylight={daylightState}
          pickTargets={clothingPick}
          builtRef={clothingBuilt}
          selected={clothingSelected}
          curtainClosed={clothingCurtainClosed === clothingFloorOf(area)}
          fittingCut={clothingFittingFocus !== null}
          kit={world.kit}
          outline={toon.outline}
          lookAt={character}
          npcCue={sim}
          reaction={npcReaction}
          relationshipTone={npcRelationshipTone("chloe")}
          onReady={finishVisit}
          onFailed={failVisit}
        />
      ) : null}
      <CharacterErrorBoundary onFailed={characterSettled}>
        <Suspense fallback={null}>
          <Character kit={world.kit} outline={toon.outline} handleRef={character} wear={wear} look={look} onFootstep={onFootstep} groundLift={groundLift} />
          <Settled onSettled={characterSettled} />
        </Suspense>
      </CharacterErrorBoundary>
      {/* 라룹이 펫은 따로 불러온다(늦거나 불러오지 못해도 방·플레이어가 뜨는 것을 기다리게 하지 않는다) */}
      {pet && roomDetailsReady ? (
        <PetErrorBoundary>
          <Suspense fallback={null}>
            <Pet kit={world.kit} outline={toon.outline} handleRef={petHandle} shadowSource={world.shadow} onVisualReady={warmPet} groundLift={groundLift} />
          </Suspense>
        </PetErrorBoundary>
      ) : null}
    </>
  );
}

/** 피팅 창이 덮는 화면 아래 비율(창 높이 52%와 아래 여백). 피팅 카메라가 라룹이 전신을 그 위에 넣는다. */
const FITTING_SHEET_COVER = 0.53;
/** 평소 카메라의 가까운 자르는 면(Canvas camera near와 같다). */
const CAMERA_NEAR = 1;
/** 대화 카메라 near가 지킬 구경꾼(라룹이 펫)이 없을 때. 매 프레임 새 배열을 만들지 않는다. */
const NO_BYSTANDERS: readonly DialoguePerson[] = [];

const styles = StyleSheet.create({
  fill: {
    flex: 1
  }
});
