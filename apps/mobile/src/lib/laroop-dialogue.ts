import { StoryletHistory } from "./storylet-selector";
import type { NeighborId } from "./lobby3d/neighbor-house";
import type { NpcMissionSession } from "./types";

// 같은 키라도 역할과 카테고리가 계약과 다르면 그 줄은 사용할 수 없다.
const triggers = {
  scout: {
    postcard: ["postcard_unopened"], mission: ["mission_oliver", "mission_hazel", "mission_milo", "mission_luna", "mission_kyle"],
    writing: ["writing_not_started"], balance: ["loops_plentiful"]
  },
  scanner: {
    neighbor: ["near_chloe", "near_arthur", "near_leo", "near_celine", "near_oliver", "near_hazel",
      "near_milo", "near_luna", "near_kyle"],
    room: ["room_furnished", "room_sparse"], appearance: ["outfit_changed", "hair_changed", "makeup_changed"],
    outdoor_weather: ["outdoor_clear", "outdoor_cloudy", "outdoor_rain", "outdoor_snow"],
    outdoor_time: ["outdoor_morning", "outdoor_day", "outdoor_evening", "outdoor_night"], general: ["scan_anywhere"]
  },
  slang: {
    idle: ["idle_still"], shopping: ["shop_linger"], time: ["late_night"], weather: ["rain", "snow"],
    movement: ["walking_circles", "wall_blocked"]
  }
} as const;

type Keys<T> = T[keyof T] extends readonly (infer K)[] ? K : never;
export type ScoutKey = Keys<typeof triggers.scout>;
export type ScanKey = Keys<typeof triggers.scanner>;
export type SlangKey = Keys<typeof triggers.slang>;
type Trigger = ScoutKey | ScanKey | SlangKey;

const known = new Map<string, { role: string; category: string; key: Trigger }>();
for (const [role, categories] of Object.entries(triggers)) {
  for (const [category, keys] of Object.entries(categories)) {
    for (const key of keys) known.set(key, { role, category, key });
  }
}

interface Line {
  id: string;
  role: string;
  category: string;
  priority: number;
  version: number;
  triggerKey: Trigger;
  messageKo: string;
  expression: string | null;
  meaningKo: string | null;
  exampleEn: string | null;
}

export interface DialoguePack {
  date: string;
  dailyPack: Line[];
  commonPool: Line[];
}

export interface PetDialogueData {
  expressionSpoken?: () => void;
  unusedExpression?: () => string | undefined;
  pack: DialoguePack | null;
  recordsDate: string | null;
  missions: Partial<Record<NeighborId, Pick<NpcMissionSession, "missionDate" | "status" | "targetExpressions">>>;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function readLines(value: unknown): Line[] {
  if (!Array.isArray(value)) return [];
  const lines: Line[] = [];
  for (const row of value) {
    if (!record(row) || typeof row.triggerKey !== "string") continue;
    const trigger = known.get(row.triggerKey);
    if (!trigger || row.role !== trigger.role || row.category !== trigger.category ||
        typeof row.id !== "string" || !row.id.trim() || typeof row.messageKo !== "string" || !row.messageKo.trim() ||
        typeof row.priority !== "number" || !Number.isSafeInteger(row.priority) ||
        typeof row.version !== "number" || !Number.isSafeInteger(row.version)) continue;
    const { expression, meaningKo, exampleEn } = row;
    const hasEnglish = typeof expression === "string" && typeof meaningKo === "string" && typeof exampleEn === "string";
    if (!hasEnglish && !(expression === null && meaningKo === null && exampleEn === null)) continue;
    lines.push({ id: row.id, role: trigger.role, category: trigger.category, priority: row.priority, version: row.version,
      triggerKey: trigger.key, messageKo: row.messageKo.trim(), expression, meaningKo, exampleEn });
  }
  return lines;
}

export function readDialoguePack(value: unknown): DialoguePack | null {
  if (!record(value) || typeof value.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.date)) return null;
  return { date: value.date, dailyPack: readLines(value.dailyPack), commonPool: readLines(value.commonPool) };
}

/** 개인화 팩과 공통 팩의 표시 차례를 유지하고 같은 역할 안의 문구는 실제 사용 이력으로 고른다. */
export class DialogueRotation {
  private turns = new Map<string, number>();
  private histories = new Map<Trigger, StoryletHistory>();

  next(pack: DialoguePack | null, keys: readonly Trigger[]): string | null {
    if (!pack) return null;
    // 기존 개인화 → 공통, 주민 → 외모 → 주변 순서를 지키면서 같은 트리거의 변형만 경쟁시킨다.
    const pools = [pack.dailyPack, pack.commonPool].flatMap(source =>
      keys.map(key => source.filter(line => line.triggerKey === key)).filter(pool => pool.length));
    const total = pools.reduce((sum, pool) => sum + pool.length, 0);
    if (!total) return null;
    const group = keys.join(",");
    const turn = this.turns.get(group) ?? 0;
    let index = turn % total;
    const pool = pools.find(lines => {
      if (index < lines.length) return true;
      index -= lines.length;
      return false;
    })!;
    const trigger = pool[0].triggerKey;
    const history = this.histories.get(trigger) ?? new StoryletHistory();
    this.histories.set(trigger, history);
    const candidates = pool.map(payload => ({ id: payload.id, payload }));
    const selected = history.preview<Line | null>({}, candidates, { id: "builtin:" + trigger, payload: null }, pack.date);
    history.record(selected.id);
    this.turns.set(group, turn + 1);
    const line = selected.payload;
    if (!line) return null;
    return line.expression ? `${line.messageKo}\n${line.expression}` : line.messageKo;
  }
}
