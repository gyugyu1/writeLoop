import AsyncStorage from "@react-native-async-storage/async-storage";

// 계정별 마지막 실제 발화 날짜만 보관한다. 화면 재진입과 앱 재시작 모두 같은 날짜를 쓴다.
const days = new Map<number, string | null>();

function key(userId: number) {
  return `laroop:saved-expression:last-spoken:${userId}`;
}

export async function loadPetExpressionDay(userId: number) {
  if (days.has(userId)) return;
  const date = await AsyncStorage.getItem(key(userId));
  if (!days.has(userId)) days.set(userId, date);
}

export function canSpeakPetExpression(userId: number, today: string) {
  return days.has(userId) && days.get(userId) !== today;
}

export function rememberPetExpressionDay(userId: number, today: string) {
  days.set(userId, today);
  void AsyncStorage.setItem(key(userId), today).catch(() => undefined);
}
