// 개발용 시각 조절 계산. 시각(0~24시, 15분 단위)을 분 단위로 더하고 빼며, 자정을 넘으면 0~24시 안으로 돌려 놓는다
// (23:45 + 15분 = 00:00, 00:00 - 15분 = 23:45). 화면 없이 계산만 한다.

const DAY_MINUTES = 24 * 60;
const QUARTER_HOUR = 15;

/** 시각(시 단위 소수)을 0~24시 안으로 돌려 놓고 15분 단위로 맞춘다. 24시는 0시와 같다. */
export function wrapClockHours(hours: number): number {
  const minutes = Math.round((hours * 60) / QUARTER_HOUR) * QUARTER_HOUR;
  return (((minutes % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES) / 60;
}

/** 시각에 분을 더한다(음수는 뺀다). 자정을 넘으면 반대쪽으로 돌아온다. */
export function stepClockHours(hours: number, deltaMinutes: number): number {
  return wrapClockHours(hours + deltaMinutes / 60);
}

/** 시각을 "13:05"처럼 두 자리 시·분으로 쓴다(24시는 "00:00"). */
export function formatClockHM(hours: number): string {
  const total = Math.round(wrapClockHours(hours) * 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
