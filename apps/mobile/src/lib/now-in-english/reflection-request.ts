import { getNowReflection, requestNowInEnglishReflection } from "../api";
import type { SessionStorageOwner } from "../storage-owner";
import type { NowInEnglishReflectionResponse } from "../types";
import { isCurrentOwner } from "./storage";
import { getNowInEnglishDateKey } from "./time";

type Request = Promise<NowInEnglishReflectionResponse>;
type Pending = { callers: number; read?: ReturnType<typeof getNowReflection>; creation?: Request };
type ReflectionOptions = { knownMissing?: boolean; localEntryCount?: number };
const requests = new WeakMap<SessionStorageOwner, Map<string, Pending>>();

// 화면은 항상 GET을 먼저 한다. 그사이 선제 생성이 끝나도 같은 POST 결과를 받는다.
export async function loadPastReflection(owner: SessionStorageOwner, dateKey: string, {
  knownMissing = false, localEntryCount = 0
}: ReflectionOptions = {}) {
  function checkOwnerAndDate() {
    if (!isCurrentOwner(owner) || dateKey >= getNowInEnglishDateKey()) {
      throw new Error("지난 날짜의 회고만 열 수 있어요.");
    }
  }
  checkOwnerAndDate();
  const dates = requests.get(owner) ?? new Map<string, Pending>();
  requests.set(owner, dates);
  const pending = dates.get(dateKey) ?? { callers: 0 };
  pending.callers += 1;
  dates.set(dateKey, pending);
  function create() {
    checkOwnerAndDate();
    return pending.creation ??= requestNowInEnglishReflection({ dateKey, forceRefresh: false });
  }
  try {
    if (knownMissing && !pending.read) return await create();
    const saved = await (pending.read ??= getNowReflection(dateKey));
    if (saved && (localEntryCount === 0 || saved.entryCount === localEntryCount)) return saved;
    return await create();
  } finally {
    pending.callers -= 1;
    if (!pending.callers) dates.delete(dateKey);
  }
}
