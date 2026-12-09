import { getVillageNotebook } from "./api";
import { currentHomeReadOwner } from "./api/home-read-cache";

/** 상점 응대에 쓰는 기존 수첩 조회. 조회가 늦거나 실패해도 응대는 계속한다. */
export async function refreshNpcRelationships(userId: number | null): Promise<void> {
  if (userId === null || currentHomeReadOwner()?.userId !== userId) return;
  try {
    await getVillageNotebook(1);
  } catch {
    // 다음 수첩 또는 세션 응답에서 다시 갱신한다.
  }
}
