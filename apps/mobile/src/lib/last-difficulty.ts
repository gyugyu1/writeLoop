import AsyncStorage from "@react-native-async-storage/async-storage";
import { isDailyDifficulty } from "./practice";
import type { DailyDifficulty } from "./types";

// 마지막으로 고르거나 들어간 질문 난이도. 알림을 눌렀을 때 그 난이도의 질문으로 보낸다. 계정 구분 없이 기기에 하나만 둔다.
const KEY = "writeloop:last-difficulty:v1";

export async function getLastDifficulty(): Promise<DailyDifficulty> {
  const saved = await AsyncStorage.getItem(KEY).catch(() => null);
  return saved && isDailyDifficulty(saved) ? saved : "I";
}

export async function saveLastDifficulty(difficulty: string) {
  if (isDailyDifficulty(difficulty)) await AsyncStorage.setItem(KEY, difficulty).catch(() => {});
}
