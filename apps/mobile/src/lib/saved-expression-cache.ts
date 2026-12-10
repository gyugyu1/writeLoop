import { currentHomeReadOwner, publishHomeBalance } from "./api/home-read-cache";
import type { SavedExpression, SavedExpressionPractice, ExpressionPracticeSource } from "./types";

type Owner = ReturnType<typeof currentHomeReadOwner>;
const empty: readonly SavedExpression[] = [];
const snapshots = new WeakMap<NonNullable<Owner>, readonly SavedExpression[]>();
const revisions = new WeakMap<NonNullable<Owner>, number>();
const listeners = new Set<() => void>();

export function expressionRevision(owner: Owner) {
  return owner ? revisions.get(owner) ?? 0 : 0;
}

export function subscribeExpressions(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function cachedExpressions(owner: Owner) {
  return owner && owner === currentHomeReadOwner() ? snapshots.get(owner) ?? empty : empty;
}

export function replaceExpressions(owner: Owner, rows: readonly SavedExpression[], mutation = true) {
  if (!owner || owner !== currentHomeReadOwner()) return;
  if (mutation) revisions.set(owner, expressionRevision(owner) + 1);
  snapshots.set(owner, rows);
  for (const listener of listeners) listener();
}

export function rememberPractice(owner: Owner, practice: SavedExpressionPractice | undefined, source: ExpressionPracticeSource) {
  if (!practice || !owner || owner !== currentHomeReadOwner()) return;
  const matched = new Set(practice.expressions.map(item => item.id));
  const at = new Date().toISOString();
  replaceExpressions(owner, cachedExpressions(owner).map(item => matched.has(item.id)
    ? { ...item, ...(item.review && { review: { ...item.review, practiceRank: null, petCandidate: false } }),
        practiceCount: (item.practiceCount ?? 0) + 1, lastPracticedAt: at, lastPracticedSourceType: source }
    : item));
  if (practice.reward) publishHomeBalance(owner, practice.reward.balance);
}
