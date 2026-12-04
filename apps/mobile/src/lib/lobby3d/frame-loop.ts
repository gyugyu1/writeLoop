const IDLE_DELAY_MS = 750;
const IDLE_INTERVAL_MS = 1000 / 30;
/**
 * 활성 렌더 간격 하한(실제 마지막 렌더 시각과 비교). 60FPS(16.67ms)보다 약간 작게 잡아, 60Hz 기기에서
 * vsync가 15.8~16.6ms로 흔들려도 프레임이 건너뛰어 30FPS로 떨어지지 않게 한다. 120Hz 기기에서는 8.33ms 주사 중
 * 두 번째(16.67ms)만 통과해 60FPS가 되고, 렌더 작업이 14.xms 걸려 주사가 그 사이에 오더라도 하한(15ms)이 막는다.
 */
const ACTIVE_MIN_INTERVAL_MS = 15;
/** 어떤 1초 구간에도 이 수를 넘겨 그리지 않는다. 간격 하한이 놓치는 어긋남을 막는 안전망(60FPS + 여유 1). */
const WINDOW_MS = 1000;
const WINDOW_MAX_FRAMES = 61;

export type LobbyFrameMode = "normal" | "idle" | "paused";

/** R3F `state.internal`에서 이 루프가 쓰는 부분 */
export interface FrameCounterHost {
  frames: number;
}

/**
 * R3F는 속성 변경·저장소 변경·텍스처 로드 같은 곳에서 직접 invalidate를 불러 `internal.frames`를 올리고,
 * 그러면 R3F 자체 루프가 스케줄러와 별개로 한 프레임을 더 그린다. 그 값이 올라가지 않게 막아
 * 모든 렌더가 이 루프를 거치게 한다. 막힌 요청은 버려도 된다. 활성 중에는 60FPS로, 정지 중에는 30FPS로
 * 이 루프가 어차피 다시 그린다.
 */
function lockFrames(host: FrameCounterHost) {
  let value = host.frames;
  Object.defineProperty(host, "frames", {
    configurable: true,
    enumerable: true,
    get: () => value,
    set: (next: number) => {
      if (next <= value) value = next;
    }
  });
  return () => {
    Object.defineProperty(host, "frames", { configurable: true, enumerable: true, writable: true, value });
  };
}

/**
 * 활성 중에는 vsync에서 최대 60FPS로 직접 그리고, 휴면 중에는 30FPS 기한까지 타이머로 쉰다.
 * 입력(`wake`)은 대기 중인 타이머를 취소하고 다음 vsync를 예약한다. 두 경로 모두 같은 렌더 상한을 지킨다.
 *
 * @param render 한 프레임을 지금 그린다. GL 루트 비활성 등으로 그릴 수 없으면 false를 돌려준다.
 * @param frameCounter 주면 R3F 내부 invalidate가 따로 프레임을 만들지 못하게 막는다.
 */
export function startLobbyFrameLoop(render: () => boolean | void, active: () => boolean, frameCounter?: FrameCounterHost) {
  let fullUntil = 0;
  let nextIdle = 0;
  let probe: number | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;
  let mode: LobbyFrameMode = "normal";
  let lastRender = Number.NEGATIVE_INFINITY;
  /** 최근 렌더 시각(오래된 것부터). 1초 구간 상한 확인에 쓴다. */
  const renderTimes: number[] = [];
  const unlock = frameCounter ? lockFrames(frameCounter) : null;

  function cancelTimer() {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  }

  function cancelPending() {
    cancelTimer();
    if (probe !== null) cancelAnimationFrame(probe);
    probe = null;
  }

  function requestFrame() {
    if (probe !== null) return;
    probe = requestAnimationFrame(() => {
      probe = null;
      poll();
    });
  }

  function draw(now: number) {
    if (render() === false) return;
    lastRender = now;
    renderTimes.push(now);
    if (renderTimes.length > WINDOW_MAX_FRAMES) renderTimes.shift();
  }

  function poll() {
    if (stopped) return;
    const now = performance.now();
    const windowLimit = renderTimes.length === WINDOW_MAX_FRAMES ? renderTimes[0] + WINDOW_MS : Number.NEGATIVE_INFINITY;
    const earliest = Math.max(lastRender + ACTIVE_MIN_INTERVAL_MS, windowLimit);
    const allowed = now >= earliest;
    if (mode === "normal" && now < fullUntil) {
      if (allowed) draw(now);
      nextIdle = now + IDLE_INTERVAL_MS;
    } else if (now >= nextIdle && allowed) {
      // 다음 주사로 밀린 시간을 누적하지 않고, 배경 복귀 때 밀린 프레임은 버린다.
      nextIdle += (1 + Math.floor((now - nextIdle) / IDLE_INTERVAL_MS)) * IDLE_INTERVAL_MS;
      draw(now);
    }
    // render 중에도 입력·화면 전환·해제가 일어날 수 있다.
    if (stopped || mode === "paused" || probe !== null) return;
    // 이번 프레임의 시뮬레이션에서 막 시작한 이동·동작도 다음 주사부터 이어 간다.
    if (mode === "normal" && active()) fullUntil = now + IDLE_DELAY_MS;
    if (mode === "normal" && now < fullUntil) {
      requestFrame();
    } else {
      const delay = Math.ceil(Math.max(nextIdle, earliest) - performance.now());
      timer = setTimeout(() => {
        timer = null;
        poll();
      }, Math.max(0, delay));
    }
  }

  function wake() {
    if (stopped || mode === "paused" || (mode === "idle" && timer !== null)) return;
    if (mode === "normal") fullUntil = performance.now() + IDLE_DELAY_MS;
    cancelTimer();
    requestFrame();
  }

  wake();
  return {
    wake,
    setMode(next: LobbyFrameMode) {
      if (stopped || mode === next) return;
      mode = next;
      if (next === "paused") {
        cancelPending();
      } else {
        cancelTimer();
        nextIdle = performance.now();
        wake();
      }
    },
    stop() {
      if (stopped) return;
      stopped = true;
      cancelPending();
      unlock?.();
    }
  };
}
