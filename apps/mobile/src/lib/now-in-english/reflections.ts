import AsyncStorage from "@react-native-async-storage/async-storage";
import type { SessionStorageOwner } from "../storage-owner";
import { AI_REFLECTIONS_KEY, MAX_STORED_AI_REFLECTIONS } from "./constants";
import { currentOwner, inCallOrder, isCurrentOwner, parseStoredValue } from "./storage";
import type { NowInEnglishAiReflection, NowInEnglishEntry } from "./types";
import { isNowInEnglishAiReflection } from "./validators";

function reflectionCacheKey(owner: SessionStorageOwner) {
  return `${AI_REFLECTIONS_KEY}:user:${owner.userId}`;
}

async function readAiReflections(key: string) {
  const parsed = parseStoredValue(await AsyncStorage.getItem(key));
  return Array.isArray(parsed) ? parsed.filter(isNowInEnglishAiReflection) : [];
}

export function buildNowInEnglishEntrySignature(entries: NowInEnglishEntry[]) {
  return entries.map((entry) => `${entry.id}:${entry.createdAt}:${entry.text}`).join("|");
}

export async function getNowInEnglishAiReflection(dateKey: string) {
  const owner = currentOwner();
  if (!owner) return null;
  const key = reflectionCacheKey(owner);
  const reflections = await inCallOrder(key, () => readAiReflections(key));
  return isCurrentOwner(owner) ? reflections.find((reflection) => reflection.dateKey === dateKey) ?? null : null;
}

export async function saveNowInEnglishAiReflection(reflection: NowInEnglishAiReflection) {
  const owner = currentOwner();
  if (!owner) throw new Error("로그인 정보를 확인해 주세요.");
  const key = reflectionCacheKey(owner);
  return inCallOrder(key, async () => {
    const reflections = await readAiReflections(key);
    const next = [reflection, ...reflections.filter((item) => item.dateKey !== reflection.dateKey)]
      .sort((left, right) => right.dateKey.localeCompare(left.dateKey))
      .slice(0, MAX_STORED_AI_REFLECTIONS);
    await AsyncStorage.setItem(key, JSON.stringify(next));
    return reflection;
  });
}
