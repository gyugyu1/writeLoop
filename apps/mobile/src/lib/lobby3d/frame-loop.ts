const IDLE_DELAY_MS = 750;
const IDLE_INTERVAL_MS = 1000 / 30;

/** 활성 프레임은 R3F 안에서 바로 다음 프레임을 예약한다. 휴면 중에는 입력과 30Hz 기한만 확인한다. */
export function startLobbyFrameLoop(invalidate: () => void, active: () => boolean) {
  let fullUntil = 0;
  let nextIdle = 0;
  let probe: number | null = null;
  let stopped = false;

  function poll() {
    probe = null;
    if (stopped) return;
    const now = performance.now();
    if (active()) fullUntil = now + IDLE_DELAY_MS;
    if (now < fullUntil) invalidate();
    else if (now >= nextIdle) {
      // 다음 주사로 밀린 시간을 누적하지 않고, 배경 복귀 때 밀린 프레임은 버린다.
      nextIdle += (1 + Math.floor((now - nextIdle) / IDLE_INTERVAL_MS)) * IDLE_INTERVAL_MS;
      invalidate();
    }
    probe = requestAnimationFrame(poll);
  }

  function cancelProbe() {
    if (probe !== null) cancelAnimationFrame(probe);
    probe = null;
  }

  function wake() {
    if (stopped) return;
    fullUntil = performance.now() + IDLE_DELAY_MS;
    invalidate();
    // 새 GL 루트가 아직 활성화되기 전이면 첫 invalidate가 무시될 수 있다.
    if (probe === null) probe = requestAnimationFrame(poll);
  }

  wake();
  return {
    wake,
    rendered() {
      if (stopped) return;
      const now = performance.now();
      if (active()) fullUntil = now + IDLE_DELAY_MS;
      if (now < fullUntil) {
        cancelProbe();
        nextIdle = now + IDLE_INTERVAL_MS;
        invalidate();
      } else if (probe === null) probe = requestAnimationFrame(poll);
    },
    stop() {
      stopped = true;
      cancelProbe();
    }
  };
}
