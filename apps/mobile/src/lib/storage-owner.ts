import * as SecureStore from "expo-secure-store";
import { currentAuthGeneration } from "./auth-expiry";

const SESSION_USER_CACHE_KEY = "writeloop_session_user";
export const GUEST_STORAGE_OWNER_SCOPE = "guest";
let activeOwnerScopeCache: string | null = null;
export type SessionStorageOwner = { readonly userId: number; readonly generation: number };
let sessionOwner: SessionStorageOwner | null = null;
let confirmedOwner: SessionStorageOwner | null = null;

type CachedSessionUser = {
  id?: number | null;
};

function parseCachedSessionUser(rawValue: string | null): CachedSessionUser | null {
  if (!rawValue) {
    return null;
  }

  try {
    return JSON.parse(rawValue) as CachedSessionUser;
  } catch {
    return null;
  }
}

export async function getActiveStorageOwnerScope() {
  if (activeOwnerScopeCache) {
    return activeOwnerScopeCache;
  }

  const rawValue = await SecureStore.getItemAsync(SESSION_USER_CACHE_KEY);
  const cachedUser = parseCachedSessionUser(rawValue);
  const userId = cachedUser?.id;

  // 기기에서 읽는 사이 로그인·로그아웃(세션)이 정한 주인을 옛 값으로 덮지 않는다.
  activeOwnerScopeCache ??=
    typeof userId === "number" && Number.isFinite(userId) && userId > 0
      ? `user:${userId}`
      : GUEST_STORAGE_OWNER_SCOPE;

  return activeOwnerScopeCache;
}

export function isGuestStorageOwnerScope(ownerScope: string) {
  return ownerScope === GUEST_STORAGE_OWNER_SCOPE;
}

// 저장된 항목을 지금 사용자에게 보여 줄지 정한다.
// - owned: 지금 주인의 항목
// - claim: 이 기기에서 게스트로 저장한 항목. 로그인한 사용자가 이어받으므로, 주인을 바꿔 다시 저장한 뒤 보여 준다.
//   서버도 guestId를 함께 받으면 게스트 세션을 이 사용자에게 넘겨준다.
// - other: 다른 사용자의 항목
// storedOwnerScope가 null이면 주인을 적지 않던 예전 형식이라 게스트 항목으로 본다.
export function resolveStoredOwnership(
  storedOwnerScope: string | null,
  activeOwnerScope: string
): "owned" | "claim" | "other" {
  if (storedOwnerScope === activeOwnerScope) {
    return "owned";
  }
  if (storedOwnerScope === null || isGuestStorageOwnerScope(storedOwnerScope)) {
    return isGuestStorageOwnerScope(activeOwnerScope) ? "owned" : "claim";
  }
  return "other";
}

/** 지금 기기 저장소의 주인 범위(세션이 정한 값, 아직 모르면 null). 화면 밖에서 늦게 온 응답이 다른 계정 것인지 볼 때 쓴다. */
export function activeStorageOwnerScopeNow(): string | null {
  return activeOwnerScopeCache;
}

/** 세션에서 설정한 소유자. 계정이나 인증 세대가 바뀌면 이전 소유자 객체도 만료된다. */
export function getSessionStorageOwner(userId: number | null | undefined): SessionStorageOwner | null {
  return sessionOwner && sessionOwner.userId === userId && sessionOwner.generation === currentAuthGeneration()
    ? sessionOwner
    : null;
}

/** Expiry keeps draft ownership, but invalidates in-flight session-owned operations. */
export function releaseSessionStorageOwner() {
  confirmedOwner = null;
  sessionOwner = null;
}

export function setActiveStorageOwnerScope(userId?: number | null, confirmed = true) {
  if (typeof userId !== "number" || !Number.isFinite(userId) || userId <= 0) {
    activeOwnerScopeCache = GUEST_STORAGE_OWNER_SCOPE;
    releaseSessionStorageOwner();
    return;
  }

  activeOwnerScopeCache = `user:${userId}`;
  if (!getSessionStorageOwner(userId)) {
    sessionOwner = { userId, generation: currentAuthGeneration() };
    confirmedOwner = null;
  }
  if (confirmed) confirmedOwner = sessionOwner;
}

export function currentOwner() {
  const scope = activeStorageOwnerScopeNow();
  return scope?.startsWith("user:") ? getSessionStorageOwner(Number(scope.slice(5))) : null;
}

export function isCurrentOwner(owner: SessionStorageOwner) {
  return getSessionStorageOwner(owner.userId) === owner;
}

export function currentConfirmedOwner() {
  return confirmedOwner && isCurrentOwner(confirmedOwner) ? confirmedOwner : null;
}
