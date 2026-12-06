import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useMemo, useState } from "react";
import { getVillage } from "@/lib/api";
import type { VillageSeed } from "@/lib/api/village";
import { buildVillageData, DEFAULT_VILLAGE_DATA, DEFAULT_VILLAGE_LAYOUT, isUpgradedHomeLevel } from "@/lib/lobby3d/village";
import { generateVillageLayout } from "@/lib/lobby3d/village-generator";
import { loadRememberedVillage, rememberVillage } from "@/lib/lobby3d/village-storage";
import { getSessionStorageOwner, type SessionStorageOwner } from "@/lib/storage-owner";

type Loaded = { owner: SessionStorageOwner; descriptor: VillageSeed | null };

/**
 * 계정의 시드 마을. homeLevel은 내 집의 완공 단계(인테리어 공방)로, 2~4면 증축한 집 모델의 문 자리로 집 문 앞을 옮기고 마을이 그 집 모델을 놓는다.
 * 단계가 바뀌면 마을 배치 키(layoutKey)도 바뀌어 마을을 새 집으로 다시 짓는다.
 */
export function useVillageLayout(userId: number | null, homeLevel = 1) {
  const owner = getSessionStorageOwner(userId);
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useFocusEffect(useCallback(() => {
    if (!owner) {
      setLoaded(null);
      return;
    }
    let active = true;
    let settled = false;
    const current = () => active && owner === getSessionStorageOwner(owner.userId);
    const apply = (descriptor: VillageSeed) => {
      if (current()) setLoaded({ owner, descriptor });
    };
    void loadRememberedVillage(owner).then((cached) => {
      if (cached && !settled) apply(cached);
    });
    void getVillage().then((value) => {
      settled = true;
      if (!current()) return;
      apply(value);
      void rememberVillage(owner, value);
    }).catch(() => {
      settled = true;
      if (current()) {
        setLoaded((prev) => prev?.owner === owner && prev.descriptor ? prev : { owner, descriptor: null });
      }
    });
    return () => { active = false; };
  }, [owner]));

  // A render during an account switch must already hide the previous session's layout.
  const current = owner && loaded?.owner === owner ? loaded : null;
  const seed = current?.descriptor?.seed;
  const version = current?.descriptor?.layoutVersion;
  const level = isUpgradedHomeLevel(homeLevel) ? homeLevel : 1;
  const data = useMemo(() => {
    const layout = seed && version ? generateVillageLayout(seed, version) : DEFAULT_VILLAGE_LAYOUT;
    if (layout === DEFAULT_VILLAGE_LAYOUT && level === 1) return DEFAULT_VILLAGE_DATA;
    return buildVillageData(layout, { homeLevel: level });
  }, [seed, version, level]);
  return {
    data,
    ready: userId === null || current !== null,
    roomKey: `${userId ?? "guest"}:${owner?.generation ?? "-"}`,
    layoutKey: `${seed ?? "default"}:${version ?? "-"}${level > 1 ? `:home${level}` : ""}`
  };
}
