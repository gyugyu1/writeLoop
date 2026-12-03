import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useMemo, useState } from "react";
import { getVillage } from "@/lib/api";
import type { VillageSeed } from "@/lib/api/village";
import { buildVillageData, DEFAULT_VILLAGE_DATA, DEFAULT_VILLAGE_LAYOUT } from "@/lib/lobby3d/village";
import { generateVillageLayout } from "@/lib/lobby3d/village-generator";
import { loadRememberedVillage, rememberVillage } from "@/lib/lobby3d/village-storage";
import { getSessionStorageOwner, type SessionStorageOwner } from "@/lib/storage-owner";

type Loaded = { owner: SessionStorageOwner; descriptor: VillageSeed | null };

export function useVillageLayout(userId: number | null) {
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
  const data = useMemo(() => {
    const layout = seed && version ? generateVillageLayout(seed, version) : DEFAULT_VILLAGE_LAYOUT;
    return layout === DEFAULT_VILLAGE_LAYOUT ? DEFAULT_VILLAGE_DATA : buildVillageData(layout);
  }, [seed, version]);
  return {
    data,
    ready: userId === null || current !== null,
    roomKey: `${userId ?? "guest"}:${owner?.generation ?? "-"}`,
    layoutKey: `${seed ?? "default"}:${version ?? "-"}`
  };
}
