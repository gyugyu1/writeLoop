import { currentAuthGeneration } from "../auth-expiry";

const TTL_MS = 5_000;
type Entry = { result: Promise<unknown>; expiresAt: number };
const reads = new Map<string, Entry>();
let owner: { userId: number; generation: number } | null = null;

export function currentHomeReadOwner() {
  return owner?.generation === currentAuthGeneration() ? owner : null;
}

type BalanceListener = (userId: number, balance: number) => void;
const balanceListeners = new Set<BalanceListener>();

export function onHomeBalance(listener: BalanceListener) {
  balanceListeners.add(listener);
  return () => { balanceListeners.delete(listener); };
}

export function publishHomeBalance(requestOwner: typeof owner, balance: number) {
  if (!requestOwner || requestOwner !== currentHomeReadOwner()) return;
  reads.set("loopPoints", { result: Promise.resolve({ balance }), expiresAt: Date.now() + TTL_MS });
  for (const listener of balanceListeners) listener(requestOwner.userId, balance);
}

export function invalidateHomeReads() {
  reads.clear();
}

export function setHomeReadUser(userId: number | null) {
  const generation = currentAuthGeneration();
  if (owner?.userId === userId && owner.generation === generation) return;
  invalidateHomeReads();
  owner = userId === null ? null : { userId, generation };
}

/** 등록된 계정의 홈 조회를 공유한다. 진행 중인 요청은 완료된 시점부터 TTL을 센다. */
export async function readForHome<T>(key: string, load: () => Promise<T>): Promise<T> {
  const requestOwner = owner;
  if (!requestOwner || requestOwner.generation !== currentAuthGeneration()) return load();

  let entry = reads.get(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    const next: Entry = { result: load(), expiresAt: Infinity };
    reads.set(key, next);
    next.result.then(
      (value) => {
        // 실패를 null로 돌려주는 조회(getLoopPoints·getWardrobe)는 5초간 재사용하지 않는다. 항목은 그대로 두어
        // 같이 기다리던 호출이 다시 읽지 않고, 다음 호출부터 새로 읽는다.
        next.expiresAt = value === null ? 0 : Date.now() + TTL_MS;
      },
      () => {
        if (reads.get(key) === next) reads.delete(key);
      }
    );
    entry = next;
  }
  const value = await entry.result;
  if (owner !== requestOwner || requestOwner.generation !== currentAuthGeneration()) {
    throw new Error("로그인한 계정이 바뀌었어요.");
  }
  // 쓰기 전에 시작한 조회가 뒤늦게 도착하면 지금 유효한 조회 결과를 돌려준다.
  if (reads.get(key) !== entry) return readForHome(key, load);
  return value as T;
}
