import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { playSfx } from "@/lib/audio/sfx";
import type { LobbySim } from "@/lib/lobby3d/engine";
import type { OutdoorPropId } from "@/lib/lobby3d/outdoor-prop-catalog";
import { villageSceneOf, withVillagePlayerProps, type VillageData } from "@/lib/lobby3d/village";
import { pocketFrontSpot, VillagePocket } from "@/lib/lobby3d/village-outdoor-edit";
import {
  emptyOutdoorPocket,
  getOutdoorAccountView,
  loadOutdoorAccountCache,
  refreshOutdoorAccount,
  saveOutdoorPlacement,
  subscribeOutdoorAccount
} from "@/lib/lobby3d/village-outdoor-account";
import {
  loadVillageOutdoorState,
  saveVillageOutdoorState,
  starterPocket,
  villageOutdoorOwnerNow,
  type OutdoorPocketCounts,
  type PlayerOutdoorProp
} from "@/lib/lobby3d/village-outdoor-storage";
import {
  activeStorageOwnerScopeNow,
  getActiveStorageOwnerScope,
  GUEST_STORAGE_OWNER_SCOPE,
  isGuestStorageOwnerScope
} from "@/lib/storage-owner";
import type { VillageOutdoorPreview } from "@/components/lobby3d/canvas/types";
import {
  OUTDOOR_POCKET_EMPTY,
  OUTDOOR_POCKET_INVALID,
  OUTDOOR_POCKET_LIMIT,
  OUTDOOR_POCKET_ROTATE_BLOCKED,
  OUTDOOR_POCKET_SAVE_FAILED,
  OUTDOOR_POCKET_STACKED,
  OUTDOOR_POCKET_SYNCING
} from "./constants";

// 마을 소지품(동물의 숲 방식): 편집 모드 없이 평소 마을에서 소지품을 열어 소품을 꺼내 캐릭터 앞에 놓고,
// 놓인 내 소품을 눌러 돌리거나 줍는다. 바뀔 때마다 바로 저장한다: 로그인 계정은 서버(village-outdoor-account),
// 게스트는 기기 저장소의 체험용 처음 소지품.

/** 꺼내 든 소품(캐릭터 앞 미리 보기). */
export interface PocketHoldView {
  part: OutdoorPropId;
  turns: number;
  valid: boolean;
}

/** 눌러 고른 내 소품(가까이 가면 작은 동작 막대). */
export interface PocketTargetView {
  id: string;
  part: OutdoorPropId;
}

/** 소품 앞으로 걸어가는 대신 바로 막대를 띄우는 거리. */
export const POCKET_TARGET_NEAR = 2.2;

function previewKey(p: VillageOutdoorPreview | null): string {
  return p ? `${p.part}:${p.x}:${p.z}:${p.rotationY}:${p.valid ? 1 : 0}` : "";
}

async function resolveOutdoorOwner(): Promise<string> {
  const sync = activeStorageOwnerScopeNow();
  if (sync) return sync;
  try {
    return await getActiveStorageOwnerScope();
  } catch {
    return villageOutdoorOwnerNow();
  }
}

/** 서버에 보유·배치를 두는 계정의 주인 범위(게스트·아직 모름이면 null). */
function accountOwnerOf(signedIn: boolean, owner: string | null): string | null {
  return signedIn && owner && !isGuestStorageOwnerScope(owner) ? owner : null;
}

/** 처음 그릴 상태. 로그인 계정(또는 주인을 아직 모름)은 0개부터이고 처음 소지품을 주지 않는다. */
function initialPocketState(signedIn: boolean) {
  const owner = activeStorageOwnerScopeNow();
  const account = accountOwnerOf(signedIn, owner);
  if (account) {
    const view = getOutdoorAccountView(account);
    return { placed: view.placed, pocket: view.pocket };
  }
  return { placed: [], pocket: signedIn && !owner ? emptyOutdoorPocket() : starterPocket() };
}

const placedKey = (list: readonly PlayerOutdoorProp[]) => list.map((p) => `${p.id}:${p.part}:${p.x}:${p.z}:${p.rotationY}`).join("|");

export function useVillagePocket({
  baseVillageData,
  villageLayoutKey,
  signedIn,
  sim,
  showToast
}: {
  baseVillageData: VillageData;
  villageLayoutKey?: string;
  signedIn: boolean;
  sim: LobbySim;
  showToast: (message: string) => void;
}) {
  const baseScene = villageSceneOf(baseVillageData);
  const baseSceneRef = useRef(baseScene);
  baseSceneRef.current = baseScene;
  const [initialPocket] = useState(() => new VillagePocket(baseScene, initialPocketState(signedIn)));
  const pocketRef = useRef(initialPocket);
  const ownerRef = useRef<string>(villageOutdoorOwnerNow());
  const accountRef = useRef<string | null>(accountOwnerOf(signedIn, activeStorageOwnerScopeNow()));
  const dirtyRef = useRef(false);
  const [placed, setPlaced] = useState<readonly PlayerOutdoorProp[]>(() => initialPocket.placed);
  const [counts, setCounts] = useState<OutdoorPocketCounts>(() => initialPocket.pocket);
  /** 서버 상태를 받은 로그인 계정에 남은 소품이 하나도 없다(상점 안내를 보인다). */
  const [emptyAccount, setEmptyAccount] = useState(false);
  const [pocketOpen, setPocketOpen] = useState(false);
  const holdRef = useRef<{ part: OutdoorPropId; turns: number } | null>(null);
  const [holdView, setHoldView] = useState<PocketHoldView | null>(null);
  const targetRef = useRef<{ id: string; part: OutdoorPropId; walking: boolean } | null>(null);
  const [targetView, setTargetView] = useState<PocketTargetView | null>(null);
  const [outdoorPreview, setOutdoorPreview] = useState<VillageOutdoorPreview | null>(null);
  const outdoorPreviewLive = useRef<VillageOutdoorPreview | null>(null);
  const previewKeyRef = useRef("");

  const show = useCallback((pocket: VillagePocket) => {
    pocketRef.current = pocket;
    const next = pocket.placed;
    setPlaced((current) => (placedKey(current) === placedKey(next) ? current : next));
    setCounts(pocket.pocket);
  }, []);

  // 로그인 계정은 서버 상태(조회·구매·저장이 바뀔 때마다 따라간다), 게스트는 기기 저장소에서 불러온다
  // (게스트는 그사이 바꾼 것이 있으면 바꾼 것을 지킨다)
  useEffect(() => {
    let alive = true;
    let unsubscribe: (() => void) | undefined;
    dirtyRef.current = false;
    accountRef.current = accountOwnerOf(signedIn, activeStorageOwnerScopeNow());
    setEmptyAccount(false);
    void (signedIn ? resolveOutdoorOwner() : Promise.resolve(GUEST_STORAGE_OWNER_SCOPE)).then(async (owner) => {
      if (!alive) return;
      ownerRef.current = owner;
      const account = accountOwnerOf(signedIn, owner);
      accountRef.current = account;
      if (account) {
        const apply = () => {
          const view = getOutdoorAccountView(account);
          const pocket = new VillagePocket(baseSceneRef.current, view, { limit: view.maxPlaced });
          show(pocket);
          setEmptyAccount(view.synced && Object.values(view.pocket).every((n) => n <= 0));
          if (targetRef.current && !pocket.find(targetRef.current.id)) {
            targetRef.current = null;
            setTargetView(null);
          }
        };
        unsubscribe = subscribeOutdoorAccount(account, apply);
        apply();
        void loadOutdoorAccountCache(account);
        // 조회에 실패하면 캐시를 보여 주고, 바꾸려 할 때 다시 조회한다
        void refreshOutdoorAccount(account).catch(() => {});
        return;
      }
      const loaded = await loadVillageOutdoorState(owner);
      if (!alive || dirtyRef.current) return;
      show(new VillagePocket(baseSceneRef.current, loaded));
    });
    return () => {
      alive = false;
      unsubscribe?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn, villageLayoutKey]);

  useEffect(() => {
    pocketRef.current.setData(baseScene);
    previewKeyRef.current = "";
  }, [baseScene]);

  const activeVillageData = useMemo(() => withVillagePlayerProps(baseVillageData, placed), [baseVillageData, placed]);

  /** 바뀐 소지품·놓인 소품을 화면에 알리고 바로 저장한다. */
  const commit = useCallback(() => {
    const pocket = pocketRef.current;
    dirtyRef.current = true;
    const account = accountRef.current;
    if (account) {
      void saveOutdoorPlacement(account, pocket.placed).catch(() => showToast(OUTDOOR_POCKET_SAVE_FAILED));
      return;
    }
    setPlaced(pocket.placed);
    setCounts(pocket.pocket);
    const owner = signedIn ? activeStorageOwnerScopeNow() ?? ownerRef.current : GUEST_STORAGE_OWNER_SCOPE;
    ownerRef.current = owner;
    void saveVillageOutdoorState(owner, { placed: pocket.placed, pocket: pocket.pocket });
  }, [signedIn, showToast]);

  /** 서버 상태를 아직 못 받은 계정은 배치를 바꾸지 않는다(옛 캐시로 서버 배치를 덮지 않게). */
  const editBlocked = useCallback(() => {
    const account = accountRef.current;
    if (!account || getOutdoorAccountView(account).synced) return false;
    showToast(OUTDOOR_POCKET_SYNCING);
    void refreshOutdoorAccount(account).catch(() => {});
    return true;
  }, [showToast]);

  const setPreview = useCallback((next: VillageOutdoorPreview | null) => {
    outdoorPreviewLive.current = next;
    const key = previewKey(next);
    if (key === previewKeyRef.current) return;
    previewKeyRef.current = key;
    setOutdoorPreview(next);
    const hold = holdRef.current;
    setHoldView(hold && next ? { part: hold.part, turns: hold.turns, valid: next.valid } : null);
  }, []);

  /** 꺼내 든 소품의 캐릭터 앞자리를 다시 잰다. */
  const updateHold = useCallback(() => {
    const hold = holdRef.current;
    if (!hold) {
      setPreview(null);
      return;
    }
    const spot = pocketFrontSpot({ x: sim.x, z: sim.z, heading: sim.heading }, hold.part, hold.turns);
    const pocket = pocketRef.current;
    setPreview({
      part: hold.part,
      x: spot.x,
      y: baseSceneRef.current.getTerrainHeight(spot.x, spot.z),
      z: spot.z,
      rotationY: spot.rotationY,
      valid: pocket.canPlace(spot)
    });
  }, [sim, setPreview]);

  const closeTarget = useCallback(() => {
    if (!targetRef.current) return;
    targetRef.current = null;
    setTargetView(null);
  }, []);

  const cancelHold = useCallback(() => {
    if (!holdRef.current) return;
    holdRef.current = null;
    setPreview(null);
    setHoldView(null);
  }, [setPreview]);

  const openPocket = useCallback(() => {
    closeTarget();
    setPocketOpen(true);
  }, [closeTarget]);
  const closePocket = useCallback(() => setPocketOpen(false), []);

  /** 소지품에서 하나 골라 캐릭터 앞에 꺼내 든다. */
  const holdPart = useCallback((part: OutdoorPropId) => {
    if (pocketRef.current.countOf(part) <= 0) {
      showToast(OUTDOOR_POCKET_EMPTY);
      return;
    }
    closeTarget();
    setPocketOpen(false);
    holdRef.current = { part, turns: 0 };
    previewKeyRef.current = "";
    updateHold();
  }, [closeTarget, showToast, updateHold]);

  const rotateHold = useCallback(() => {
    const hold = holdRef.current;
    if (!hold) return;
    hold.turns = (hold.turns + 1) % 4;
    playSfx("furnitureRotate");
    updateHold();
  }, [updateHold]);

  /** ✓ 여기에 놓기: 놓을 수 있으면 놓고 소지품에서 하나 뺀다. */
  const confirmHold = useCallback(() => {
    const hold = holdRef.current;
    if (!hold || editBlocked()) return;
    const spot = pocketFrontSpot({ x: sim.x, z: sim.z, heading: sim.heading }, hold.part, hold.turns);
    const { notice } = pocketRef.current.place(spot);
    if (notice === "invalid") {
      updateHold();
      showToast(OUTDOOR_POCKET_INVALID);
      return;
    }
    if (notice === "limit") {
      showToast(OUTDOOR_POCKET_LIMIT);
      return;
    }
    if (notice === "empty") {
      showToast(OUTDOOR_POCKET_EMPTY);
      cancelHold();
      return;
    }
    playSfx("furniturePlace");
    holdRef.current = null;
    setPreview(null);
    setHoldView(null);
    commit();
  }, [sim, showToast, updateHold, cancelHold, setPreview, commit, editBlocked]);

  /** 점 아래 내가 놓은 소품 id. */
  const propAt = useCallback((x: number, z: number): string | null => pocketRef.current.propAt(x, z)?.id ?? null, []);

  /** 놓인 내 소품을 눌렀을 때: 멀면 소품 앞으로 걸어가 막대를 띄우고, 가까우면 그 자리에서 바로 띄운다. */
  const tapPlacedProp = useCallback((id: string, nowMs: number, isFree: (x: number, z: number) => boolean) => {
    const pocket = pocketRef.current;
    const prop = pocket.find(id);
    if (!prop) return;
    const far = Math.hypot(prop.x - sim.x, prop.z - sim.z) > POCKET_TARGET_NEAR;
    const spot = far ? pocket.approachSpot(id, isFree, { x: sim.x, z: sim.z }) : null;
    if (spot && sim.goTo(spot, null)) {
      targetRef.current = { id, part: prop.part, walking: true };
      setTargetView(null);
      return;
    }
    // 가까우면 누른 곳으로 걷던 것을 멈추고 소품 쪽을 본다
    sim.placeAt({ x: sim.x, z: sim.z }, sim.heading, nowMs);
    sim.face(prop);
    targetRef.current = { id, part: prop.part, walking: false };
    setTargetView({ id, part: prop.part });
  }, [sim]);

  const rotateTarget = useCallback(() => {
    const target = targetRef.current;
    if (!target || editBlocked()) return;
    if (pocketRef.current.rotate(target.id) !== null) {
      showToast(OUTDOOR_POCKET_ROTATE_BLOCKED);
      return;
    }
    playSfx("furnitureRotate");
    commit();
  }, [showToast, commit, editBlocked]);

  const pickUpTarget = useCallback(() => {
    const target = targetRef.current;
    if (!target || editBlocked()) return;
    const notice = pocketRef.current.pickUp(target.id);
    if (notice === "stacked") {
      showToast(OUTDOOR_POCKET_STACKED);
      return;
    }
    if (notice !== null) {
      closeTarget();
      return;
    }
    playSfx("furnitureRemove");
    closeTarget();
    commit();
  }, [showToast, closeTarget, commit, editBlocked]);

  /** 매 프레임(마을): 든 소품이 캐릭터를 따라오고, 고른 소품 앞에 닿으면 막대를 띄우고, 다시 걸으면 막대를 닫는다. */
  const tick = useCallback(() => {
    if (holdRef.current) updateHold();
    const target = targetRef.current;
    if (!target) return;
    if (target.walking) {
      if (sim.walking) return;
      const prop = pocketRef.current.find(target.id);
      if (!prop) {
        closeTarget();
        return;
      }
      sim.face(prop);
      target.walking = false;
      setTargetView({ id: target.id, part: target.part });
    } else if (sim.walking) closeTarget();
  }, [sim, updateHold, closeTarget]);

  /** 마을을 떠나거나 다른 창을 열 때 모두 거둔다. */
  const resetPocket = useCallback(() => {
    cancelHold();
    closeTarget();
    setPocketOpen(false);
  }, [cancelHold, closeTarget]);

  return {
    activeVillageData,
    placed,
    counts,
    emptyAccount,
    limit: pocketRef.current.limit,
    pocketOpen,
    openPocket,
    closePocket,
    holdView,
    holdPart,
    rotateHold,
    confirmHold,
    cancelHold,
    targetView,
    propAt,
    tapPlacedProp,
    rotateTarget,
    pickUpTarget,
    closeTarget,
    tick,
    resetPocket,
    holding: holdView !== null,
    outdoorPreview,
    outdoorPreviewLive
  };
}
