import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { currentAuthGeneration } from "./auth-expiry";
import {
  GUEST_STORAGE_OWNER_SCOPE,
  activeStorageOwnerScopeNow,
  getActiveStorageOwnerScope,
  isGuestStorageOwnerScope,
  resolveStoredOwnership
} from "./storage-owner";
import { normalizeDailyDifficulty } from "./practice";
import type { WritingDraft, WritingDraftType } from "./types";

const WRITING_DRAFT_KEY_PREFIX = "writeloop_mobile_draft";

type StoredWritingDraft = {
  ownerScope: string;
  draft: WritingDraft;
};

type DraftReadResult = WritingDraft | "unclaimed" | null;

function normalizeWritingDraft(draft: WritingDraft): WritingDraft {
  return {
    ...draft,
    selectedDifficulty: normalizeDailyDifficulty(draft.selectedDifficulty)
  };
}

function encodeKeyPart(value: string) {
  if (!value) {
    return "empty";
  }

  return Array.from(value, (char) =>
    (char.codePointAt(0) ?? 0).toString(16).padStart(6, "0")
  ).join("_");
}

// 초안 키는 계정(기기 저장소의 주인 범위)마다 따로 둔다(2026-11-30). 같은 기기에서 A 로그아웃 → B 로그인을
// 곧바로 하면 A 세대에 시작한 초안 삭제가 늦게 끝날 수 있는데, 키가 하나면 B의 같은 질문 초안을 지웠다.
// 계정 구분이 없던 예전 키(LEGACY)의 초안은 잃지 않게, 읽을 때 지금 주인 판정(owned·claim·other)대로 계정별 키로 옮긴다.
// 저장·삭제는 부른 때의 로그인 세대와 주인을 기억하고, 기기 저장소를 부르기 직전에 세대가 바뀌었으면(그사이 계정이 바뀜)
// 하지 않는다. 부른 쪽은 계정이 바뀐 뒤에 부르지 않아야 한다(바뀐 뒤 부르면 새 계정의 주인으로 잡힌다).
function buildDraftKey(ownerScope: string, promptId: string, draftType: WritingDraftType) {
  return `${WRITING_DRAFT_KEY_PREFIX}.${encodeKeyPart(ownerScope)}.${encodeKeyPart(promptId)}.${draftType}`;
}

function buildLegacyDraftKey(promptId: string, draftType: WritingDraftType) {
  return `${WRITING_DRAFT_KEY_PREFIX}.${encodeKeyPart(promptId)}.${draftType}`;
}

type DraftStorageOwner = {
  ownerScope: string;
  /** 부른 때의 로그인 세대가 아직 지금 세대인지 */
  isCurrent: () => boolean;
};


function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * 저장된 값을 읽는다. 주인을 적은 형식이면 그 주인, 예전 형식이면 null. 읽을 수 없거나 초안 모양(질문 id·초안 종류가 있는
 * 객체)이 아니면 "invalid"(손상 값으로 지운다)
 */
function parseStoredDraft(raw: string): { ownerScope: string | null; draft: WritingDraft } | "invalid" {
  try {
    const parsedValue: unknown = JSON.parse(raw);
    if (!isObject(parsedValue)) {
      return "invalid";
    }
    const isScoped = "draft" in parsedValue && typeof parsedValue.ownerScope === "string";
    const draft = isScoped ? parsedValue.draft : parsedValue;
    if (!isObject(draft) || typeof draft.promptId !== "string" || typeof draft.draftType !== "string") {
      return "invalid";
    }
    normalizeWritingDraft(draft as unknown as WritingDraft);
    return { ownerScope: isScoped ? (parsedValue.ownerScope as string) : null, draft: draft as unknown as WritingDraft };
  } catch {
    return "invalid";
  }
}

// 초안 저장소의 읽기·저장·삭제는 한 줄로 차례로 한다(2026-11-30 검토 지적). 같은 원본(게스트 키, 예전 키)을 A가 이어받는
// 사이 B로 바뀌어도, B의 읽기는 A의 이어받기가 끝난 뒤에 돌아 이미 옮겨진 원본을 다시 이어받지 않는다.
let draftQueue: Promise<unknown> = Promise.resolve();

function enqueueDraftTask<T>(task: () => Promise<T>): Promise<T> {
  const run = draftQueue.then(task);
  draftQueue = run.catch(() => undefined);
  return run;
}

/**
 * 부른 때의 로그인 세대와 주인으로 바로 줄에 넣는다(실제 순서가 부른 순서와 같게). 세션이 주인을 아직 모르면 차례가 왔을 때
 * 기기에서 읽는다. 차례가 왔을 때 세대나 주인이 이미 바뀌었으면 하지 않고 fallback을 돌려준다.
 * 기기 저장소를 부르기 직전마다 owner.isCurrent()로 다시 확인한다.
 */
function enqueueOwnedDraftTask<T>(fallback: T, task: (owner: DraftStorageOwner) => Promise<T>): Promise<T> {
  const generation = currentAuthGeneration();
  const ownerAtCall = activeStorageOwnerScopeNow();
  return enqueueDraftTask(async () => {
    const ownerScope = ownerAtCall ?? (await getActiveStorageOwnerScope());
    const owner: DraftStorageOwner = {
      ownerScope,
      isCurrent: () => currentAuthGeneration() === generation && activeStorageOwnerScopeNow() === ownerScope
    };
    return owner.isCurrent() ? task(owner) : fallback;
  });
}

// 긴 초안은 AsyncStorage에만 쓴다. 이전 버전의 SecureStore는 새 값이 없을 때만 읽는다.
async function readSecureDraft(key: string) {
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

async function readDraftKey(key: string) {
  const raw = await AsyncStorage.getItem(key);
  return raw === null ? { raw: await readSecureDraft(key), fromSecureStore: true } : { raw, fromSecureStore: false };
}

async function removeSecureDraft(key: string) {
  try {
    await SecureStore.deleteItemAsync(key);
    return true;
  } catch {
    return false;
  }
}

async function writeDraftKey(key: string, value: string) {
  await AsyncStorage.setItem(key, value);
  await removeSecureDraft(key);
}

async function removeDraftKey(key: string) {
  if (await removeSecureDraft(key)) {
    await AsyncStorage.removeItem(key);
  } else {
    // 삭제하지 못한 옛 원본이 되살아나거나 다른 계정에 다시 넘어가지 않게 빈 값으로 가린다.
    await AsyncStorage.setItem(key, "");
  }
}

async function writeOwnedDraft(owner: DraftStorageOwner, draft: WritingDraft) {
  if (!owner.isCurrent()) {
    return false;
  }
  await writeDraftKey(
    buildDraftKey(owner.ownerScope, draft.promptId, draft.draftType),
    JSON.stringify({
      ownerScope: owner.ownerScope,
      draft
    } satisfies StoredWritingDraft)
  );
  await deleteSharedKeyIfClaimable(owner, buildLegacyDraftKey(draft.promptId, draft.draftType));
  return true;
}

async function deleteKeyIfCurrent(owner: DraftStorageOwner, key: string) {
  if (!owner.isCurrent()) {
    return false;
  }
  await removeDraftKey(key);
  return true;
}

/**
 * 여러 계정이 이어받을 수 있는 원본(게스트 키, 예전 키)의 초안을 지금 계정의 키로 옮기고(이어받기) 그 초안을 돌려준다.
 * 1) 원본에 이어받은 주인을 먼저 적는다. 이때부터 이어받기가 정해져, 원본이 남아도 다른 계정에는 "다른 계정 것"으로 보여
 *    다시 이어받지 못한다(옮긴 뒤 원본 삭제가 실패해 앱을 다시 켜도 같다. 2026-11-30 다시 검토 지적).
 * 2) 이 계정 키로 저장하고 3) 원본을 지운다. 2·3은 이어받기가 정해진 뒤라 그사이 계정이 바뀌어도 마저 한다.
 * 원본에 이미 이 계정이 적혀 있으면 1은 건너뛴다. 1이 실패하면 본문을 넘기지 않는다.
 * 2·3만 실패한 경우에는 이 계정의 본문을 돌려줄 수 있다.
 */
async function claimDraft(
  owner: DraftStorageOwner,
  fromKey: string,
  draft: WritingDraft,
  ownership: "owned" | "claim"
): Promise<DraftReadResult> {
  if (!owner.isCurrent()) {
    return ownership === "owned" ? normalizeWritingDraft(draft) : "unclaimed";
  }
  const claimed = JSON.stringify({ ownerScope: owner.ownerScope, draft } satisfies StoredWritingDraft);
  if (ownership === "claim") {
    try {
      await AsyncStorage.setItem(fromKey, claimed);
    } catch {
      return "unclaimed";
    }
  }
  try {
    await writeDraftKey(buildDraftKey(owner.ownerScope, draft.promptId, draft.draftType), claimed);
    await removeDraftKey(fromKey);
  } catch {
    // 남은 원본은 이 계정이 적혀 있어 다음 읽기에서 다시 옮기거나 지운다
  }
  return normalizeWritingDraft(draft);
}

/**
 * 여러 계정이 이어받을 수 있는 원본 키를 읽어, 이 계정이 이어받을 수 있으면 이어받는다. 다른 계정이 이미 이어받은(그 주인이
 * 적힌) 원본이면 null. 읽을 수 없는 값은 지운다
 */
async function readSharedDraft(owner: DraftStorageOwner, key: string, readOnly: boolean): Promise<DraftReadResult> {
  const { raw } = await readDraftKey(key);
  if (!raw) {
    return null;
  }
  const stored = parseStoredDraft(raw);
  if (stored === "invalid") {
    if (!readOnly) {
      await deleteKeyIfCurrent(owner, key);
    }
    return null;
  }
  const ownership = resolveStoredOwnership(stored.ownerScope, owner.ownerScope);
  if (ownership === "other") {
    return null;
  }
  if (readOnly) {
    return ownership === "claim" ? "unclaimed" : normalizeWritingDraft(stored.draft);
  }
  return claimDraft(owner, key, stored.draft, ownership);
}

/** 원본 키를 이 계정이 이어받을 수 있는 값일 때만 지운다(다른 계정이 이어받은 원본은 남긴다) */
async function deleteSharedKeyIfClaimable(owner: DraftStorageOwner, key: string) {
  const { raw } = await readDraftKey(key);
  if (!raw) {
    return;
  }
  const stored = parseStoredDraft(raw);
  if (stored === "invalid" || resolveStoredOwnership(stored.ownerScope, owner.ownerScope) !== "other") {
    await deleteKeyIfCurrent(owner, key);
  }
}

export async function saveLocalWritingDraft(draft: WritingDraft) {
  await enqueueOwnedDraftTask(false, (owner) => writeOwnedDraft(owner, draft));
}

export function getLocalWritingDraft(promptId: string, draftType: WritingDraftType): Promise<WritingDraft | null>;
/** 원본을 바꾸지 않고 확인한다. 이어받기 전인 초안은 본문 대신 "unclaimed"를 돌려준다. */
export function getLocalWritingDraft(promptId: string, draftType: WritingDraftType, mode: "readOnly"): Promise<DraftReadResult>;
export async function getLocalWritingDraft(promptId: string, draftType: WritingDraftType, mode?: "readOnly") {
  const result = await enqueueOwnedDraftTask<DraftReadResult>(null, (owner) =>
    readOwnedDraft(owner, promptId, draftType, mode === "readOnly")
  );
  return result === "unclaimed" && !mode ? null : result;
}

async function readOwnedDraft(
  owner: DraftStorageOwner,
  promptId: string,
  draftType: WritingDraftType,
  readOnly: boolean
): Promise<DraftReadResult> {
  const legacyKey = buildLegacyDraftKey(promptId, draftType);
  const ownKey = buildDraftKey(owner.ownerScope, promptId, draftType);
  const { raw: ownRaw, fromSecureStore } = await readDraftKey(ownKey);
  const isGuest = isGuestStorageOwnerScope(owner.ownerScope);
  if (ownRaw) {
    const stored = parseStoredDraft(ownRaw);
    if (stored === "invalid") {
      if (!readOnly) {
        await deleteKeyIfCurrent(owner, ownKey);
      }
      return null;
    }
    // 게스트 키에 로그인 계정이 주인으로 적힌 원본이 남아 있을 수 있다.
    if (resolveStoredOwnership(stored.ownerScope, owner.ownerScope) === "other") {
      return null;
    }
    if (fromSecureStore && !readOnly && owner.isCurrent()) {
      try {
        await writeDraftKey(ownKey, ownRaw);
      } catch {
        // 복사가 실패해도 원본은 그대로 두고 이번에는 읽은 초안을 돌려준다.
      }
    }
    return normalizeWritingDraft(stored.draft);
  }
  if (isGuest) {
    return readSharedDraft(owner, legacyKey, readOnly);
  }

  // 이 기기에서 게스트로 저장한 초안(게스트 키)과 계정 구분이 없던 예전 키의 초안은 로그인한 계정이 이어받는다
  const guestKey = buildDraftKey(GUEST_STORAGE_OWNER_SCOPE, promptId, draftType);
  return (await readSharedDraft(owner, guestKey, readOnly)) ?? readSharedDraft(owner, legacyKey, readOnly);
}

/**
 * 지금 계정의 초안을 지운다. 이 계정이 이어받을 수 있는 초안(게스트 키, 예전 키)도 함께 지워, 지운 초안이 다음에 읽을 때
 * 다시 나타나지 않게 한다. 다른 계정의 초안이나 다른 계정이 이어받은 원본은 건드리지 않는다.
 */
export async function deleteLocalWritingDraft(promptId: string, draftType: WritingDraftType) {
  await enqueueOwnedDraftTask(undefined, async (owner) => {
    if (!isGuestStorageOwnerScope(owner.ownerScope)) {
      await deleteKeyIfCurrent(owner, buildDraftKey(owner.ownerScope, promptId, draftType));
    }
    await deleteSharedKeyIfClaimable(owner, buildDraftKey(GUEST_STORAGE_OWNER_SCOPE, promptId, draftType));
    await deleteSharedKeyIfClaimable(owner, buildLegacyDraftKey(promptId, draftType));
  });
}
