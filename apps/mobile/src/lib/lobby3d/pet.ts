import {
  ACTION_SECONDS,
  LARGE_MOTIONS,
  SIT_DOWN_SECONDS,
  STAND_UP_SECONDS,
  findPath,
  isClearLine,
  isFree,
  lerpAngle,
  currentArea,
  moveProfileFor,
  type ActionType,
  type FloorPoint,
  type PostureKind
} from "./engine";

// 라룹이 펫: 플레이어(사람형)를 따라다니는 작은 라룹이(assets/models/writeloop.glb를 줄여 쓴다).
// 움직임만 계산한다. 막힌 곳은 플레이어와 같은 판정(engine의 isFree·findPath, 지금 구역의 막힌 칸·가게 계산대)을 쓴다.
// 그리기는 lobby3d-pet, 말풍선 글은 pet-lines가 맡는다.

/** 키 1.0인 라룹이 모델을 키우는 배율(월드 키). 플레이어 키 2.27의 약 1/3이다. */
export const PET_SCALE = 0.75;

/** 따라가기 수치(거리는 칸, 속도는 칸/초, 시간은 밀리초). */
export const PET_FOLLOW = {
  /** 플레이어와 이보다 멀어지면 따라가기 시작한다. */
  start: 1.7,
  /** 따라가서 멈추는 거리(플레이어에서). */
  stop: 1.15,
  /** 플레이어가 이보다 가까이 오면 비켜선다. */
  tooClose: 0.6,
  /** 설 자리까지 남은 거리에 곱해 속도로 삼는 값(플레이어가 걷기 2.4로 가면 설 자리에서 약 1.1칸 뒤를 따른다). 구역 배율(moveProfileFor)을 곱해 쓴다. */
  catchUp: 2.2,
  /** 가장 빠른 속도(플레이어 빠른 달리기 5.0보다 조금 빨라 따라잡는다). 구역 배율(moveProfileFor)을 곱해 쓴다. */
  maxSpeed: 5.6,
  /** 이보다 멀면(화면 밖) 플레이어 옆으로 옮겨 놓는다. */
  teleport: 12,
  /** 따라가려는데 이만큼 거의 나아가지 못하면(끼임) 플레이어 옆으로 옮겨 놓는다. */
  stuckMs: 2000,
  /** 막힌 곳을 돌아가는 길을 다시 찾는 가장 짧은 간격. */
  repathMs: 400,
  /** 말하는 동안은 이만큼 더 멀어져야 따라가기 시작한다(말풍선이 흔들리지 않게). */
  talkLeash: 1.5
} as const;

/** 가만히 있을 때의 동작 시간(밀리초). */
export const PET_IDLE = {
  /** 플레이어 곁에서 이만큼 가만히 있으면 앉는다(플레이어의 20초보다 짧다). */
  sitAfterMs: 8000,
  /** 서서 쉬는 동안 두리번거리는 간격(이 사이의 무작위 값). */
  lookMinMs: 4000,
  lookMaxMs: 7000
} as const;

/** 함께 쉴 자리에 닿은 뒤 앉기까지(밀리초). */
export const REST_SIT_AFTER_MS = 600;

/** 눌렀을 때 하는 말풍선이 떠 있는 시간(밀리초). */
export const PET_BUBBLE_MS = 6000;

/** 따라갈 플레이어의 지금 모습. */
export interface PetLeader {
  x: number;
  z: number;
  heading: number;
  /** 플레이어가 움직이는 중인지. 움직이는 동안은 멈추는 거리에 와도 계속 따라간다. */
  moving: boolean;
}

/** 말풍선 버튼이 할 일: 질문 고르기(쓰기 시작) 또는 쓰다 만 답 이어 쓰기. */
export type PetButtonKind = "question" | "resume" | "postcard";

export interface PetSpeech {
  line: string;
  button: { label: string; kind: PetButtonKind } | null;
  faceTo?: FloorPoint;
  automatic?: boolean;
  /**
   * 라룹이를 직접 눌러 건 대화(2인 확대 구도)면 true: 시간이 지나도 말풍선을 거두지 않고 닫을 때(hush)까지 둔다.
   * 붙든 동안은 그리기를 이어 가지 않는다(말풍선은 그대로 서 있다).
   */
  held?: boolean;
}

/** 옮겨 놓을 때 플레이어를 기준으로 볼 자리(오른쪽 뒤 → 왼쪽 뒤 → 옆 → 뒤 → 앞). x는 플레이어 오른쪽, z는 플레이어 앞. */
const BESIDE_OFFSETS: readonly FloorPoint[] = [
  { x: 0.8, z: -0.8 },
  { x: -0.8, z: -0.8 },
  { x: 1.1, z: 0 },
  { x: -1.1, z: 0 },
  { x: 0, z: -1.1 },
  { x: 0.8, z: 0.8 },
  { x: -0.8, z: 0.8 },
  { x: 0, z: 1.1 }
];

export class PetSim {
  x = 0;
  z = 0;
  vx = 0;
  vz = 0;
  heading = 0;
  reduceMotion = false;
  /** 앉기 자세(서 있으면 null). */
  posture: { kind: PostureKind; t: number } | null = null;
  /** 한 번 하는 동작(눌렸을 때 인사, 두리번). */
  action: { type: ActionType; t: number } | null = null;
  /** 따라가는 중인지(멈추는 거리까지 가면 끝난다). */
  following = false;
  /** 돌아가는 길(막힌 곳이 사이에 있을 때). 비었으면 곧장 간다. */
  private path: FloorPoint[] = [];
  private pathAtMs = -Infinity;
  private pathGoal: FloorPoint | null = null;
  /** 마지막으로 움직였거나 무언가 한 때. 이때부터 PET_IDLE.sitAfterMs가 지나면 앉는다. */
  private stillSinceMs: number | null = null;
  private nextLookMs: number | null = null;
  /** 끼임을 재는 기준(그때 자리와 시각). */
  private progress: { x: number; z: number; atMs: number } | null = null;
  private speech: (PetSpeech & { untilMs: number }) | null = null;
  private placed = false;
  private random: () => number;
  /** 함께 쉴 자리(플레이어가 침대에 누워 있을 때 침대 옆). 있으면 따라가기 대신 그곳으로 가서 앉는다. */
  private rest: FloorPoint | null = null;

  constructor(options?: { random?: () => number; reduceMotion?: boolean }) {
    this.random = options?.random ?? Math.random;
    this.reduceMotion = options?.reduceMotion ?? false;
  }

  /** 플레이어 옆에 다시 놓는다(구역을 옮길 때, 처음, 끼었을 때). 설 수 있는 자리가 없으면 플레이어 자리에 놓는다. */
  placeBeside(leader: PetLeader, nowMs: number): void {
    const spot = besideSpot(leader);
    this.x = spot.x;
    this.z = spot.z;
    this.vx = 0;
    this.vz = 0;
    this.heading = Math.atan2(leader.x - spot.x, leader.z - spot.z);
    this.path = [];
    this.pathGoal = null;
    this.following = false;
    this.posture = null;
    this.action = null;
    this.speech = null;
    this.progress = null;
    this.stillSinceMs = nowMs;
    this.nextLookMs = null;
    this.placed = true;
  }

  /**
   * 눌렸을 때: 멈춰서 화면 쪽을 보고 동작하며 말한다. 앉아 있었으면 일어난다.
   * "동작 줄이기"면 큰 동작(hop 등)은 손 흔들기로 바꾼다.
   */
  talk(speech: PetSpeech, action: ActionType | "sit_idle", nowMs: number): void {
    this.speech = { ...speech, untilMs: speech.held ? Infinity : nowMs + PET_BUBBLE_MS };
    this.following = false;
    this.path = [];
    this.vx = 0;
    this.vz = 0;
    if (action === "sit_idle") {
      this.posture = { kind: "sitting", t: 0 };
      this.action = null;
    } else {
      this.posture = null;
      this.action = { type: this.reduceMotion && LARGE_MOTIONS.has(action) ? "wave" : action, t: 0 };
    }
    this.stillSinceMs = nowMs;
  }

  /**
   * 함께 쉴 자리를 정한다(플레이어가 침대에 누우면 침대 옆, 일어나면 null). 자리가 바뀌면 그쪽으로 걸어가 곧 앉고,
   * null이 되면 일어나 다시 플레이어를 따라간다.
   */
  setRest(spot: FloorPoint | null): void {
    const same = spot && this.rest ? Math.hypot(spot.x - this.rest.x, spot.z - this.rest.z) < 1e-3 : spot === this.rest;
    if (same) return;
    this.rest = spot ? { x: spot.x, z: spot.z } : null;
    this.path = [];
    this.pathGoal = null;
    this.progress = null;
    this.following = spot !== null;
    if (this.posture && this.posture.kind !== "standing-up") this.posture = { kind: "standing-up", t: 0 };
  }

  /** 함께 쉬는 자리가 있는지(침대 옆에서 쉬는 중). */
  get resting(): boolean {
    return this.rest !== null;
  }

  /** 말풍선을 거둔다(다른 곳을 눌렀을 때). */
  hush(): void {
    this.speech = null;
  }

  /** 자동 안내는 플레이어 조작이 아니므로 상점·메뉴 HUD를 숨기지 않는다. */
  get tappedBubbleActive(): boolean {
    return this.speech !== null && !this.speech.automatic;
  }

  /** 라룹이를 직접 눌러 건 대화(held)가 이어지는 동안 라룹이 바닥 자리. 아니면 null. */
  heldTalkSpot(): FloorPoint | null {
    return this.speech?.held ? { x: this.x, z: this.z } : null;
  }

  hasRenderActivity(nowMs: number): boolean {
    return this.following || this.vx !== 0 || this.vz !== 0 || this.action !== null ||
      (this.posture !== null && this.posture.kind !== "sitting") ||
      (this.speech !== null && !this.speech.held && nowMs < this.speech.untilMs);
  }

  /** 지금 보일 말풍선. 움직이는 동안과 시간이 지난 뒤는 없다. */
  bubble(nowMs: number): PetSpeech | null {
    if (!this.speech || nowMs >= this.speech.untilMs || this.following) return null;
    const shown: PetSpeech = { line: this.speech.line, button: this.speech.button };
    if (this.speech.automatic) shown.automatic = true;
    if (this.speech.held) shown.held = true;
    return shown;
  }

  /** 한 프레임 진행. dt는 초. */
  update(dt: number, nowMs: number, leader: PetLeader): void {
    const step = Math.min(0.05, Math.max(0, dt));
    if (!this.placed || !isFree(this.x, this.z)) {
      // 처음이거나, 배치가 바뀌어 선 자리가 막혔으면 옮겨 놓는다
      this.placeBeside(leader, nowMs);
      return;
    }
    if (this.stillSinceMs === null) this.stillSinceMs = nowMs;
    if (this.speech && nowMs >= this.speech.untilMs) this.speech = null;

    const dx = leader.x - this.x;
    const dz = leader.z - this.z;
    const dist = Math.hypot(dx, dz);
    if (this.rest) {
      this.updateRest(step, nowMs, leader);
      return;
    }
    if (dist > PET_FOLLOW.teleport) {
      this.placeBeside(leader, nowMs);
      return;
    }

    // 따라가기 시작: 멀어졌거나(말하는 중이면 더 멀어져야) 너무 가까이 왔을 때
    const leash = PET_FOLLOW.start + (this.speech ? PET_FOLLOW.talkLeash : 0);
    if (!this.following && (dist > leash || dist < PET_FOLLOW.tooClose)) {
      this.following = true;
      this.speech = null;
      this.action = null;
      this.progress = { x: this.x, z: this.z, atMs: nowMs };
      if (this.posture && this.posture.kind !== "standing-up") this.posture = { kind: "standing-up", t: 0 };
    }

    // 앉기 자세: 일어나는 동안은 기다린다
    if (this.posture) {
      this.posture.t += step;
      if (this.posture.kind === "sitting-down" && this.posture.t >= SIT_DOWN_SECONDS) this.posture = { kind: "sitting", t: 0 };
      else if (this.posture.kind === "standing-up" && this.posture.t >= STAND_UP_SECONDS) {
        this.posture = null;
        this.stillSinceMs = nowMs;
      }
      if (this.posture) {
        this.vx = 0;
        this.vz = 0;
        if (this.following && this.progress) this.progress.atMs = nowMs;
        return;
      }
    }

    let desiredX = 0;
    let desiredZ = 0;
    const move = moveProfileFor(currentArea());
    if (this.following) {
      const goal = this.followGoal(leader, dist);
      const goalDist = goal ? Math.hypot(goal.x - this.x, goal.z - this.z) : 0;
      // 다 왔다: 설 자리에 닿았거나, 플레이어가 멈춰 있고 멈추는 거리 언저리에 왔다(플레이어가 움직이는 동안은 천천히 계속 따라간다)
      const settled = !leader.moving && (goalDist < 0.1 || (dist >= PET_FOLLOW.stop - 0.25 && dist <= PET_FOLLOW.stop + 0.05));
      const target = goal && !settled ? this.steerTarget(goal, nowMs) : null;
      // 설 자리 가까이 있으면(플레이어가 걷는 동안 곁에서 기다림) 끼인 것이 아니다
      if (goalDist < 0.5 && this.progress) this.progress = { x: this.x, z: this.z, atMs: nowMs };
      if (!goal || settled) {
        this.following = false;
        this.path = [];
        this.pathGoal = null;
        this.progress = null;
        this.stillSinceMs = nowMs;
      } else if (target) {
        const tx = target.x - this.x;
        const tz = target.z - this.z;
        const td = Math.hypot(tx, tz);
        if (td > 1e-4) {
          // 설 자리가 멀수록 빨리 간다(플레이어가 걸으면 걷기, 달리면 따라 달린다). 설 자리에 닿아 있으면 선다
          // 플레이어가 구역 배율만큼 빨라졌으니 따라잡는 속도와 최고 속도도 같은 배율로 올린다(설 자리 뒤 거리는 그대로)
          const scale = move.speedScale;
          const speed = goalDist < 0.05 ? 0 : Math.min(PET_FOLLOW.maxSpeed * scale, goalDist * PET_FOLLOW.catchUp * scale);
          desiredX = (tx / td) * speed;
          desiredZ = (tz / td) * speed;
        }
      }
    }

    const k = Math.min(1, step * move.accel);
    this.vx += (desiredX - this.vx) * k;
    this.vz += (desiredZ - this.vz) * k;
    const speed = Math.hypot(this.vx, this.vz);
    if (speed > 0.05) {
      const nx = this.x + this.vx * step;
      const nz = this.z + this.vz * step;
      if (isClearLine(this, { x: nx, z: nz })) {
        this.x = nx;
        this.z = nz;
      } else if (isClearLine(this, { x: nx, z: this.z })) {
        this.x = nx;
        this.vz = 0;
      } else if (isClearLine(this, { x: this.x, z: nz })) {
        this.z = nz;
        this.vx = 0;
      } else {
        this.vx = 0;
        this.vz = 0;
      }
    } else {
      this.vx = 0;
      this.vz = 0;
    }

    // 끼임: 따라가는데 한동안 거의 나아가지 못했으면 플레이어 옆으로 옮겨 놓는다
    if (this.following && this.progress) {
      if (Math.hypot(this.x - this.progress.x, this.z - this.progress.z) > 0.3) this.progress = { x: this.x, z: this.z, atMs: nowMs };
      else if (nowMs - this.progress.atMs >= PET_FOLLOW.stuckMs) {
        this.placeBeside(leader, nowMs);
        return;
      }
    }

    // 방향: 움직이면 가는 쪽, 말하는 중이면 화면 쪽, 서 있으면 플레이어 쪽
    let want: number | null = null;
    if (Math.hypot(this.vx, this.vz) > 0.3) want = Math.atan2(this.vx, this.vz);
    else if (this.speech) {
      const target = this.speech.faceTo;
      want = target ? Math.atan2(target.x - this.x, target.z - this.z) : 0;
    }
    else if (dist > 0.3) want = Math.atan2(dx, dz);
    if (want !== null) this.heading = lerpAngle(this.heading, want, Math.min(1, step * 8));

    if (this.action) {
      this.action.t += step;
      if (this.action.t >= ACTION_SECONDS[this.action.type]) this.action = null;
    }

    // 쉬기: 움직이거나 말하거나 동작하는 동안은 시간을 다시 잰다(두리번은 쉬는 동작이라 시간을 이어 잰다).
    // 오래 가만히 있으면 앉고, 그 전에는 가끔 두리번거린다
    const acting = this.action !== null && this.action.type !== "look";
    const busy = this.following || this.speech !== null || acting || Math.hypot(this.vx, this.vz) > 0.05;
    if (busy) {
      this.stillSinceMs = nowMs;
      this.nextLookMs = null;
      return;
    }
    if (nowMs - this.stillSinceMs >= PET_IDLE.sitAfterMs) {
      this.posture = { kind: "sitting-down", t: 0 };
      this.action = null;
      return;
    }
    if (this.action) return;
    if (this.nextLookMs === null) this.nextLookMs = nowMs + PET_IDLE.lookMinMs + this.random() * (PET_IDLE.lookMaxMs - PET_IDLE.lookMinMs);
    else if (nowMs >= this.nextLookMs && !this.reduceMotion) {
      this.action = { type: "look", t: 0 };
      this.nextLookMs = null;
    }
  }

  /** 함께 쉬기: 쉴 자리로 걸어가 플레이어(침대) 쪽을 보고 곧 앉는다. 갈 수 없으면 그 자리에 옮겨 놓는다. */
  private updateRest(step: number, nowMs: number, leader: PetLeader): void {
    const goal = this.rest!;
    if (!isFree(goal.x, goal.z)) {
      this.rest = null;
      return;
    }
    if (this.posture) {
      this.posture.t += step;
      if (this.posture.kind === "sitting-down" && this.posture.t >= SIT_DOWN_SECONDS) this.posture = { kind: "sitting", t: 0 };
      else if (this.posture.kind === "standing-up" && this.posture.t >= STAND_UP_SECONDS) this.posture = null;
      if (this.posture) {
        this.vx = 0;
        this.vz = 0;
        return;
      }
    }
    const goalDist = Math.hypot(goal.x - this.x, goal.z - this.z);
    if (this.following) {
      if (goalDist < 0.08) {
        this.following = false;
        this.x = goal.x;
        this.z = goal.z;
        this.vx = 0;
        this.vz = 0;
        this.stillSinceMs = nowMs;
      } else {
        if (!this.progress) this.progress = { x: this.x, z: this.z, atMs: nowMs };
        const target = this.steerTarget(goal, nowMs);
        if (!target || (Math.hypot(this.x - this.progress.x, this.z - this.progress.z) < 0.3 && nowMs - this.progress.atMs >= PET_FOLLOW.stuckMs)) {
          // 갈 길이 없거나 끼었으면 쉴 자리에 옮겨 놓는다
          this.x = goal.x;
          this.z = goal.z;
          this.progress = null;
          return;
        }
        if (Math.hypot(this.x - this.progress.x, this.z - this.progress.z) > 0.3) this.progress = { x: this.x, z: this.z, atMs: nowMs };
        const tx = target.x - this.x;
        const tz = target.z - this.z;
        const td = Math.max(1e-4, Math.hypot(tx, tz));
        const speed = Math.min(PET_FOLLOW.maxSpeed * 0.6, 0.6 + goalDist * PET_FOLLOW.catchUp);
        const nx = this.x + (tx / td) * speed * step;
        const nz = this.z + (tz / td) * speed * step;
        this.vx = (tx / td) * speed;
        this.vz = (tz / td) * speed;
        if (isClearLine(this, { x: nx, z: nz })) {
          this.x = nx;
          this.z = nz;
        }
        this.heading = lerpAngle(this.heading, Math.atan2(this.vx, this.vz), Math.min(1, step * 8));
        return;
      }
    }
    this.vx = 0;
    this.vz = 0;
    // 누운 플레이어 쪽을 보고, 잠깐 뒤 앉아 함께 쉰다
    this.heading = lerpAngle(this.heading, Math.atan2(leader.x - this.x, leader.z - this.z), Math.min(1, step * 6));
    if (this.stillSinceMs === null) this.stillSinceMs = nowMs;
    if (nowMs - this.stillSinceMs >= REST_SIT_AFTER_MS) {
      this.posture = { kind: "sitting-down", t: 0 };
      this.action = null;
    }
  }

  /**
   * 따라가서 설 자리: 플레이어에서 펫 쪽으로 멈추는 거리만큼 떨어진 곳. 그곳에 설 수 없으면 플레이어 둘레의 다른 자리.
   * 둘 다 없으면 null(따라가지 않는다).
   */
  private followGoal(leader: PetLeader, dist: number): FloorPoint | null {
    const ux = dist > 1e-4 ? (this.x - leader.x) / dist : 0;
    const uz = dist > 1e-4 ? (this.z - leader.z) / dist : -1;
    const straight = { x: leader.x + ux * PET_FOLLOW.stop, z: leader.z + uz * PET_FOLLOW.stop };
    if (isFree(straight.x, straight.z)) return straight;
    return besideCandidates(leader).find((p) => isFree(p.x, p.z)) ?? null;
  }

  /** 지금 향할 점: 설 자리가 곧장 보이면 그곳, 막혀 있으면 돌아가는 길의 다음 점(길은 가끔만 다시 찾는다). */
  private steerTarget(goal: FloorPoint, nowMs: number): FloorPoint | null {
    const here = { x: this.x, z: this.z };
    if (isClearLine(here, goal)) {
      this.path = [];
      this.pathGoal = null;
      return goal;
    }
    const goalMoved = !this.pathGoal || Math.hypot(this.pathGoal.x - goal.x, this.pathGoal.z - goal.z) > 0.5;
    if ((goalMoved || this.path.length === 0) && nowMs - this.pathAtMs >= PET_FOLLOW.repathMs) {
      this.pathAtMs = nowMs;
      this.pathGoal = goal;
      this.path = findPath(here, [goal]) ?? [];
    }
    while (this.path.length > 1 && Math.hypot(this.path[0].x - this.x, this.path[0].z - this.z) < 0.12) this.path.shift();
    return this.path[0] ?? null;
  }
}

/** 플레이어 둘레에서 볼 자리들(플레이어가 보는 쪽 기준, BESIDE_OFFSETS 순서). */
function besideCandidates(leader: PetLeader): FloorPoint[] {
  const sin = Math.sin(leader.heading);
  const cos = Math.cos(leader.heading);
  // 플레이어 앞 = (sin, cos), 오른쪽 = (-cos, sin)(+z를 볼 때 화면 왼쪽 -x가 오른쪽이다)
  return BESIDE_OFFSETS.map((o) => ({ x: leader.x + o.z * sin - o.x * cos, z: leader.z + o.z * cos + o.x * sin }));
}

/** 옮겨 놓을 자리: 설 수 있고 플레이어까지 막힘 없이 보이는 첫 후보. 없으면 플레이어 자리. */
export function besideSpot(leader: PetLeader): FloorPoint {
  const from = { x: leader.x, z: leader.z };
  return besideCandidates(leader).find((p) => isFree(p.x, p.z) && isClearLine(from, p)) ?? from;
}

/** walk 클립(0.8초, 두 걸음)을 배속 1로 틀 때 디딘 발이 뒤로 가는 속도(키 1.0 모델 단위/초). writeloop.glb의 발 뼈 움직임으로 잰 값. */
const PET_WALK_STRIDE_SPEED = 0.3;
const PET_WALK_SECONDS = 0.8;
/**
 * 걸음 위상이 1초에 나아가는 가장 큰 값(배속 2.08, 초당 5.2걸음). 작은 다리로 플레이어를 따라잡을 때 다리가 방정맞게 번지지 않게 자른다(그보다 빠르면 발이 조금 미끄러진다).
 * 플레이어 빠른 달리기 상한(초당 4.8걸음)보다 조금 잦게만 둬, 작은 펫이 종종거리는 맛은 남기되 허둥대지 않게 한다(2026-12-06, 옛 값 3.5 = 초당 7걸음).
 */
export const PET_MAX_PHASE_RATE = 2.6;
/** sit_idle 클립 길이(초). 반복한다. */
const PET_SIT_IDLE_SECONDS = 2;

const PET_POSTURE_CLIPS: Record<PostureKind, string> = {
  "sitting-down": "sit_down",
  sitting: "sit_idle",
  "standing-up": "stand_up"
};
/** 펫이 하는 동작의 클립(눌렸을 때 손 흔들기·폴짝·가리키기, 쉴 때 두리번). 그 밖의 동작은 클립 없이 서 있는다. */
const PET_ACTION_CLIPS: Partial<Record<ActionType, string>> = {
  wave: "wave",
  hop: "hop",
  point: "point",
  look: "look_around"
};

export interface PetClipState {
  idleWeight: number;
  walkWeight: number;
  /** 걸음 위상(한 바퀴 = 1)이 1초에 나아가는 양. */
  walkPhaseRate: number;
  actionClip: string | null;
  actionTime: number;
  actionWeight: number;
}

/** 펫의 상태(속력·앉기·동작)를 클립 무게로 옮긴다. 무게의 합은 늘 1이다(쉬는 T자세가 비치지 않게). */
export function petClipState(input: { speed: number; posture: PetSim["posture"]; action: PetSim["action"] }): PetClipState {
  const move = Math.min(1, input.speed / 0.8);
  const state: PetClipState = {
    idleWeight: 1 - move,
    walkWeight: move,
    walkPhaseRate: Math.min(PET_MAX_PHASE_RATE, input.speed / (PET_WALK_STRIDE_SPEED * PET_SCALE) / PET_WALK_SECONDS),
    actionClip: null,
    actionTime: 0,
    actionWeight: 0
  };
  const { posture, action } = input;
  if (posture) {
    state.actionClip = PET_POSTURE_CLIPS[posture.kind];
    state.actionTime = posture.kind === "sitting" ? posture.t % PET_SIT_IDLE_SECONDS : Math.min(posture.t, SIT_DOWN_SECONDS);
    state.actionWeight =
      posture.kind === "sitting-down"
        ? Math.min(1, posture.t / 0.2)
        : posture.kind === "standing-up"
          ? Math.min(1, Math.max(0, STAND_UP_SECONDS - posture.t) / 0.2)
          : 1;
    return state;
  }
  const clip = action ? PET_ACTION_CLIPS[action.type] : undefined;
  if (!action || !clip) return state;
  const length = ACTION_SECONDS[action.type];
  state.actionClip = clip;
  state.actionTime = action.t;
  state.actionWeight = Math.min(1, action.t / 0.2) * Math.min(1, Math.max(0, length - action.t) / 0.25);
  return state;
}
