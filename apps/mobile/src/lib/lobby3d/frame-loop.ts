const IDLE_DELAY_MS = 750;
const IDLE_INTERVAL_MS = 1000 / 30;
/**
 * 활성 렌더 간격 하한. 60FPS(16.67ms)보다 약간 작게 잡아, 60Hz 기기에서 vsync가 15.8~16.6ms로 흔들려도
 * 프레임이 건너뛰어 30FPS로 떨어지지 않게 한다. 120Hz 기기에서는 두 번에 한 번만 그린다.
 */
const ACTIVE_MIN_INTERVAL_MS = 14;
const DEFAULT_VSYNC_MS = 1000 / 60;
/** invalidate 뒤 이 시간이 지나도 그려지지 않으면(GL 루트 비활성 등) 다시 요청한다. */
const PENDING_RETRY_MS = 100;

/**
 * 활성 프레임은 최대 60FPS로 예약하고, 휴면 중에는 입력과 30Hz 기한만 확인한다.
 * invalidate한 프레임은 다음 vsync에 그려지므로, "마지막 렌더 + vsync 한 주기"가 하한 이상일 때 미리 요청한다.
 */
export function startLobbyFrameLoop(invalidate: () => void, active: () => boolean) {
  let fullUntil = 0;
  let nextIdle = 0;
  let probe: number | null = null;
  let stopped = false;
  let lastRender = 0;
  let lastPoll = 0;
  let vsync = DEFAULT_VSYNC_MS;
  let pendingSince: number | null = null;

  function requestFrame(now: number) {
    pendingSince = now;
    invalidate();
  }

  /** 지금 요청하면 그려질 시점(다음 vsync)이 마지막 렌더에서 하한 이상 떨어져 있는가 */
  function activeReady(now: number) {
    return now - lastRender + vsync >= ACTIVE_MIN_INTERVAL_MS;
  }

  function poll() {
    probe = null;
    if (stopped) return;
    const now = performance.now();
    // 연속된 poll 사이 간격으로 화면 주사 주기를 추정한다. 프레임이 밀린 큰 간격은 버린다.
    const delta = now - lastPoll;
    if (lastPoll > 0 && delta > 3 && delta < 25) vsync = vsync * 0.8 + delta * 0.2;
    lastPoll = now;
    if (active()) fullUntil = now + IDLE_DELAY_MS;
    if (now < fullUntil) {
      const waiting = pendingSince !== null && now - pendingSince < PENDING_RETRY_MS;
      if (!waiting && activeReady(now)) requestFrame(now);
    } else if (now >= nextIdle) {
      // 다음 주사로 밀린 시간을 누적하지 않고, 배경 복귀 때 밀린 프레임은 버린다.
      nextIdle += (1 + Math.floor((now - nextIdle) / IDLE_INTERVAL_MS)) * IDLE_INTERVAL_MS;
      invalidate();
    }
    probe = requestAnimationFrame(poll);
  }

  function cancelProbe() {
    if (probe !== null) cancelAnimationFrame(probe);
    probe = null;
    lastPoll = 0;
  }

  function wake() {
    if (stopped) return;
    const now = performance.now();
    fullUntil = now + IDLE_DELAY_MS;
    // 포인터 이벤트가 주사율보다 잦아도 60FPS를 넘기지 않는다. 못 그린 입력은 다음 poll이 이어받는다.
    if (activeReady(now)) requestFrame(now);
    // 새 GL 루트가 아직 활성화되기 전이면 첫 invalidate가 무시될 수 있다.
    if (probe === null) probe = requestAnimationFrame(poll);
  }

  wake();
  return {
    wake,
    rendered() {
      if (stopped) return;
      const now = performance.now();
      lastRender = now;
      pendingSince = null;
      if (active()) fullUntil = now + IDLE_DELAY_MS;
      if (now < fullUntil) {
        nextIdle = now + IDLE_INTERVAL_MS;
        if (activeReady(now)) requestFrame(now);
      }
      if (probe === null) probe = requestAnimationFrame(poll);
    },
    stop() {
      stopped = true;
      cancelProbe();
    }
  };
}
