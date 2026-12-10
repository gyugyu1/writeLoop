import { DOOR_OPEN_ANGLE, doorOpenCurve } from "./engine/doorway";
import { BODY_RADIUS, findPath, isClearLine } from "./engine/pathfinding";
import type { FloorPoint } from "./engine/types";
import type { NeighborId } from "./neighbor-house";
import type { VillageData } from "./village";
import { doorProtectedTiles, roamingSolidTiles, roamingWaypoints, safeStop } from "./village-smart-objects";

type Walker = FloorPoint & { id: NeighborId; heading: number; speed: number };
type Lane = { safe: FloorPoint; approach: FloorPoint; threshold: FloorPoint; length: number };
const distance = (a: FloorPoint, b: FloorPoint) => Math.hypot(a.x - b.x, a.z - b.z);
const OPEN_SECONDS = .32;
const FADE_SECONDS = .35;

function lanes(data: VillageData, id: NeighborId, front?: number): Lane[] {
  const house = data.places[`${id}House`];
  const approach = house.approach[0];
  const threshold = { x: approach.x, z: front ?? house.faceTo.z };
  if (data.size.canTravel && !data.size.canTravel(threshold.x, threshold.z - .4, approach.x, approach.z, BODY_RADIUS)) return [];
  const solid = doorProtectedTiles(data, approach);
  const result: Lane[] = [];
  for (const [dx, dz] of [[3, 1], [-3, 1], [2, 2.5], [-2, 2.5], [0, 3.5]]) {
    const safe = { x: approach.x + dx, z: approach.z + dz };
    if (safeStop(data, safe) && isClearLine(safe, approach, solid, data.size)) {
      result.push({ safe, approach, threshold, length: distance(safe, approach) + distance(approach, threshold) });
    }
  }
  return result;
}

function lanePoint(lane: Lane, progress: number): FloorPoint {
  const front = distance(lane.approach, lane.threshold);
  if (progress <= front) return { x: lane.threshold.x, z: lane.threshold.z + progress };
  const t = (progress - front) / (lane.length - front);
  return { x: lane.approach.x + (lane.safe.x - lane.approach.x) * t, z: lane.approach.z + (lane.safe.z - lane.approach.z) * t };
}

export interface PassageFrame {
  blockedHouse?: string | null;
  talking?: string | null;
  reduceMotion?: boolean;
  doorFrames?: Partial<Record<string, { front: number }>>;
}

/** 전용 구간의 이동 거리가 경첩 면(0)을 지나는 순간에만 실내·외 점유를 넘긴다. */
export class ResidentPassage<T extends Walker> {
  private stage: "plan" | "approach" | "lane" | "close" | "fade" | "done" = "plan";
  private lane?: Lane;
  private path: FloorPoint[] = [];
  private progress = 0;
  private opening = 0;
  private remaining = 0;
  private attempts = 0;
  private elapsed = 0;
  crossed = false;
  walking = false;
  opacity = 1;
  outside: boolean;

  constructor(public direction: "exiting" | "returning", readonly walker: T) {
    this.outside = direction === "returning";
  }

  get angle() { return DOOR_OPEN_ANGLE * doorOpenCurve(this.opening); }
  get done() { return this.stage === "done"; }

  private retry() {
    this.walking = false;
    this.stage = "plan";
    this.remaining = .5;
    if (this.attempts >= 3) this.stage = this.outside ? "fade" : "done";
  }

  private plan(data: VillageData, front?: number) {
    this.attempts++;
    const candidates = lanes(data, this.walker.id, front);
    const solid = roamingSolidTiles(data);
    candidates.sort((a, b) => distance(this.walker, a.safe) - distance(this.walker, b.safe));
    for (let i = 0; i < candidates.length; i++) {
      const lane = candidates[(i + this.attempts - 1) % candidates.length];
      if (this.direction === "exiting") {
        const goals = roamingWaypoints(data).filter(p => distance(lane.safe, p) > 2);
        if (!findPath(lane.safe, goals, solid, data.size)) continue;
        this.progress = -.4;
        this.stage = "lane";
      } else {
        const path = findPath(this.walker, [lane.safe], solid, data.size);
        if (!path) continue;
        this.path = path;
        this.progress = lane.length;
        this.elapsed = 0;
        this.stage = "approach";
      }
      this.lane = lane;
      return;
    }
    this.retry();
  }

  private move(to: FloorPoint) {
    const r = this.walker;
    if (distance(r, to) > .001) r.heading = Math.atan2(to.x - r.x, to.z - r.z);
    r.x = to.x;
    r.z = to.z;
    this.walking = true;
  }

  step(data: VillageData, dt: number, wanted: boolean, frame: PassageFrame, player: FloorPoint | null) {
    this.walking = false;
    if (!this.crossed && this.stage === "close" && !this.outside && wanted) this.stage = "lane";
    if (!this.crossed && this.stage !== "close" && this.outside === wanted) {
      if (this.stage === "lane" && (this.outside || this.opening > 0)) {
        if (this.outside && (this.progress < this.lane!.length || this.opening === 1)) {
          // 이미 안전 지점을 떠났으면 전용 구간을 되짚는다.
          this.direction = "exiting";
          this.crossed = true;
        } else {
          this.stage = "close";
        }
      } else {
        this.stage = "done";
        this.opacity = 1;
        return;
      }
    }
    const house = `${this.walker.id}House`;
    const blocked = frame.blockedHouse === house;
    if (blocked && this.stage !== "approach") return;
    if (this.stage === "plan") {
      this.remaining -= dt;
      if (this.remaining <= 0) this.plan(data, frame.doorFrames?.[house]?.front);
    } else if (this.stage === "approach") {
      this.elapsed += dt;
      const next = this.path[0];
      if (!next) {
        this.stage = "lane";
        return;
      }
      const gap = distance(this.walker, next);
      const t = gap ? Math.min(1, dt * this.walker.speed / gap) : 1;
      const p = { x: this.walker.x + (next.x - this.walker.x) * t, z: this.walker.z + (next.z - this.walker.z) * t };
      if (isClearLine(this.walker, p, roamingSolidTiles(data), data.size) && (!player || distance(p, player) >= .65)) {
        this.move(p);
        if (t === 1) this.path.shift();
        this.remaining = 0;
      } else this.remaining += dt;
      if (this.remaining >= 1.5 || this.elapsed >= 120) this.retry();
    } else if (this.stage === "lane") {
      const lane = this.lane!;
      this.opening = frame.reduceMotion ? 1 : Math.min(1, this.opening + dt / OPEN_SECONDS);
      if (this.opening < 1) return;
      const exiting = this.direction === "exiting";
      const speed = dt * this.walker.speed;
      this.progress = exiting ? Math.min(lane.length, this.progress + speed) : Math.max(-.4, this.progress - speed);
      this.move(lanePoint(lane, this.progress));
      if (this.outside !== (this.progress >= 0)) {
        this.outside = !this.outside;
        this.crossed = true;
      }
      if (exiting ? this.progress >= lane.length : this.progress <= -.4) this.stage = "close";
    } else if (this.stage === "close") {
      this.opening = frame.reduceMotion ? 0 : Math.max(0, this.opening - dt / OPEN_SECONDS);
      if (!this.opening) this.stage = "done";
    } else if (this.stage === "fade") {
      this.opacity = Math.max(0, this.opacity - dt / FADE_SECONDS);
      if (!this.opacity) {
        this.outside = false;
        this.stage = "done";
      }
    }
  }
}
