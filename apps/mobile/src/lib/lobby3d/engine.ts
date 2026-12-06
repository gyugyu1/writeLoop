// 3D 로비(라이트루프의 방)의 동작 규칙. 3D 그리기와 떨어져 있어 테스트에서 바로 부를 수 있다.
// 실제 구현은 engine/ 아래 모듈에 나뉘어 있고, 이 파일은 예전 import 경로를 지키는 입구다.
//   types → room-state → marks → area → zones/pathfinding/camera → layout → motion → sim (한 방향으로만 가져온다)

export type {
  ActionType,
  AreaSize,
  ClosetPlaceId,
  ClothingPlaceId,
  FloorPoint,
  LobbyArea,
  MarkId,
  MarkInfo,
  PlaceId,
  PointerHit,
  ShopPlaceId
} from "./engine/types";
export { isClosetPlaceId } from "./engine/types";
export { ROOM, ROOM_BOUNDS, VILLAGE_BOUNDS } from "./engine/room-state";
export {
  awayHouseMonologue,
  CLOSET_GUEST_PROMPT,
  CLOSET_PROMPT,
  CLOTHING_CHECKOUT_GUEST_PROMPT,
  CLOTHING_CHECKOUT_PROMPT,
  CLOTHING_MARKS,
  MARKS,
  MENU_FOR_MARK,
  ROOM_MARK_IDS,
  SHOP_CHECKOUT_PROMPT,
  SHOP_GREET_PROMPT,
  SHOP_MARKS,
  SHOP_MARK_IDS,
  VILLAGE_MARKS,
  VILLAGE_MARK_IDS,
  applyVillageData,
  hasPlaceBubble,
  isAwayNeighborHouse,
  markInfo,
  roomPlaceIds,
  setAwayNeighborHouses,
  setClosetSignedIn,
  shopSlotPrompt
} from "./engine/marks";
export { SOLID_TILES, activeBounds, activeExitCorridor, activePlaceIds, activeSize, applyArea, clothingFloorOf, currentArea, exitCorridorOf, exitCorridorOfPlace } from "./engine/area";
export { MARK_ZONE_RADIUS, markZoneAt, markZoneCenter, placeZoneAt, zoneReachesWall } from "./engine/zones";
import { findPath as findPathImpl, reachableGoals as reachableGoalsImpl } from "./engine/pathfinding";
export { BODY_RADIUS, isBlocked, isClearLine, isFree, nearestOpenSpot, nearestReachableSpot } from "./engine/pathfinding";
// 테스트가 jest.spyOn(engine, "findPath")로 바꿀 수 있어야 하므로 값을 덮어쓸 수 있는 export로 둔다(export { } from 은 getter라 덮어쓸 수 없다)
export const findPath: typeof findPathImpl = findPathImpl;
export const reachableGoals: typeof reachableGoalsImpl = reachableGoalsImpl;
export { headingTo, lerpAngle } from "./engine/math";
export {
  DIALOGUE_BLEND_SECONDS,
  DIALOGUE_BODY_SPHERES,
  DIALOGUE_PET_BODY,
  DIALOGUE_SHEET_COVER,
  DIALOGUE_VIEW,
  FITTING_VIEW,
  PET_TALK_COVER,
  ROOM_EDIT_VIEW,
  VIEW_WIDTH_DEFAULT,
  VIEW_WIDTH_MAX,
  VIEW_WIDTH_MIN,
  VILLAGE_VIEW,
  blendCameraPose,
  cameraPose,
  clampViewWidth,
  dialogueCameraDirection,
  seatedDialogueDirection,
  SEATED_FRONT_MAX_DEG,
  dialogueDirectionCandidates,
  dialogueSightBlockers,
  DIALOGUE_AVOID_MAX_OFF_PERP_DEG,
  bottomGroundDepth,
  dialogueCameraPose,
  dialogueSafeNear,
  fittingCameraPose,
  guardDialogueCamera,
  monologueCameraPose,
  monologueFacePoint,
  MONOLOGUE_SIDE_ANGLE,
  roomFitViewWidth,
  stepDialogueBlend,
  type CameraPose,
  type DialoguePerson,
  type IndoorView
} from "./engine/camera";
export { CHAIR, activeLobbyLayout, applyLobbyLayout, applyRoom } from "./engine/layout";
export {
  ACTION_SECONDS,
  BOOK_TURN_BACK_SECONDS,
  HOLD_MS,
  LARGE_MOTIONS,
  NPC_CHATTER_MS,
  NPC_FAREWELL_MS,
  POKE_LINES,
  RUN_SPEED,
  SCENE_FOR_MARK,
  SCENE_IN_SECONDS,
  SCENE_OUT_SECONDS,
  SIT_AFTER_MS,
  SIT_DOWN_SECONDS,
  SPRINT_SPEED,
  STAND_UP_SECONDS,
  TAP_MAX_MOVE_PX,
  INDOOR_MOVE,
  VILLAGE_MOVE,
  moveProfileFor,
  moveSpeedForDistance,
  type MoveProfile,
  type PostureKind,
  type SceneKind,
  type ScenePhase,
  type SceneState
} from "./engine/motion";
export {
  DESK_FOCUS_BUTTON,
  DESK_FOCUS_LINE,
  DIALOGUE_MOTION_MS,
  FURNITURE_LINES,
  LobbySim,
  type FurnitureCue,
  type LobbySettings,
  type LobbySnapshot
} from "./engine/sim";
export { BODY, bodyContactAt, contactDistance, resolveBodies, separateFromBodies, type BodyCircle, type BodyContact } from "./engine/bodies";
export {
  DESK_STEP_SHARE,
  FURNITURE_IN_SECONDS,
  FURNITURE_OUT_SECONDS,
  SLEEP_CLIP_SECONDS,
  furnitureLift,
  furniturePhaseSeconds,
  furnitureProgress,
  furnitureSpot,
  furnitureTilt,
  isRestKind,
  type FurnitureUsePhase,
  type FurnitureUseState
} from "./engine/furniture-use";
export {
  DOOR_BUILDINGS,
  DOOR_ENTER_SECONDS,
  DOOR_KNOCK_AWAY_SECONDS,
  DOOR_KNOCK_AWAY_TAPS,
  DOOR_KNOCK_SECONDS,
  DOOR_KNOCK_TAPS,
  DOOR_EXIT_CLOSE_SFX_SECONDS,
  DOOR_EXIT_SECONDS,
  DOOR_OPEN_ANGLE,
  DOOR_PUSH_SECONDS,
  DOOR_WALK_IN_DEPTH,
  DOOR_WALK_SECONDS,
  doorAngleOf,
  doorBuildingOfArea,
  doorBuildingOfNode,
  doorInsidePoint,
  doorNodeName,
  doorEnterSeconds,
  doorKnockSeconds,
  doorKnockTapTimes,
  doorOpenCurve,
  doorwayPose,
  knockArmPose,
  type DoorBuildingId,
  type DoorwayMotion,
  type DoorwayPose
} from "./engine/doorway";
