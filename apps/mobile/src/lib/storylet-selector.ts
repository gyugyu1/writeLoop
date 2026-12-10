import { hashSeed } from "./lobby3d/village-roaming-schedule";

const fields = {
  timeSlots: "timeSlot", phases: "phase", weather: "weather", locations: "location",
  zones: "zone", placeTags: "placeTags", activities: "activity", moods: "mood", tones: "tone"
} as const;
type Field = keyof typeof fields;
type Value = string | number;
export type StoryletFacts = Partial<Record<(typeof fields)[Field], Value | readonly Value[] | null>> & {
  friendship?: number | null;
  flags?: Readonly<Record<string, boolean | null | undefined>>;
};
export type Condition = Partial<Record<Field, readonly Value[]>> & {
  minFriendship?: number;
  maxFriendship?: number;
  requiredFlags?: readonly string[];
  excludedFlags?: readonly string[];
};
export interface Candidate<T> {
  id: string;
  payload: T;
  when?: Condition;
  cooldownEvents?: number;
}
export type Fallback<T> = Pick<Candidate<T>, "id" | "payload"> & { when?: never };
export interface Selection<T> {
  id: string;
  payload: T;
  specificity: number;
  usedFallback: boolean;
}

function specificity(facts: StoryletFacts, when: Condition = {}): number {
  let score = 0;
  for (const key of Object.keys(fields) as Field[]) {
    const allowed = when[key];
    if (!allowed) continue;
    const actual = facts[fields[key]];
    if (actual == null || !allowed.some(value => Array.isArray(actual) ? actual.includes(value) : value === actual)) return -1;
    score++;
  }
  if (when.minFriendship !== undefined || when.maxFriendship !== undefined) {
    const value = facts.friendship;
    if (value == null || !Number.isFinite(value) || value < (when.minFriendship ?? -Infinity) ||
        value > (when.maxFriendship ?? Infinity)) return -1;
    score++;
  }
  for (const key of ["requiredFlags", "excludedFlags"] as const) {
    const names = when[key];
    if (!names?.length) continue;
    if (!names.every(name => facts.flags?.[name] === (key === "requiredFlags"))) return -1;
    score++;
  }
  return score;
}

/** eventNo는 그룹에서 이번에 표시할 번호. history에는 후보별 마지막 실제 표시 번호만 둔다. */
export function select<T>(facts: StoryletFacts, candidates: readonly Candidate<T>[], fallback: Fallback<T>,
  history: ReadonlyMap<string, number>, seed: string, eventNo: number): Selection<T> {
  const ranked = candidates.map(candidate => ({
    candidate, score: specificity(facts, candidate.when),
    last: history.get(candidate.id) ?? -Infinity,
    hash: hashSeed(`${seed}|${eventNo}|${candidate.id}`)
  })).filter(({ candidate, score, last }) => score >= 0 && eventNo - last > (candidate.cooldownEvents ?? 1));
  ranked.sort((a, b) => b.score - a.score || a.last - b.last || a.hash - b.hash ||
    (a.candidate.id < b.candidate.id ? -1 : a.candidate.id > b.candidate.id ? 1 : 0));
  const best = ranked[0];
  return best ? { id: best.candidate.id, payload: best.candidate.payload, specificity: best.score, usedFallback: false }
    : { id: fallback.id, payload: fallback.payload, specificity: 0, usedFallback: true };
}

/** 한 그룹의 선택 미리보기와 실제 표시 기록을 분리한다. */
export class StoryletHistory {
  private lastShown = new Map<string, number>();
  private nextEvent = 1;

  preview<T>(facts: StoryletFacts, candidates: readonly Candidate<T>[], fallback: Fallback<T>, seed: string) {
    return select(facts, candidates, fallback, this.lastShown, seed, this.nextEvent);
  }

  record(id: string) {
    this.lastShown.set(id, this.nextEvent++);
  }
}
