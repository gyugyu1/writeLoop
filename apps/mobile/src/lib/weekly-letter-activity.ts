// 서버에 반영된 작문은 로비로 돌아오기 전에도 다음 월요일 알림에 반영한다.
const listeners = new Set<() => void>();
export function onWeeklyWritingChanged(refresh: () => void) {
  listeners.add(refresh);
  return () => { listeners.delete(refresh); };
}

export function weeklyWritingChanged() {
  for (const refresh of listeners) refresh();
}
