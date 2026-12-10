import AsyncStorage from "@react-native-async-storage/async-storage";
import { canSpeakPetExpression, loadPetExpressionDay, rememberPetExpressionDay } from "@/lib/pet-expression-day";

test("계정별 발화일을 복원하고 실제 발화 후 같은 날 재입장을 막는다", async () => {
  await AsyncStorage.setItem("laroop:saved-expression:last-spoken:33", "2026-12-10");
  expect(canSpeakPetExpression(33, "2026-12-10")).toBe(false);
  await loadPetExpressionDay(33);
  await loadPetExpressionDay(34);
  expect(canSpeakPetExpression(33, "2026-12-10")).toBe(false);
  expect(canSpeakPetExpression(34, "2026-12-10")).toBe(true);
  rememberPetExpressionDay(34, "2026-12-10");
  await loadPetExpressionDay(34);
  expect(canSpeakPetExpression(34, "2026-12-10")).toBe(false);
  expect(await AsyncStorage.getItem("laroop:saved-expression:last-spoken:34")).toBe("2026-12-10");
  expect(canSpeakPetExpression(34, "2026-12-11")).toBe(true);
});
