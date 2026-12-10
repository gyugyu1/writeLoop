import { SHOPKEEPER_GREETING, SHOPKEEPER_GREETING_MS } from "../shop";
import { activeSize, activeSolid, currentArea } from "./area";
import type { DialoguePerson } from "./camera";
import { doorwayPose, type DoorBuildingId, type DoorwayMotion } from "./doorway";
import { BODY, bodyContactAt, contactDistance, resolveBodies, separateFromBodies, type BodyCircle, type BodyContact } from "./bodies";
import { CHAIR } from "./layout";
import { hasPlaceBubble, markInfo } from "./marks";
import { easeInOut, headingTo, lerpAngle, lerpPoint, pathLength } from "./math";
import {
  ACTION_SECONDS,
  BOOK_OPEN_FROM,
  BOOK_PUT_REACH,
  BOOK_REACH_SECONDS,
  BOOK_TURN_BACK_SECONDS,
  CHAIR_SIT_SECONDS,
  CHAIR_STEP_SECONDS,
  HOLD_MS,
  LARGE_MOTIONS,
  NPC_CHATTER_MS,
  POKE_LINES,
  SCENE_FOR_MARK,
  SCENE_IN_SECONDS,
  SCENE_OUT_SECONDS,
  SIT_AFTER_MS,
  SIT_DOWN_SECONDS,
  STAND_UP_SECONDS,
  TAP_MAX_MOVE_PX,
  moveProfileFor,
  moveSpeedForDistance,
  type PostureKind,
  type SceneState
} from "./motion";
import { BODY_RADIUS, findPath, isClearLine, isFree, nearestOpenSpot, nearestReachableSpot } from "./pathfinding";
import { activeLobbyLayout } from "./layout";
import {
  furnitureInteractionEvent,
  furnitureUseTarget,
  type FurnitureInteractionEvent,
  type FurnitureUseTarget
} from "../furniture-interactions";
import {
  furnitureLift,
  furniturePhaseSeconds,
  furnitureProgress,
  furnitureSpot,
  furnitureTilt,
  isRestKind,
  startFurnitureUse,
  type FurnitureUseState
} from "./furniture-use";
import type { ActionType, FloorPoint, PlaceId, PointerHit } from "./types";
import { placeZoneAt } from "./zones";

/**
 * 걷는 길 끼임 가드(2026-12-06 2차 실기기 QA N-3: 지도 자동 걷기가 연못 가장자리에서 25초 멈췄다).
 * 다음 점으로 가는 곧은 줄이 물·벽 모서리를 지나면, 가속으로 길에서 조금 벗어난 라룹이가 가장자리에 붙어 x·z 어느 쪽으로도 미끄러지지 못한다.
 * 눌러 걸어가는 길(끌기 아님)이 seconds 동안 가는 점 쪽으로 그동안 가려던 거리의 progress 몫도 나아가지 못하면 지금 자리에서 길 끝까지 길을 다시 찾고,
 * maxReplans번 다시 찾아도 나아가지 못하거나 길이 없으면 걷기를 풀고 멈춘다. NPC 몸에 막힌 것은 먼저 비집고 지나가기(BODY.squeezeAfterS)가 푼다.
 *
 * 나아감은 프레임마다가 아니라 seconds 창의 처음 자리에서 잰 순전진으로 본다(2026-12-07 3차 실기기 QA N-3: 나무에 물 주는 이웃과 건물 사이에서 25초 넘게 멈췄다).
 * 서 있는 NPC 몸과 나무·벽 사이에 끼면 몸 둘레로 밀려났다 다시 들어가기를 몇 프레임마다 되풀이해, 프레임 하나만 앞으로 가도 타이머가 처음으로 돌아가 가드가 끝내 돌지 않았다.
 */
export const PATH_STUCK = { seconds: 1.2, progress: 0.25, maxReplans: 2 } as const;

/** 끼여 길을 다시 찾을 때 곁에 있다고 볼 NPC 몸: 닿는 거리(contactDistance)보다 이만큼(칸) 안. 몸 둘레와 막힌 칸 사이 틈에서 닿지 않고 막힌 때도 들어간다. */
const PATH_STUCK_NEAR_BODY = 0.35;

/**
 * 지금 막힌 칸에 NPC 몸 자리를 더한 막힌 칸(끼여 길을 다시 찾을 때만 쓴다). 몸 둘레(닿는 거리 − 라룹이 몸 반지름)에 걸친 칸을 막되,
 * 지금 선 칸은 막지 않는다(길 찾기가 시작 칸에서 나간다). 1칸 격자(마을·방) 기준이고, 잘게 나눈 격자도 칸 번호를 같은 규칙으로 고른다.
 */
function solidWithBodies(bodies: readonly BodyCircle[], here: FloorPoint): Set<string> {
  const solid = new Set(activeSolid());
  const cell = activeSize().cell ?? 1;
  const hereKey = `${Math.floor(here.x / cell)},${Math.floor(here.z / cell)}`;
  for (const b of bodies) {
    const radius = contactDistance(b) - BODY_RADIUS;
    for (let c = Math.floor((b.x - radius) / cell); c <= Math.floor((b.x + radius) / cell); c += 1) {
      for (let r = Math.floor((b.z - radius) / cell); r <= Math.floor((b.z + radius) / cell); r += 1) {
        // 칸(사각형)에서 몸 가운데까지 가장 가까운 거리가 반지름 안이면 막는다
        const gx = Math.max(c * cell - b.x, 0, b.x - (c + 1) * cell);
        const gz = Math.max(r * cell - b.z, 0, b.z - (r + 1) * cell);
        const key = `${c},${r}`;
        if (Math.hypot(gx, gz) < radius && key !== hereKey) solid.add(key);
      }
    }
  }
  return solid;
}

/** 나아감을 재는 창: 연 때의 가는 점과 그 점까지 남은 거리, 창 동안 가려던 거리의 합, 연 지 지난 시간(초), 멈춰 둔 시간(초). */
interface ProgressWindow {
  goal: FloorPoint;
  startDistance: number;
  wanted: number;
  seconds: number;
  held: number;
}

/**
 * 이번 프레임을 창에 더한다(가는 점이 바뀌었으면 새로 연다). 창이 seconds를 채우면 순전진이 가려던 거리의 ratio 몫보다 작은지(막힘)를 돌려주고 창을 닫는다.
 * hold면 이번 프레임은 더하지 않고 창을 멈춰 둔다. 멈춰 둔 시간이 maxHold를 넘으면 hold여도 더한다(다른 가드에 끝없이 미루지 않게).
 */
function stepProgressWindow(
  window: ProgressWindow | null,
  goal: FloorPoint,
  before: FloorPoint,
  after: FloorPoint,
  wanted: number,
  step: number,
  seconds: number,
  ratio: number,
  hold = false,
  maxHold = 0
): { window: ProgressWindow | null; blocked: boolean } {
  const open = window && window.goal === goal ? window : { goal, startDistance: Math.hypot(goal.x - before.x, goal.z - before.z), wanted: 0, seconds: 0, held: 0 };
  if (hold && open.held < maxHold) {
    open.held += step;
    return { window: open, blocked: false };
  }
  open.wanted += wanted;
  open.seconds += step;
  if (open.seconds < seconds) return { window: open, blocked: false };
  const progress = open.startDistance - Math.hypot(goal.x - after.x, goal.z - after.z);
  return { window: null, blocked: progress < open.wanted * ratio };
}

export interface LobbySettings {
  /** 걷기 모드 속도(칸/초). 갈 길이 4칸 미만일 때의 속도다(달리기 속도는 moveSpeedForDistance가 정한다). */
  speed: number;
  /** 돌아서는 빠르기(클수록 빨리 돈다). */
  turn: number;
}

export interface LobbySnapshot {
  x: number;
  z: number;
  heading: number;
  speed: number;
  moving: boolean;
  dragging: boolean;
  arrived: PlaceId | null;
  /** 지금 장소 안내(글·버튼)를 보이는 장소. 도착했거나 구역 안이면 걷는 중에도 그 장소다. 아래 메뉴 강조에 쓴다. */
  place: PlaceId | null;
  action: { type: ActionType; t: number } | null;
  posture: { kind: PostureKind; t: number } | null;
  /** 장소에서 '들어가기'를 누른 뒤의 동작. 없으면 null. */
  scene: SceneState | null;
  bubbleText: string;
  bubbleButton: string | null;
  /** 말풍선이 기본 말이나 로비 인사인지(장소 안내·짧은 말이 아님). 이어 쓰기 버튼을 붙이는 곳이다. */
  idleBubble: boolean;
  /** 가구점 아서의 말풍선 글(아서 머리 위). 없으면 빈 글. */
  npcText: string;
  /** 방 가구 상호작용(눕기·앉기 등). 없으면 null. */
  furniture: { itemId: string; kind: FurnitureUseState["kind"]; phase: FurnitureUseState["phase"] } | null;
}

/** 조명 켜기·물주기처럼 한 번 하는 가구 연출의 신호(3D 효과가 시각으로 그린다). */
export interface FurnitureCue {
  /** 늘어나는 번호(새 신호인지 본다). */
  seq: number;
  itemId: string;
  kind: FurnitureUseState["kind"];
  /** 효과 자리(바닥 좌표)와 높이. */
  x: number;
  z: number;
  y: number;
  atMs: number;
  /** toggleLight만: 켰는지. */
  lightOn?: boolean;
}

/** 책상에 앉아 있을 때 말풍선(집중 모드)과 버튼(바로 일기 쓰기). */
export const DESK_FOCUS_LINE = "집중 모드! 지금 일기를 써 볼까?";
export const DESK_FOCUS_BUTTON = "일기 쓰기";
/** 가구 연출 한마디. */
export const FURNITURE_LINES = {
  lie: "포근해… 잠깐 쉬어 갈래",
  lightOn: "불을 켰어. 아늑하다!",
  lightOff: "불을 껐어",
  water: "쑥쑥 자라라!"
} as const;

interface PointerState {
  sx: number;
  sy: number;
  t: number;
  hit: PointerHit;
}


const NO_FURNITURE_EVENTS: FurnitureInteractionEvent[] = [];

/** 대화를 시작·마친 뒤 카메라 전환과 몸 돌리기가 끝나도록 그리기를 이어 가는 시간(밀리초). */
export const DIALOGUE_MOTION_MS = 1600;

export class LobbySim {
  x = 4.2;
  z = 6.2;
  vx = 0;
  vz = 0;
  heading = 0;
  // 기본 걷기 모드 속도(칸/초). 먼 곳은 달려가므로 걷기는 3.2에서 2.4로 늦췄다(2026-11-23 사용자 결정, 작업 137).
  settings: LobbySettings = { speed: 2.4, turn: 10 };
  reduceMotion = false;
  action: { type: ActionType; t: number } | null = null;
  private actionSource: "player" | "entry" = "player";
  arrived: PlaceId | null = null;
  dragging = false;
  /**
   * NPC 몸(마을 산책 이웃·이웃 집·가게 점원). 화면이 프레임마다 update 전에 채운다. 플레이어는 이 원을 뚫지 못하고 둘레를 따라 미끄러진다.
   * 대화 중(dialogue)에는 보지 않는다(대화 카메라·마주 보기를 흔들지 않게).
   */
  bodies: readonly BodyCircle[] = [];
  /** 이번 프레임에 닿은 NPC 몸과 그쪽으로 밀고 있는지(없으면 null). 화면이 부딪힘 반응을 정할 때 읽는다. */
  bodyContact: BodyContact | null = null;
  /** 눌러 걸어가며 NPC 몸을 밀고 있는 동안의 나아감 창. BODY.squeezeAfterS 동안 거의 못 나아갔으면 그 NPC 사이를 비집고 지나간다. */
  private bodyWindow: ProgressWindow | null = null;
  /**
   * 비집고 지나가는 중인 NPC 몸(겹침에서 벗어날 때까지 그 몸은 보지 않는다). 좁은 길을 NPC가 막아 끼이지 않게 한다.
   * 아직 겹친 적이 없으면(몸 둘레와 막힌 칸 사이 틈에서 닿기 직전에 막혔으면) 겹쳐 들어가거나 BODY.squeezeAfterS가 지날 때까지 기다린다.
   */
  private squeezing: string | null = null;
  private squeezeEntered = false;
  private squeezeSeconds = 0;
  /** 눌러 걸어가는 길의 나아감 창과, 이번 길에서 끼여 길을 다시 찾은 횟수(PATH_STUCK). */
  private pathWindow: ProgressWindow | null = null;
  private pathReplans = 0;
  /** 가장 최근에 바닥을 향해 걸으려다 충돌한 시각. 펫이 드문 간격으로만 읽는다. */
  blockedMovementAt = -Infinity;
  /** 앉기 자세(서 있으면 null). 앉아 있는 동안과 일어나는 동안은 걷기·동작이 기다린다. */
  posture: { kind: PostureKind; t: number } | null = null;
  /** 장소에서 '들어가기'를 누른 뒤의 동작. 하는 동안은 걷기·누르기·앉기가 기다린다. */
  scene: SceneState | null = null;
  /** 들어가기 전에 서 있던 자리(돌아올 곳). */
  private sceneFrom: FloorPoint | null = null;
  /** 들어가기 동작이 끝나 판을 열 때가 된 장소. 화면이 한 번 가져간다. */
  private sceneEntered: PlaceId | null = null;
  /** 들어가기 동작 중에 온 인사의 동작. 제자리로 돌아온 뒤 한다. */
  private greetAfterScene: ActionType | null = null;
  private path: FloorPoint[] = [];

  /**
   * 마을 건물 문 드나들기 연출(들어갈 때 문을 밀어 열고 걸어 들어가기, 나올 때 걸어 나오며 문 닫기). 없으면 null.
   * 하는 동안은 자리·방향·걷는 빠르기를 연출이 정하고, 말풍선을 거둔다. 다른 자리에 세우면(placeAt) 끝난다.
   */
  doorway: DoorwayMotion | null = null;
  /**
   * 마을 그리기가 잰 건물 문의 세계 좌표: 닫힌 경첩 면의 z와 안쪽으로 걸어 들어갈 깊이(모델 깊이 × 건물 배율).
   * 아직 재지 않은 건물은 화면이 마을 데이터(문 가운데 앞면, 모델 깊이)로 대신한다.
   */
  doorFrames: Partial<Record<DoorBuildingId, { front: number; depth: number }>> = {};
  /** 걸어갈 길이 남아 있는지(누른 곳으로 가는 중). */
  get walking(): boolean {
    return this.path.length > 0;
  }
  get walkDestination(): Readonly<FloorPoint> | null {
    return this.dragging ? this.dragPoint : this.path.at(-1) ?? null;
  }
  private target: PlaceId | null = null;
  private goalHeading: number | null = null;
  private dragPoint: FloorPoint | null = null;
  private down: PointerState | null = null;
  private quip = "";
  private quipUntilMs = 0;
  private pokeIndex = 0;
  /** 로비에 들어올 때의 인사 말. 누르기 전까지 기본 말 대신 보인다. */
  private greeting: string | null = null;
  /** 가구점 아서의 인사 말풍선이 보이는 끝 시각(밀리초). 이때까지 라룹이의 장소 말풍선은 거둔다. */
  private npcUntilMs = 0;
  /** 아서 머리 위 말풍선 글(인사, 산 뒤 고맙다는 말). */
  private npcLine: string = SHOPKEEPER_GREETING;
  /** npcLine이 한마디(sayNpc)인지. 한마디는 라룹이의 장소 말풍선(나가기·계산하기 버튼)을 거두지 않고 나란히 뜬다. */
  private npcChatter = false;
  /** 가게 NPC(아서·클로이)에 보낸 인사 요청 수. 늘 때마다 지금 가게의 NPC가 손을 한 번 흔든다(가게 그리기가 본다). */
  npcGreets = 0;
  private npcMotionUntilMs = 0;
  /**
   * NPC와 마주 보고 대화하는 중이면 그 NPC의 바닥 자리(대화 카메라와 서로 마주 보기에 쓴다). 대화 중이 아니면 null.
   * 대화하는 동안 플레이어는 그 자리에 서서 NPC 쪽을 보고, 앉지 않는다. 가게 그리기도 이 값을 보고 NPC 몸을 플레이어 쪽으로 돌린다.
   * npc.pet이면 상대는 라룹이 펫이다(라룹이를 직접 눌러 말을 건 동안. 대화 카메라가 작은 펫 몸으로 잰다).
   */
  /** 대화 카메라 상대. solo면 플레이어 혼잣말(외출 집 노크 뒤 클로즈업)이라 npc는 플레이어가 돌아보는 바닥 점이다. */
  dialogue: { npc: DialoguePerson; others?: readonly DialoguePerson[]; solo?: boolean } | null = null;
  /** 대화를 시작하거나 마친 뒤 카메라 전환·몸 돌리기가 끝날 때까지 그리기를 이어 갈 끝 시각(밀리초). */
  private dialogueMotionUntilMs = 0;

  /** 방 가구 상호작용(걸어가기 → 눕기·앉기 → 일어나기). 없으면 null. 3D 그리기가 매 프레임 읽는다. */
  furnitureUse: FurnitureUseState | null = null;
  /** 켜 둔 조명 가구 id. 바뀔 때마다 lightsVersion이 는다(3D가 다시 칠한다). */
  readonly lightsOn = new Set<string>();
  lightsVersion = 0;
  /** 가장 최근의 한 번 하는 가구 연출(조명·물주기). 없으면 null. */
  furnitureCue: FurnitureCue | null = null;
  private cueSeq = 0;
  /** out을 시작할 때의 진행도(들어가는 도중에 나오면 그 자리에서 거꾸로 돈다). */
  private furnitureOutFrom = 1;
  /** 화면이 가져갈 가구 상호작용 알림(한 번씩). */
  private furnitureEvents: FurnitureInteractionEvent[] = [];

  private get moving(): boolean {
    return this.dragging || this.walking || this.vx !== 0 || this.vz !== 0 || this.doorway !== null;
  }

  private get changingPosture(): boolean {
    return this.posture !== null && this.posture.kind !== "sitting";
  }

  /** 가구를 쓰는 동안은 자세를 유지하는 구간도 활동이다. 오래 쉬어 앉은 sit_idle은 휴식이다. */
  hasPlayerActivity(nowMs: number): boolean {
    const entryGreeting = this.action !== null && this.actionSource === "entry";
    return this.moving || (!entryGreeting && (this.action !== null || this.changingPosture)) || this.changingFurniture ||
      this.scene !== null || this.dialogue !== null || (!this.npcChatter && nowMs < this.npcUntilMs);
  }

  /** 눕거나 앉는 중·일어나는 중(누워·앉아 있는 동안은 아니다). */
  private get changingFurniture(): boolean {
    const use = this.furnitureUse;
    return use !== null && (use.phase === "in" || use.phase === "out");
  }

  hasRenderActivity(nowMs: number): boolean {
    return this.down !== null || this.moving || this.action !== null || this.changingPosture || this.changingFurniture ||
      (this.scene !== null && this.scene.phase !== "hold") ||
      (this.posture === null && this.goalHeading !== null && Math.cos(this.goalHeading - this.heading) < 0.999999) ||
      nowMs < Math.max(this.quipUntilMs, this.npcUntilMs, this.npcMotionUntilMs, this.dialogueMotionUntilMs);
  }
  /** 마지막으로 무언가 한 때(밀리초). 이때부터 SIT_AFTER_MS가 지나면 앉는다. null이면 다음 프레임에 지금으로 잡는다. */
  private idleSinceMs: number | null = null;
  /** 끌기를 마친 뒤 멈추면 장소 구역 안인지 본다. */
  private checkZoneWhenStopped = false;
  /** 앞 프레임의 시각(밀리초). 그리기가 멈췄다 다시 돌면(다른 화면·배경) 그 사이를 앉기까지의 시간에 넣지 않으려고 본다. */
  private lastUpdateMs: number | null = null;
  private random: () => number;

  constructor(options?: { x?: number; z?: number; reduceMotion?: boolean; random?: () => number }) {
    if (options?.x !== undefined) this.x = options.x;
    if (options?.z !== undefined) this.z = options.z;
    this.reduceMotion = options?.reduceMotion ?? false;
    this.random = options?.random ?? Math.random;
  }

  /** 동작을 시작한다. "동작 줄이기"면 큰 동작은 하지 않고 false. */
  startAction(type: ActionType, source: "player" | "entry" = "player"): boolean {
    if (this.reduceMotion && LARGE_MOTIONS.has(type)) return false;
    if (source === "entry") this.wake();
    this.action = { type, t: 0 };
    this.actionSource = source;
    return true;
  }

  /** 앉아 있으면 일어나기 시작한다(일어난 뒤 하려던 일을 이어서 한다). 앉기까지의 시간도 처음부터 다시 잰다. */
  wake(nowMs?: number): void {
    if (this.posture && this.posture.kind !== "standing-up") this.posture = { kind: "standing-up", t: 0 };
    this.idleSinceMs = nowMs ?? null;
  }

  /**
   * 로비에 들어올 때의 인사. 그 자리에서 앞을 보고 말과 동작을 한다(장소 안내는 거두고, "동작 줄이기"면 큰 동작은 하지 않는다).
   * 말은 누르기 전까지 기본 말 대신 남는다.
   */
  greet(line: string, action: ActionType | null, nowMs: number): void {
    this.wake(nowMs);
    this.greeting = line;
    this.quipUntilMs = 0;
    this.playGreetingAction(action);
  }

  playGreetingAction(action: ActionType | null): void {
    if (!this.greeting) return;
    // '들어가기' 동작 중이면(판을 연 채 돌아왔거나 책을 꽂는 중) 동작을 마치고 제자리로 돌아온 뒤 인사한다
    if (this.scene) {
      this.greetAfterScene = action;
      return;
    }
    if (this.path.length || this.dragging) return;
    this.target = null;
    this.arrived = null;
    this.goalHeading = 0;
    if (action) this.startAction(action, "entry");
  }

  /**
   * 가구점 계산대에서 '인사하기': 라룹이가 멈춰 손을 흔들고("동작 줄이기"면 흔들지 않는다), 아서 머리 위에 인사 말풍선이 잠시 뜬다.
   * 그동안 라룹이의 장소 말풍선은 거둔다. 몇 번이든 다시 할 수 있다(누를 때마다 처음부터 다시 보인다).
   */
  greetShopkeeper(nowMs: number, line: string = SHOPKEEPER_GREETING): void {
    this.npcLine = line;
    this.npcChatter = false;
    this.wake(nowMs);
    this.greeting = null;
    this.quipUntilMs = 0;
    this.path = [];
    this.vx = 0;
    this.vz = 0;
    if (!this.reduceMotion) this.startAction("wave");
    this.npcUntilMs = nowMs + SHOPKEEPER_GREETING_MS;
  }

  /**
   * 가게 NPC 머리 위에 한마디 말풍선만 띄운다(들어올 때·가까이 갈 때). 라룹이는 걷던 길도 동작도 그대로이고,
   * 라룹이의 장소 말풍선(나가기·계산하기 버튼)도 거두지 않는다. 이미 떠 있던 말은 새 말로 바뀐다.
   */
  sayNpc(line: string, nowMs: number): void {
    this.npcLine = line;
    this.npcChatter = true;
    this.npcUntilMs = nowMs + NPC_CHATTER_MS;
  }

  npcSpeaking(nowMs: number): boolean {
    return nowMs < this.npcUntilMs;
  }

  /** NPC 머리 위 말풍선(인사·한마디)을 바로 거둔다. 구역을 떠날 때 부른다. */
  clearNpcLine(): void {
    this.npcUntilMs = 0;
  }

  /**
   * 지금 가게의 NPC(아서·클로이)에게 손을 한 번 흔들게 한다(들어올 때·나갈 때·'인사하기'). "동작 줄이기"면 하지 않고 false.
   */
  cueNpcGreet(): boolean {
    if (this.reduceMotion) return false;
    this.npcGreets += 1;
    // 말풍선 없이 인사만 하는 경우에도 가게 점원의 Greet 클립이 끝날 때까지 그린다.
    this.npcMotionUntilMs = Date.now() + SHOPKEEPER_GREETING_MS;
    return true;
  }

  /**
   * NPC와 대화를 시작한다: 걷던 길·누르기·끌기·짧은 말·NPC 머리 위 말풍선을 거두고 그 자리에 멈춰 NPC 쪽으로 몸을 돌린다.
   * 대화를 마칠(endDialogue) 때까지 앉지 않는다. 이미 대화 중이면 상대만 바꾼다.
   * others는 함께 담을 사람(마을 수다 엿듣기의 두 번째 이웃)이다. 주면 대화 카메라가 셋을 담고, 플레이어는 이웃들 가운데를 본다.
   */
  startDialogue(npc: DialoguePerson, nowMs: number, others: readonly DialoguePerson[] = []): void {
    this.wake(nowMs);
    this.clearFurniture();
    this.greeting = null;
    this.quipUntilMs = 0;
    this.npcUntilMs = 0;
    this.path = [];
    this.target = null;
    this.dragging = false;
    this.dragPoint = null;
    this.down = null;
    this.checkZoneWhenStopped = false;
    this.vx = 0;
    this.vz = 0;
    this.dialogue = { npc: npc.pet ? { x: npc.x, z: npc.z, pet: true } : { x: npc.x, z: npc.z } };
    if (others.length > 0) this.dialogue.others = others.map((p) => ({ x: p.x, z: p.z }));
    const faceTo = others.length > 0
      ? { x: (npc.x + others.reduce((sum, p) => sum + p.x, 0)) / (others.length + 1), z: (npc.z + others.reduce((sum, p) => sum + p.z, 0)) / (others.length + 1) }
      : npc;
    this.goalHeading = headingTo({ x: this.x, z: this.z }, faceTo);
    this.dialogueMotionUntilMs = nowMs + DIALOGUE_MOTION_MS;
  }

  /**
   * 플레이어 혼잣말 클로즈업을 시작한다(외출 중인 이웃 집 문을 두드려도 대답이 없을 때). 대화처럼 멈춰 서서 faceTo(카메라 쪽) 쪽으로 돌아보고,
   * 대화 카메라 대신 플레이어 한 사람을 비추는 클로즈업 카메라(monologueCameraPose)를 쓴다. 끝내기는 endDialogue다.
   */
  startMonologue(faceTo: FloorPoint, nowMs: number): void {
    this.startDialogue({ x: faceTo.x, z: faceTo.z }, nowMs);
    if (this.dialogue) this.dialogue.solo = true;
  }

  /** 대화를 마친다. 카메라가 제자리로 돌아가는 동안 그리기를 이어 가고, 앉기까지의 시간은 지금부터 다시 잰다. */
  endDialogue(nowMs: number): void {
    if (!this.dialogue) return;
    this.dialogue = null;
    this.idleSinceMs = nowMs;
    this.dialogueMotionUntilMs = nowMs + DIALOGUE_MOTION_MS;
  }

  /** 시험판 동작 버튼: 멈춰서 앞을 보고 동작한다. */
  playAction(type: ActionType): boolean {
    this.wake();
    this.greeting = null;
    this.path = [];
    this.vx = 0;
    this.vz = 0;
    this.target = null;
    this.arrived = null;
    this.goalHeading = 0;
    return this.startAction(type);
  }

  /**
   * 장소에서 '들어가기'를 눌렀을 때의 동작을 시작한다. 동작이 없는 장소이거나 "동작 줄이기"면 false(바로 들어간다).
   * 동작이 끝나면 consumeSceneEntered()가 그 장소를 한 번 돌려준다.
   */
  startScene(mark: PlaceId, nowMs: number): boolean {
    const kind = SCENE_FOR_MARK[mark];
    if (!kind || this.reduceMotion) return false;
    this.greeting = null;
    this.quipUntilMs = 0;
    this.path = [];
    this.vx = 0;
    this.vz = 0;
    this.target = null;
    this.action = null;
    this.posture = null;
    this.down = null;
    this.dragging = false;
    this.dragPoint = null;
    this.checkZoneWhenStopped = false;
    this.idleSinceMs = nowMs;
    this.clearFurniture();
    this.arrived = mark;
    this.sceneFrom = { x: this.x, z: this.z };
    this.sceneEntered = null;
    this.scene = { kind, mark, phase: "in", t: 0 };
    this.goalHeading = kind === "chair" ? CHAIR.heading : headingTo({ x: this.x, z: this.z }, markInfo(mark).faceTo);
    return true;
  }

  /** 들어가기 동작이 끝나 판을 열 장소(한 번만 돌려준다). */
  consumeSceneEntered(): PlaceId | null {
    const mark = this.sceneEntered;
    this.sceneEntered = null;
    return mark;
  }

  /** 판을 닫았거나 기록 화면에서 돌아왔을 때: 제자리로 돌아오기 시작한다. 들어가는 중이면 바로 거둔다. */
  endScene(): void {
    if (!this.scene) return;
    if (this.scene.phase === "in") this.cancelScene();
    else if (this.scene.phase === "hold") this.scene = { ...this.scene, phase: "out", t: 0 };
  }

  /** 동작을 바로 거두고 들어가기 전 자리에 선다(아래 메뉴를 눌렀을 때). */
  cancelScene(): void {
    if (!this.scene) return;
    const mark = this.scene.mark;
    if (this.sceneFrom) {
      this.x = this.sceneFrom.x;
      this.z = this.sceneFrom.z;
    }
    this.scene = null;
    this.sceneFrom = null;
    this.sceneEntered = null;
    this.vx = 0;
    this.vz = 0;
    this.goalHeading = headingTo({ x: this.x, z: this.z }, markInfo(mark).faceTo);
    this.greetAfterSceneEnds();
  }

  /**
   * 가구 배치가 바뀐 뒤(applyLobbyLayout): 걷기·끌기·들어가기 동작·앉기를 멈춘다.
   * 서 있는 자리가 막혔으면 가장 가까운, 입구로 걸어갈 수 있는 칸 가운데로 옮긴다.
   */
  relayout(nowMs: number): void {
    if (this.scene && this.sceneFrom) {
      this.x = this.sceneFrom.x;
      this.z = this.sceneFrom.z;
    }
    this.clearFurniture();
    this.scene = null;
    this.sceneFrom = null;
    this.sceneEntered = null;
    this.greetAfterScene = null;
    this.path = [];
    this.target = null;
    this.arrived = null;
    this.goalHeading = null;
    this.action = null;
    this.posture = null;
    this.down = null;
    this.dragging = false;
    this.dragPoint = null;
    this.vx = 0;
    this.vz = 0;
    this.idleSinceMs = nowMs;
    this.npcUntilMs = 0;
    if (!isFree(this.x, this.z)) {
      const spot = nearestOpenSpot({ x: this.x, z: this.z });
      if (spot) {
        this.x = spot.x;
        this.z = spot.z;
      }
    }
    this.checkZoneWhenStopped = true;
  }

  /**
   * 구역을 바꿀 때: 하던 일을 모두 멈추고 point에 heading을 보고 선다(장소 도착은 없다).
   * checkZone이면 선 자리가 장소 구역 안인지 다음 프레임에 본다(마을을 못 읽어 방의 '밖으로'에 되돌아왔을 때 그 안내가 다시 뜨게).
   */
  placeAt(point: FloorPoint, heading: number, nowMs: number, checkZone = false): void {
    this.relayout(nowMs);
    this.x = point.x;
    this.z = point.z;
    this.heading = heading;
    this.goalHeading = heading;
    this.checkZoneWhenStopped = checkZone;
    this.doorway = null;
  }

  /**
   * 문 드나들기 연출을 시작한다: 걷던 길·끌기·한 번 하는 동작을 거두고, 연출의 처음 자리에 선다(방향은 연출 방향으로 빠르게 돈다).
   * 들어가기는 문 앞에서 그대로, 나오기는 문 안쪽(조리개가 닫힌 동안)으로 옮겨 선다.
   */
  startDoorway(motion: DoorwayMotion): void {
    this.wake(motion.startMs);
    this.clearFurniture();
    this.greeting = null;
    this.path = [];
    this.target = null;
    this.arrived = null;
    this.action = null;
    this.posture = null;
    this.pointerCancel();
    this.x = motion.from.x;
    this.z = motion.from.z;
    this.vx = 0;
    this.vz = 0;
    if (motion.kind === "exit") this.heading = motion.heading;
    this.goalHeading = motion.heading;
    this.doorway = motion;
  }

  /** 문 드나들기 연출을 그친다(문은 닫힌 각으로 돌아간다). 나오기였으면 문 앞 자리에 연출 방향으로 서고, 들어가기였으면 그 자리에 멈춰 선다. */
  endDoorway(): void {
    const motion = this.doorway;
    if (!motion) return;
    this.doorway = null;
    this.vx = 0;
    this.vz = 0;
    if (motion.kind === "exit") {
      this.x = motion.to.x;
      this.z = motion.to.z;
      this.heading = motion.heading;
      this.goalHeading = motion.heading;
    }
  }

  /** 제자리에서 몸을 돌린다(라디안, 바로 그 방향을 본다). 옷집 피팅룸 회전판이 쓴다. */
  turnBy(delta: number): void {
    this.heading += delta;
    this.goalHeading = this.heading;
  }

  /** 서 있는 자리에서 그 바닥 점 쪽으로 부드럽게 돈다(마을 산책 이웃에게 말을 걸 때). 걷는 중이면 도착한 뒤 다시 정한다. */
  face(point: FloorPoint): void {
    if (Math.hypot(point.x - this.x, point.z - this.z) < 1e-3) return;
    this.goalHeading = headingTo({ x: this.x, z: this.z }, point);
  }

  /** 들어가기 동작 중에 왔던 인사를 한다(앞을 보고 동작한다). */
  private greetAfterSceneEnds(): void {
    const action = this.greetAfterScene;
    this.greetAfterScene = null;
    if (action) this.playGreetingAction(action);
  }

  /** 의자를 책상 밑에서 뺀 정도(0 들어가 있음 ~ 1 다 뺌). */
  chairPull(): number {
    const s = this.scene;
    if (!s || s.kind !== "chair") return 0;
    if (s.phase === "in") return easeInOut(s.t / CHAIR_STEP_SECONDS);
    if (s.phase === "hold") return 1;
    // 일어나 옆으로 내려선 뒤 의자를 다시 넣는다
    return 1 - easeInOut((s.t - CHAIR_SIT_SECONDS) / CHAIR_STEP_SECONDS);
  }

  /** 의자에 올라앉아 몸 전체가 들린 높이(칸). */
  sceneLift(): number {
    const s = this.scene;
    if (!s || s.kind !== "chair") return 0;
    let k: number;
    if (s.phase === "in") k = (s.t - CHAIR_STEP_SECONDS) / CHAIR_SIT_SECONDS;
    else if (s.phase === "hold") k = 1;
    else k = 1 - s.t / CHAIR_SIT_SECONDS;
    k = Math.min(1, Math.max(0, k));
    // 폴짝 올라앉는다(내려올 때도)
    return CHAIR.seatHeight * easeInOut(k) + 0.25 * Math.sin(Math.PI * k);
  }

  /** 손에 든 책: 보이는지, 두 손으로 든 정도(0 오른손만 ~ 1 두 손), 펼친 정도(0 덮음 ~ 1 펼침). */
  sceneBook(): { visible: boolean; hold: number; open: number } {
    const s = this.scene;
    const hidden = { visible: false, hold: 0, open: 0 };
    if (!s || s.kind !== "book") return hidden;
    if (s.phase === "in") {
      if (s.t < BOOK_REACH_SECONDS) return hidden;
      return {
        visible: true,
        hold: easeInOut((s.t - BOOK_REACH_SECONDS) / 0.3),
        open: easeInOut((s.t - BOOK_OPEN_FROM) / 0.3)
      };
    }
    if (s.phase === "hold") return { visible: true, hold: 1, open: 1 };
    // 책장 쪽으로 돌아서며 덮고, 손이 칸에 닿으면 꽂혀 사라진다
    const put = s.t - BOOK_TURN_BACK_SECONDS;
    if (put >= BOOK_PUT_REACH) return hidden;
    return { visible: true, hold: 1 - easeInOut(put / BOOK_PUT_REACH), open: 1 - easeInOut(s.t / BOOK_TURN_BACK_SECONDS) };
  }

  /** 들어가기 동작을 한 프레임 진행한다. */
  private updateScene(step: number): void {
    const s = this.scene;
    if (!s || !this.sceneFrom) return;
    s.t += step;
    const mark = markInfo(s.mark);
    const prevX = this.x;
    const prevZ = this.z;
    if (s.kind === "chair") {
      // 옆으로 비켜서며 의자를 빼고, 의자에 올라앉아 책상을 본다. 돌아올 때는 거꾸로.
      let at: FloorPoint;
      if (s.phase === "in") {
        at =
          s.t < CHAIR_STEP_SECONDS
            ? lerpPoint(this.sceneFrom, CHAIR.side, easeInOut(s.t / CHAIR_STEP_SECONDS))
            : lerpPoint(CHAIR.side, CHAIR.seat, easeInOut((s.t - CHAIR_STEP_SECONDS) / CHAIR_SIT_SECONDS));
      } else if (s.phase === "hold") at = CHAIR.seat;
      else {
        at =
          s.t < CHAIR_SIT_SECONDS
            ? lerpPoint(CHAIR.seat, CHAIR.side, easeInOut(s.t / CHAIR_SIT_SECONDS))
            : lerpPoint(CHAIR.side, this.sceneFrom, easeInOut((s.t - CHAIR_SIT_SECONDS) / CHAIR_STEP_SECONDS));
      }
      this.x = at.x;
      this.z = at.z;
      this.goalHeading = CHAIR.heading;
    } else if (s.kind === "book") {
      // 책장을 보고 꺼낸 뒤 앞(카메라 쪽)으로 돌아서서 펼친다. 꽂을 때는 다시 책장 쪽으로 돌아선다.
      const facing = headingTo(this.sceneFrom, mark.faceTo);
      if (s.phase === "out") this.goalHeading = facing;
      else this.goalHeading = s.phase === "in" && s.t < BOOK_REACH_SECONDS + 0.1 ? facing : 0;
    }
    // 걷는 모습은 옮겨 간 만큼의 속도로 정한다(의자 옆으로 비켜서기·돌아가기)
    const sitting = s.kind === "chair" && this.sceneLift() > 0.01;
    this.vx = step > 0 && !sitting ? (this.x - prevX) / step : 0;
    this.vz = step > 0 && !sitting ? (this.z - prevZ) / step : 0;
    if (this.goalHeading !== null) this.heading = lerpAngle(this.heading, this.goalHeading, Math.min(1, step * this.settings.turn));

    if (s.phase === "in" && s.t >= SCENE_IN_SECONDS[s.kind]) {
      this.scene = { ...s, phase: "hold", t: 0 };
      this.sceneEntered = s.mark;
    } else if (s.phase === "out" && s.t >= SCENE_OUT_SECONDS[s.kind]) {
      this.x = this.sceneFrom.x;
      this.z = this.sceneFrom.z;
      this.vx = 0;
      this.vz = 0;
      this.scene = null;
      this.sceneFrom = null;
      this.arrived = s.mark;
      this.goalHeading = headingTo({ x: this.x, z: this.z }, mark.faceTo);
      this.greetAfterSceneEnds();
    }
  }

  /**
   * 바닥 점이나 장소로 걸어간다. 갈 수 없으면 false(움직이지 않는다).
   * 마을에서는 걸어갈 수 없는 곳(건물·분수 등)이나 마을 밖을 눌러도, 누른 곳에서 가장 가까운 걸어갈 수 있는 곳으로 간다(방은 움직이지 않는다).
   */
  goTo(point: FloorPoint | null, mark: PlaceId | null): boolean {
    let goals: FloorPoint[];
    if (mark) goals = markInfo(mark).approach;
    else if (point && isFree(point.x, point.z)) goals = [point];
    else if (point && currentArea() !== "room") {
      const spot = nearestReachableSpot({ x: this.x, z: this.z }, point);
      if (!spot) return false;
      goals = [spot];
    } else return false;
    return this.walkTo(goals, mark);
  }

  /** 서는 자리 후보 중 갈 수 있는 곳으로 걷는다. 누워·앉아 있으면 일어나 서는 자리에서부터 걷는다(일어난 뒤 걷는다). */
  private walkTo(goals: FloorPoint[], mark: PlaceId | null): boolean {
    const use = this.furnitureUse;
    const resting = use !== null && use.phase !== "approach";
    const start = resting ? use.from : { x: this.x, z: this.z };
    const path = findPath(start, goals);
    if (!path) return false;
    // 일어난 뒤 하려던 다른 가구 상호작용은 이 걷기로 바뀐다(가구를 누른 것이면 useFurniture가 다시 정한다)
    this.pendingFurniture = null;
    if (use?.phase === "approach") this.furnitureUse = null;
    else if (resting) this.leaveFurniture();
    this.wake();
    this.path = path;
    this.pathWindow = null;
    this.pathReplans = 0;
    this.target = mark;
    this.arrived = null;
    this.action = null;
    const last = path[path.length - 1] ?? start;
    this.goalHeading = mark ? headingTo(last, markInfo(mark).faceTo) : null;
    return true;
  }

  // ---------- 방 가구 상호작용 ----------

  /**
   * 방 가구를 쓴다(일반 모드에서 가구를 톡 눌렀을 때): 가구 앞(받침 가구가 일기 책상이면 책상 장소)으로 걸어가,
   * 도착하면 눕기·앉기·조명 켜기/끄기·물주기를 한다. 이미 그 가구를 쓰는 중이면(누워·앉아 있으면) 일어난다.
   * 갈 수 없으면 false.
   */
  useFurniture(itemId: string, nowMs: number): boolean {
    const current = this.furnitureUse;
    if (current && current.itemId === itemId && current.phase !== "approach") {
      if (current.phase !== "out") this.leaveFurniture();
      return true;
    }
    const target = furnitureUseTarget(activeLobbyLayout(), itemId);
    if (!target) return false;
    const goals = target.viaMark ? markInfo(target.viaMark).approach : target.approach;
    if (!this.walkTo(goals, target.viaMark ?? null)) return false;
    const end = this.path.at(-1) ?? (this.furnitureUse ? this.furnitureUse.from : { x: this.x, z: this.z });
    this.goalHeading = headingTo(end, target.faceTo);
    // 걸어가는 동안 이어 쓰는 상태. 일어나는 중이면(out) 일어난 뒤 이 가구로 간다
    const next = startFurnitureUse(target, end, target.spec.kind === "lie" ? this.petRestSpot(target, end) : null);
    if (this.furnitureUse && this.furnitureUse.phase === "out") this.pendingFurniture = next;
    else this.furnitureUse = next;
    this.idleSinceMs = nowMs;
    // 이미 서는 자리에 서 있으면 바로 쓴다
    if (this.path.length === 0 && this.furnitureUse?.phase === "approach") this.arriveAtFurniture(nowMs);
    return true;
  }

  /** 일어나는 동안 기다리는 다음 가구 상호작용(일어난 뒤 걸어간다). */
  private pendingFurniture: FurnitureUseState | null = null;

  /** 라룹이 펫이 와서 쉴 자리: 서는 자리가 아닌 다른 빈 자리(걸어갈 수 있고 너무 멀지 않은 곳). 없으면 서는 자리. */
  private petRestSpot(target: FurnitureUseTarget, from: FloorPoint): FloorPoint {
    const spot = target.approach.find((p) => {
      const d = Math.hypot(p.x - from.x, p.z - from.z);
      return d >= 0.8 && d <= 3.2 && isFree(p.x, p.z) && findPath(from, [p]) !== null;
    });
    return spot ?? from;
  }

  /** 누워·앉아 있던 가구에서 일어난다(그 자리에서 거꾸로 돌아 서는 자리로). 걸어가는 중이면 그만둔다. */
  leaveFurniture(): void {
    const use = this.furnitureUse;
    if (!use) return;
    if (use.phase === "approach" || !isRestKind(use.kind)) {
      this.furnitureUse = null;
      return;
    }
    if (use.phase === "out") return;
    this.furnitureOutFrom = use.k;
    this.furnitureUse = { ...use, phase: "out", t: 0 };
    this.wake();
  }

  /** 가구 상호작용을 바로 거둔다(구역을 옮기거나 꾸미기를 시작할 때·배치가 바뀔 때). 누워·앉아 있었으면 서는 자리에 선다. */
  clearFurniture(): void {
    const use = this.furnitureUse;
    this.pendingFurniture = null;
    if (!use) return;
    this.furnitureUse = null;
    if (use.phase !== "approach") {
      this.x = use.from.x;
      this.z = use.from.z;
      this.vx = 0;
      this.vz = 0;
    }
  }

  /** 눕기·앉기로 몸 전체가 들린 높이(칸). */
  furnitureLift(): number {
    const use = this.furnitureUse;
    if (!use || use.phase === "approach" || !isRestKind(use.kind)) return 0;
    return furnitureLift(use, use.k, !this.reduceMotion);
  }

  /** 눕기로 몸을 뒤로 눕힌 정도(0 섬 ~ 1 반듯이 누움). */
  furnitureTilt(): number {
    const use = this.furnitureUse;
    if (!use || use.phase === "approach") return 0;
    return furnitureTilt(use, use.k);
  }

  /** 라룹이 펫이 와서 쉴 자리(누워 있을 때). 없으면 null. */
  furnitureRestSpot(): FloorPoint | null {
    const use = this.furnitureUse;
    if (!use || use.kind !== "lie" || use.phase === "approach" || use.phase === "out") return null;
    return use.petSpot;
  }

  /** 화면이 가져갈 가구 상호작용 알림(가져가면 비운다). */
  consumeFurnitureEvents(): FurnitureInteractionEvent[] {
    if (this.furnitureEvents.length === 0) return NO_FURNITURE_EVENTS;
    const list = this.furnitureEvents;
    this.furnitureEvents = [];
    return list;
  }

  /** 가구 상호작용 알림을 하나 더한다(화면이 다음 프레임에 가져간다). */
  queueFurnitureEvent(itemId: string, type: string, extra: { lightOn?: boolean } = {}): void {
    const event = furnitureInteractionEvent(itemId, type, extra);
    if (event) this.furnitureEvents.push(event);
  }

  /** 걸어서 가구 앞에 닿았다: 눕기·앉기를 시작하거나 조명·물주기를 한다. */
  private arriveAtFurniture(nowMs: number): void {
    const use = this.furnitureUse;
    if (!use) return;
    use.from = { x: this.x, z: this.z };
    this.goalHeading = headingTo(use.from, use.faceTo);
    if (use.kind === "toggleLight" || use.kind === "waterPlant") {
      this.furnitureUse = null;
      let lightOn: boolean | undefined;
      if (use.kind === "toggleLight") {
        lightOn = !this.lightsOn.has(use.itemId);
        if (lightOn) this.lightsOn.add(use.itemId);
        else this.lightsOn.delete(use.itemId);
        this.lightsVersion += 1;
        this.say(lightOn ? FURNITURE_LINES.lightOn : FURNITURE_LINES.lightOff, nowMs, 1800);
        if (!this.reduceMotion) this.startAction("poke");
      } else {
        this.say(FURNITURE_LINES.water, nowMs, 2000);
        this.startAction("point");
      }
      this.cueSeq += 1;
      this.furnitureCue = { seq: this.cueSeq, itemId: use.itemId, kind: use.kind, x: use.faceTo.x, z: use.faceTo.z, y: use.effectY, atMs: nowMs, ...(lightOn !== undefined ? { lightOn } : {}) };
      this.queueFurnitureEvent(use.itemId, use.type, lightOn !== undefined ? { lightOn } : {});
      return;
    }
    this.furnitureUse = { ...use, phase: "in", t: 0, k: 0 };
    this.arrived = null;
    this.greeting = null;
  }

  /** 눕기·앉기를 한 프레임 진행한다. */
  private updateFurniture(step: number, nowMs: number): void {
    const use = this.furnitureUse;
    if (!use || use.phase === "approach") return;
    use.t += step;
    const prev = furnitureSpot(use, use.k);
    if (use.phase === "in") {
      const seconds = furniturePhaseSeconds(use.kind, "in", this.reduceMotion);
      use.k = furnitureProgress("in", use.t, seconds);
      if (use.k >= 1) {
        this.furnitureUse = { ...use, phase: "hold", t: 0, k: 1 };
        this.queueFurnitureEvent(use.itemId, use.type);
        if (use.kind === "lie") this.say(FURNITURE_LINES.lie, nowMs, 2200);
      }
    } else if (use.phase === "out") {
      use.k = furnitureProgress("out", use.t, furniturePhaseSeconds(use.kind, "out", this.reduceMotion), this.furnitureOutFrom);
    } else use.k = 1;
    const now = this.furnitureUse ?? use;
    const at = furnitureSpot(now, now.k);
    this.x = at.x;
    this.z = at.z;
    // 책상 앞으로 옮겨 가는 동안은 걷는 모습(옮겨 간 만큼의 속도), 눕기는 미끄러지듯 올라간다
    const lifted = this.furnitureLift() > 0.01 || now.kind === "lie";
    this.vx = step > 0 && !lifted ? (at.x - prev.x) / step : 0;
    this.vz = step > 0 && !lifted ? (at.z - prev.z) / step : 0;
    const want = now.phase === "out" && now.k < 0.4 ? headingTo(now.from, now.faceTo) : now.anchor?.heading ?? headingTo(now.from, now.faceTo);
    this.goalHeading = want;
    this.heading = this.reduceMotion ? want : lerpAngle(this.heading, want, Math.min(1, step * (now.kind === "lie" ? 6 : this.settings.turn)));
    if (now.phase === "out" && now.k <= 0) {
      this.x = now.from.x;
      this.z = now.from.z;
      this.vx = 0;
      this.vz = 0;
      this.furnitureUse = this.pendingFurniture;
      this.pendingFurniture = null;
      this.idleSinceMs = nowMs;
    }
  }

  pointerDown(hit: PointerHit, screenX: number, screenY: number, nowMs: number): void {
    // 누르면 인사 말은 거두고, 앉아 있었으면 일어난다
    this.greeting = null;
    this.wake(nowMs);
    this.down = { sx: screenX, sy: screenY, t: nowMs, hit };
    this.dragging = false;
    this.dragPoint = hit.point;
  }

  pointerMove(hit: PointerHit, screenX: number, screenY: number): void {
    if (!this.down) return;
    if (hit.point) this.dragPoint = hit.point;
    if (Math.hypot(screenX - this.down.sx, screenY - this.down.sy) > TAP_MAX_MOVE_PX) this.startDrag();
  }

  /** 손을 뗐을 때. 톡이면 그에 맞는 일을 하고 무엇을 했는지 돌려준다. */
  pointerUp(nowMs: number): "drag-end" | "poke" | "pet" | "walk" | "none" {
    if (!this.down) return "none";
    const { hit } = this.down;
    // 프레임이 끊겨 꾹으로 바뀌지 못했어도, 누른 시간이 길면 톡이 아니다.
    // 다만 마을의 건물·소품 위에서 누르기 시작했으면 누른 시간으로는 끌기가 되지 않으니, 끌지 않았으면 톡이다
    const wasDrag = this.dragging || (!this.down.hit.onScenery && nowMs - this.down.t >= HOLD_MS);
    this.down = null;
    this.dragging = false;
    this.dragPoint = null;
    if (wasDrag) {
      this.checkZoneWhenStopped = true;
      return "drag-end";
    }
    // 펫을 톡 누르면 펫이 말한다(화면이 맡는다). 플레이어는 하던 일을 이어 간다
    if (hit.onPet) return "pet";
    if (hit.onCharacter) {
      this.startAction("poke");
      this.say(POKE_LINES[this.pokeIndex % POKE_LINES.length], nowMs, 1600);
      this.pokeIndex += 1;
      return "poke";
    }
    // 방 가구(눕기·앉기·조명·화분): 가구 앞으로 걸어가 쓴다. 쓰고 있던 가구를 다시 누르면 일어난다
    if (hit.furniture && this.useFurniture(hit.furniture, nowMs)) return "walk";
    if (this.goTo(hit.point, hit.mark ?? hit.building ?? null)) return "walk";
    if (hit.point && !isFree(hit.point.x, hit.point.z)) this.blockedMovementAt = nowMs;
    // 누워·앉아 있을 때 갈 수 없는 곳을 눌러도 일어난다
    if (this.furnitureUse && this.furnitureUse.phase !== "approach") {
      this.leaveFurniture();
      return "walk";
    }
    return "none";
  }

  pointerCancel(): void {
    this.down = null;
    this.dragging = false;
    this.dragPoint = null;
  }

  say(text: string, nowMs: number, durationMs = 2500): void {
    this.quip = text;
    this.quipUntilMs = nowMs + durationMs;
  }

  private startDrag(): void {
    if (this.dragging) return;
    // 끌기를 시작하면 가구로 걸어가던 것은 그만두고, 누워·앉아 있었으면 일어난다(다 일어난 뒤 끌려간다)
    if (this.furnitureUse?.phase === "approach") this.furnitureUse = null;
    else if (this.furnitureUse) this.leaveFurniture();
    this.dragging = true;
    this.checkZoneWhenStopped = false;
    this.path = [];
    this.target = null;
    this.arrived = null;
    this.goalHeading = null;
    this.action = null;
  }

  /** 장소에 도착한다(그 장소를 바라본다). mark가 null이면 도착이 아니다. */
  private arrive(mark: PlaceId | null): void {
    this.arrived = mark;
    this.goalHeading = mark ? headingTo({ x: this.x, z: this.z }, markInfo(mark).faceTo) : null;
  }

  /**
   * (x, z)로 가되 NPC 몸을 피해 둘레로 미끄러진 자리에 선다. 피한 자리가 막혔거나(벽·물) 제자리면 움직이지 않고 false.
   * 정면으로 들이받았을 때 옆으로 비켜 도는 몫은 걸을 수 있는 칸만 고른다.
   */
  private moveAround(x: number, z: number, bodies: readonly BodyCircle[], step: number): boolean {
    const canTravel = activeSize().canTravel;
    if (canTravel && !canTravel(this.x, this.z, x, z, BODY_RADIUS)) return false;
    if (bodies.length === 0) {
      this.x = x;
      this.z = z;
      return true;
    }
    const at = resolveBodies({ x: this.x, z: this.z }, { x, z }, bodies, (px, pz) => isFree(px, pz));
    if (!at.hit) {
      this.x = x;
      this.z = z;
      return true;
    }
    if (canTravel && !canTravel(this.x, this.z, at.x, at.z, BODY_RADIUS)) return false;
    if (!isFree(at.x, at.z) || Math.hypot(at.x - this.x, at.z - this.z) < 1e-6) return false;
    // 몸 둘레를 따라 간 만큼으로 속도를 맞춘다(몸 쪽으로 쌓인 속도가 남지 않게)
    if (step > 0) {
      this.vx = (at.x - this.x) / step;
      this.vz = (at.z - this.z) / step;
    }
    this.x = at.x;
    this.z = at.z;
    return true;
  }

  /**
   * 걷는 길에 끼였을 때(PATH_STUCK): 지금 자리에서 길 끝까지 길을 다시 찾는다. 지금 자리에서 첫 점으로 가는 줄도 막혔으면 지금 칸 가운데로 먼저 비켜 선다.
   * 다시 찾은 횟수가 maxReplans를 넘었거나 길이 없으면 걷기를 풀고 그 자리에 멈춘다(가던 장소에는 도착하지 않고, 멈춘 자리의 장소 구역만 본다).
   * 길 찾기는 NPC 몸을 모르므로 그대로 찾으면 같은 틈(서 있는 NPC와 나무·벽 사이)으로 가는 길이 다시 나온다. 그래서 곁(PATH_STUCK_NEAR_BODY)의
   * NPC 몸 자리를 막힌 칸으로 보고 먼저 돌아가는 길을 찾고, 그런 길이 없으면(그 틈밖에 없으면) 원래 길로 가며 곁의 NPC 몸을 비집고 지나간다.
   */
  private recoverStuckPath(): void {
    this.pathWindow = null;
    const end = this.path[this.path.length - 1];
    const here = { x: this.x, z: this.z };
    const cell = activeSize().cell ?? 1;
    const center = { x: (Math.floor(here.x / cell) + .5) * cell, z: (Math.floor(here.z / cell) + .5) * cell };
    const canReplan = end !== undefined && this.pathReplans < PATH_STUCK.maxReplans;
    const near = canReplan ? this.bodies.filter((b) => b.id !== this.squeezing && Math.hypot(b.x - here.x, b.z - here.z) - contactDistance(b) <= PATH_STUCK_NEAR_BODY) : [];
    let around: FloorPoint[] | null = null;
    if (near.length) {
      const solid = solidWithBodies(near, here);
      around = findPath(here, [end], solid);
      // The temporary NPC tile margin may overlap the current feet. Step out of it on
      // the real floor first, then keep the entire detour outside the margin.
      if (!around && !isFree(here.x, here.z, solid)) {
        if (isClearLine(here, center) && isFree(center.x, center.z, solid)) {
          const detour = findPath(center, [end], solid);
          if (detour) around = [center, ...detour];
        }
      }
    }
    const path = around ?? (canReplan ? findPath(here, [end]) : null);
    if (path && path.length > 0) {
      this.pathReplans += 1;
      if (!around && near.length > 0) {
        const closest = near.reduce((a, b) => (Math.hypot(b.x - here.x, b.z - here.z) - contactDistance(b) < Math.hypot(a.x - here.x, a.z - here.z) - contactDistance(a) ? b : a));
        this.startSqueeze(closest.id);
      }
      if (!isClearLine(here, path[0]) && isFree(center.x, center.z) && isClearLine(here, center)) path.unshift(center);
      this.path = path;
      return;
    }
    this.path = [];
    this.pathReplans = 0;
    this.target = null;
    this.goalHeading = null;
    this.vx = 0;
    this.vz = 0;
    if (this.furnitureUse?.phase === "approach") this.furnitureUse = null;
    this.checkZoneWhenStopped = true;
  }

  /** 그 NPC 몸을 비집고 지나가기 시작한다(겹쳐 들어갔다 나오거나, 겹치지 못한 채 BODY.squeezeAfterS가 지날 때까지 그 몸은 보지 않는다). */
  private startSqueeze(id: string): void {
    this.squeezing = id;
    this.squeezeEntered = false;
    this.squeezeSeconds = 0;
    this.bodyWindow = null;
  }

  /** 그 바닥 점에 서면 NPC 몸과 겹치는지(플레이어가 설 수 없는 곳). */
  private insideBody(p: FloorPoint): boolean {
    return this.bodies.some((b) => Math.hypot(p.x - b.x, p.z - b.z) < contactDistance(b) - 1e-6);
  }

  /** 한 프레임 진행. dt는 초. */
  update(dt: number, nowMs: number): void {
    const step = Math.min(0.05, Math.max(0, dt));
    this.bodyContact = null;
    // 누르고 있으면 끌기가 된다. 마을의 건물·소품 위에서 누르기 시작했으면 시간으로는 끌기가 되지 않는다
    // (건물 안쪽을 향해 끌며 벽에 막혀 붙기보다, 손을 떼면 그 건물 문 앞이나 가장 가까운 걸을 수 있는 곳으로 간다. 손가락을 크게 움직이면 끌기가 된다)
    if (this.down && !this.dragging && !this.down.hit.onScenery && nowMs - this.down.t >= HOLD_MS) this.startDrag();
    // 처음 프레임이거나, 다른 화면·배경에 가 있다 돌아와 프레임 사이가 길면 앉기까지의 시간을 처음부터 잰다(홈을 보는 동안만 센다).
    // 그리기 쪽이 dt를 짧게 잘라 넘기므로 공백은 시각으로 본다.
    const gap = this.lastUpdateMs === null ? 0 : nowMs - this.lastUpdateMs;
    this.lastUpdateMs = nowMs;
    if (this.idleSinceMs === null || dt > 1 || gap > 1000) this.idleSinceMs = nowMs;

    // 문 드나들기: 자리·빠르기는 연출이 정하고, 방향은 연출 방향으로 빠르게 돈다. 걷기·끌기·앉기는 기다린다
    if (this.doorway) {
      const pose = doorwayPose(this.doorway, nowMs);
      this.x = pose.x;
      this.z = pose.z;
      this.vx = pose.vx;
      this.vz = pose.vz;
      this.heading = lerpAngle(this.heading, this.doorway.heading, Math.min(1, step * 18));
      this.idleSinceMs = nowMs;
      // 나오기는 문이 다 닫히면 끝난다. 들어가기는 조리개가 닫혀 다른 구역에 설 때까지 문 안쪽에 서 있는다
      if (this.doorway.kind === "exit" && pose.phase === "done") this.endDoorway();
      return;
    }

    // 방 가구 눕기·앉기: 하는 동안(누워·앉아 있는 동안 포함)은 걷기·앉기가 기다린다. 끝나면 남은 길을 걷는다
    if (this.furnitureUse && this.furnitureUse.phase !== "approach") {
      this.updateFurniture(step, nowMs);
      this.idleSinceMs = nowMs;
      if (this.furnitureUse || this.dragging || this.path.length === 0) return;
    }

    // 장소에서 '들어가기'를 누른 뒤의 동작: 하는 동안은 걷기·앉기가 기다린다
    if (this.scene) {
      this.updateScene(step);
      this.idleSinceMs = nowMs;
      return;
    }

    // 앉기: 오래 가만히 두면 앉고, 일어나는 중에는 걷기·동작이 기다린다
    if (this.posture) {
      this.posture.t += step;
      if (this.posture.kind === "sitting-down" && this.posture.t >= SIT_DOWN_SECONDS) this.posture = { kind: "sitting", t: 0 };
      else if (this.posture.kind === "standing-up" && this.posture.t >= STAND_UP_SECONDS) {
        this.posture = null;
        this.idleSinceMs = nowMs;
      }
      if (this.posture) {
        this.vx = 0;
        this.vz = 0;
        return;
      }
    }
    // 대화 중에는 NPC 쪽을 보고 서 있는다(앉지 않는다)
    if (this.dialogue) {
      this.idleSinceMs = nowMs;
      this.goalHeading = headingTo({ x: this.x, z: this.z }, this.dialogue.npc);
    }
    const busy = this.path.length > 0 || this.dragging || this.down !== null || this.action !== null || Math.hypot(this.vx, this.vz) > 0.05;
    if (busy) this.idleSinceMs = nowMs;
    else if (nowMs - this.idleSinceMs >= SIT_AFTER_MS) {
      this.posture = { kind: "sitting-down", t: 0 };
      return;
    }

    let desiredX = 0;
    let desiredZ = 0;
    // 길의 다음 점이 NPC 몸 안이면(서 있는 NPC 위로 길이 났다) 닿을 수 없으니 건너뛴다. 끝 점이면 닿을 만큼 왔으니 거기서 멈춘다(끼임 방지)
    if (!this.dragging && !this.dialogue && this.bodies.length > 0) {
      while (this.path.length > 0 && this.insideBody(this.path[0])) {
        const skipped = this.path.shift()!;
        if (!this.path.length) {
          this.vx = 0;
          this.vz = 0;
          this.arrive(this.target ?? placeZoneAt(skipped.x, skipped.z));
        }
      }
    }
    const tgt = this.dragging ? this.dragPoint : this.path[0] ?? null;
    // 구역마다 다른 이동 느낌: 마을은 더 빠르고 경쾌하게, 실내는 조금만 빠르게
    const move = moveProfileFor(currentArea());
    if (tgt) {
      const dx = tgt.x - this.x;
      const dz = tgt.z - this.z;
      const d = Math.hypot(dx, dz);
      // 도착 판정: 한 프레임에 나아가는 거리(속도 × 프레임 시간)보다 가까우면 닿은 것으로 본다.
      // 빨라진 속도에서 프레임이 길어도(낮은 fps) 길 중간 점을 지나쳐 되돌아 빙글빙글 도는 일이 없다
      const reach = Math.max(0.06, Math.hypot(this.vx, this.vz) * step);
      if (!this.dragging && d < reach && (activeSize().canTravel?.(this.x, this.z, tgt.x, tgt.z, BODY_RADIUS) ?? true)) {
        this.path.shift();
        if (!this.path.length) {
          this.x = tgt.x;
          this.z = tgt.z;
          this.vx = 0;
          this.vz = 0;
          // 장소를 눌러 왔으면 그 장소, 바닥을 눌러 왔으면 멈춘 자리의 장소 구역(없으면 도착이 아니다)
          this.arrive(this.target ?? placeZoneAt(this.x, this.z));
          // 가구를 눌러 왔으면 그 가구를 쓴다(장소로 걸어왔으면 장소 안내도 그대로다)
          if (this.furnitureUse?.phase === "approach") this.arriveAtFurniture(nowMs);
        }
      } else if (d > (this.dragging ? 0.25 : 0)) {
        const lastLeg = !this.dragging && this.path.length === 1;
        // 갈 거리: 끌기는 손가락이 가리키는 점까지, 누른 곳으로 가는 중은 남은 길 전체 길이
        const remaining = this.dragging ? d : d + pathLength(this.path);
        const mode = moveSpeedForDistance(remaining, this.settings.speed, move.speedScale);
        // 마지막 구간은 가까워질수록 줄인다(빨라진 만큼 같은 비율로 일찍 줄여 목표를 지나치지 않는다)
        const sp = lastLeg ? Math.min(mode, (d * 4 + 0.5) * move.speedScale) : mode;
        desiredX = (dx / d) * sp;
        desiredZ = (dz / d) * sp;
      }
    }
    const k = Math.min(1, step * move.accel);
    this.vx += (desiredX - this.vx) * k;
    this.vz += (desiredZ - this.vz) * k;
    const speed = Math.hypot(this.vx, this.vz);
    // NPC 몸: 대화 중에는 보지 않고, 비집고 지나가는 몸은 겹침에서 벗어날 때까지 보지 않는다
    if (this.squeezing) {
      const ghost = this.bodies.find((b) => b.id === this.squeezing);
      const inside = ghost !== undefined && Math.hypot(this.x - ghost.x, this.z - ghost.z) < contactDistance(ghost) + BODY.contactSlop;
      this.squeezeSeconds += step;
      if (inside) this.squeezeEntered = true;
      if (!ghost || (!inside && (this.squeezeEntered || this.squeezeSeconds >= BODY.squeezeAfterS))) this.squeezing = null;
    }
    const bodies = this.dialogue ? [] : this.squeezing ? this.bodies.filter((b) => b.id !== this.squeezing) : this.bodies;
    const beforeX = this.x;
    const beforeZ = this.z;
    if (speed > 0.05) {
      const nx = this.x + this.vx * step;
      const nz = this.z + this.vz * step;
      const free = isFree(nx, nz);
      if (!free && tgt) this.blockedMovementAt = nowMs;
      if (free && this.moveAround(nx, nz, bodies, step)) {
        // 갔다(NPC 몸에 닿았으면 둘레를 따라 미끄러졌다)
      } else if (isFree(nx, this.z) && this.moveAround(nx, this.z, bodies, step)) {
        this.vz = 0;
      } else if (isFree(this.x, nz) && this.moveAround(this.x, nz, bodies, step)) {
        this.vx = 0;
      } else {
        this.vx = 0;
        this.vz = 0;
      }
    } else {
      this.vx = 0;
      this.vz = 0;
      // 멈춰 있는데 NPC가 다가와 겹쳤으면 천천히 몸 밖으로 나온다(막힌 쪽이면 그대로 둔다)
      if (bodies.length > 0) {
        const out = separateFromBodies({ x: this.x, z: this.z }, bodies, step, (x, z) => isFree(x, z) && isClearLine(this, { x, z }));
        this.x = out.x;
        this.z = out.z;
      }
    }
    this.bodyContact = bodies.length > 0 ? bodyContactAt({ x: this.x, z: this.z }, { x: desiredX, z: desiredZ }, bodies) : null;
    // 끼임 방지: 눌러 걸어가는 길(끌기 아님)이 NPC 몸에 막혀 squeezeAfterS 넘게 거의 못 나아가면(좁은 길·문 앞을 NPC가 막음) 그 NPC 사이를 비집고 지나간다
    const wantStep = Math.hypot(desiredX, desiredZ) * step;
    // 나아감은 가는 점까지 줄어든 거리를 창(squeezeAfterS)의 처음 자리에서 잰다(몸 둘레에서 옆으로 오가거나 밀려났다 들어가기를 되풀이해도 막힌 것이다)
    const goal = this.path[0];
    const before = { x: beforeX, z: beforeZ };
    const here = { x: this.x, z: this.z };
    if (this.dragging || goal === undefined || !this.bodyContact || (this.bodyWindow === null && !this.bodyContact.pushing)) this.bodyWindow = null;
    else {
      const body = stepProgressWindow(this.bodyWindow, goal, before, here, wantStep, step, BODY.squeezeAfterS, BODY.squeezeProgress);
      this.bodyWindow = body.window;
      if (body.blocked) {
        this.startSqueeze(this.bodyContact.id);
        this.bodyContact = null;
      }
    }
    // 끼임 가드: 눌러 걸어가는 길이 같은 점을 향해 PATH_STUCK.seconds 동안 거의 못 나아가면 길을 다시 찾거나 걷기를 푼다
    if (this.dragging || this.dialogue || !tgt || this.path[0] !== tgt || wantStep <= 0) {
      this.pathWindow = null;
      if (this.path.length === 0) this.pathReplans = 0;
    } else {
      // NPC 몸을 밀고 있는 동안(비집기 창이 재는 동안)은 이 창을 멈춘다: 몸에 막힌 것은 비집기가 먼저 푼다(길을 다시 찾아도 몸은 그대로라서).
      // 닿음이 끊겼다 이어지기를 되풀이해 비집기 창이 끝내 차지 않아도, 멈춰 두는 시간은 비집기 창 두 번까지다
      const hold = this.bodyWindow !== null;
      const stuck = stepProgressWindow(this.pathWindow, tgt, before, here, wantStep, step, PATH_STUCK.seconds, PATH_STUCK.progress, hold, BODY.squeezeAfterS * 2);
      this.pathWindow = stuck.window;
      if (stuck.blocked) this.recoverStuckPath();
    }

    // 끌기를 마친 뒤 멈추면, 멈춘 자리가 장소 구역 안인지 본다
    if (this.checkZoneWhenStopped && !this.dragging && !this.path.length && Math.hypot(this.vx, this.vz) <= 0.05) {
      this.checkZoneWhenStopped = false;
      this.arrive(placeZoneAt(this.x, this.z));
    }

    let want: number | null = null;
    if (Math.hypot(this.vx, this.vz) > 0.3) want = Math.atan2(this.vx, this.vz);
    else if (this.goalHeading !== null) want = this.goalHeading;
    if (want !== null) this.heading = lerpAngle(this.heading, want, Math.min(1, step * this.settings.turn * move.turnScale));

    if (this.action) {
      this.action.t += step;
      if (this.action.t >= ACTION_SECONDS[this.action.type]) this.action = null;
    }
  }

  snapshot(nowMs: number): LobbySnapshot {
    const speed = Math.hypot(this.vx, this.vz);
    const moving = speed > 0.3 || this.dragging;
    let bubbleText = "";
    let bubbleButton: string | null = null;
    let idleBubble = false;
    let placeBubble = false;
    // 장소 구역 안에 있으면 걷거나 끌리는 중에도 그 장소 안내를 보인다. 구역 밖에서 움직이는 동안은 말풍선을 숨긴다.
    // 서 있으면 짧은 말 → 로비 인사 → 장소 안내 순서이고, 셋 다 없으면 말풍선이 없다(기본 말은 없앴다).
    // 장소에서 '들어가기'를 누른 뒤에는 말풍선을 거둔다
    // 아서가 인사하는 동안은 라룹이의 장소 말풍선을 거둔다
    const npcText = nowMs < this.npcUntilMs ? this.npcLine : "";
    const use = this.furnitureUse;
    const resting = use !== null && use.phase !== "approach";
    const deskFocus = use !== null && use.kind === "desk" && use.phase === "hold";
    const place = this.scene || this.doorway || (npcText && !this.npcChatter) || resting ? null : this.currentPlace();
    if (this.scene || this.doorway || (use !== null && (use.phase === "in" || use.phase === "out"))) bubbleText = "";
    else if (deskFocus && nowMs >= this.quipUntilMs) {
      // 책상에 앉아 있으면 집중 모드 말풍선과 바로 일기 쓰기 버튼(일기 책상 장소의 '들어가기'와 같은 판)을 보인다
      bubbleText = DESK_FOCUS_LINE;
      bubbleButton = DESK_FOCUS_BUTTON;
      placeBubble = true;
    }
    else if (moving && !place) bubbleText = "";
    else if (nowMs < this.quipUntilMs) bubbleText = this.quip;
    else if (!moving && this.greeting) {
      bubbleText = this.greeting;
      idleBubble = true;
    } else if (place && hasPlaceBubble(place)) {
      bubbleText = markInfo(place).prompt;
      // 버튼 글이 없는 장소(마을의 닫힌 건물)는 버튼이 없고, 대사가 없는 장소(옷장)는 버튼만 있다
      bubbleButton = markInfo(place).buttonLabel || null;
      placeBubble = true;
    }
    // 장소 안내를 보이는 중이면 그 장소(버튼이 없는 안내, 대사가 없는 버튼도). 책상 집중 모드의 버튼은 일기 책상 장소다
    const shownPlace = deskFocus && placeBubble ? "desk" : placeBubble ? place : null;
    return {
      x: this.x,
      z: this.z,
      heading: this.heading,
      speed,
      moving,
      dragging: this.dragging,
      arrived: this.arrived,
      place: shownPlace,
      action: this.action ? { ...this.action } : null,
      posture: this.posture ? { ...this.posture } : null,
      scene: this.scene ? { ...this.scene } : null,
      bubbleText,
      bubbleButton,
      idleBubble,
      npcText,
      furniture: use ? { itemId: use.itemId, kind: use.kind, phase: use.phase } : null
    };
  }

  /** 말풍선 버튼을 눌렀을 때 띄울 안내. 도착한 곳이 없으면 null. */
  enterMessage(): string | null {
    const place = this.currentPlace();
    return place ? markInfo(place).enterMessage : null;
  }

  /** 지금 있는 장소: 도착한 장소, 아니면 지금 서 있거나 지나는 장소 구역. 없으면 null. */
  currentPlace(): PlaceId | null {
    return this.arrived ?? placeZoneAt(this.x, this.z);
  }

  /** 시험용으로만 쓰는 무작위(두리번 간격 등). */
  nextRandom(): number {
    return this.random();
  }
}
