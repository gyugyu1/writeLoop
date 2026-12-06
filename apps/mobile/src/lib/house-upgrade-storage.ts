import AsyncStorage from "@react-native-async-storage/async-storage";
import { readHouseUpgradeState } from "./api/house-upgrade";
import type { HouseUpgradeState } from "./types/house-upgrade";
import { getSessionStorageOwner, type SessionStorageOwner } from "./storage-owner";

// 계정마다 마지막으로 받은 집 상태를 기기에 기억한다(마을 시드 기억 village-storage와 같은 방식).
// 다음에 열 때 서버 응답 전부터 그 계정의 집 크기·외관으로 짓고, 오프라인이면 그대로 쓴다.
// 주인(SessionStorageOwner)이 바뀌었으면(계정 전환·로그아웃·로그인 만료) 읽지도 쓰지도 않는다. 로그아웃하면 모두 지운다.
// 이번 요청에서 완공된 단계(justCompletedLevel)는 한 번만 알리는 값이라 기억하지 않는다.

const prefix = "writeloop.house-upgrade.v1.";
let mutations = Promise.resolve();
let epoch = 0;

function enqueue(change: () => Promise<void>) {
  mutations = mutations.then(change).catch(() => {});
  return mutations;
}

export async function loadRememberedHouse(owner: SessionStorageOwner): Promise<HouseUpgradeState | null> {
  const started = epoch;
  try {
    await mutations;
    if (getSessionStorageOwner(owner.userId) !== owner) return null;
    const raw = await AsyncStorage.getItem(prefix + owner.userId);
    if (!raw || epoch !== started || getSessionStorageOwner(owner.userId) !== owner) return null;
    return readHouseUpgradeState(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function rememberHouse(owner: SessionStorageOwner, state: HouseUpgradeState) {
  const started = epoch;
  return enqueue(async () => {
    if (started === epoch && getSessionStorageOwner(owner.userId) === owner) {
      await AsyncStorage.setItem(prefix + owner.userId, JSON.stringify({ ...state, justCompletedLevel: null }));
    }
  });
}

export function forgetRememberedHouses() {
  epoch++;
  return enqueue(async () => {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(prefix));
    if (keys.length) await AsyncStorage.multiRemove(keys);
  });
}
