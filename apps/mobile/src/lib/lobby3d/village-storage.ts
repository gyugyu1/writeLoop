import AsyncStorage from "@react-native-async-storage/async-storage";
import { isVillageSeed, type VillageSeed } from "../api/village";
import { getSessionStorageOwner, type SessionStorageOwner } from "../storage-owner";

const prefix = "writeloop.lobby3d.village.v1.";
let mutations = Promise.resolve();
let epoch = 0;

function enqueue(change: () => Promise<void>) {
  mutations = mutations.then(change).catch(() => {});
  return mutations;
}

export async function loadRememberedVillage(owner: SessionStorageOwner): Promise<VillageSeed | null> {
  const started = epoch;
  try {
    await mutations;
    if (getSessionStorageOwner(owner.userId) !== owner) return null;
    const raw = await AsyncStorage.getItem(prefix + owner.userId);
    if (!raw || epoch !== started || getSessionStorageOwner(owner.userId) !== owner) return null;
    const value: unknown = JSON.parse(raw);
    return isVillageSeed(value) ? value : null;
  } catch {
    return null;
  }
}

export function rememberVillage(owner: SessionStorageOwner, village: VillageSeed) {
  const started = epoch;
  return enqueue(async () => {
    if (started === epoch && getSessionStorageOwner(owner.userId) === owner) {
      await AsyncStorage.setItem(prefix + owner.userId, JSON.stringify(village));
    }
  });
}

export function forgetRememberedVillages() {
  epoch++;
  return enqueue(async () => {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(prefix));
    if (keys.length) await AsyncStorage.multiRemove(keys);
  });
}
