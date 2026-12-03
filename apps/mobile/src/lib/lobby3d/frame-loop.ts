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
 * 활성 프레임은 최대 60FPS로, 휴면 중에는 30FPS로 직접 그린다. 매 vsync(requestAnimationFrame)에 확인해
 * 마지막 렌더에서 하한이 지났을 때만 `render`를 부른다. 요청한 프레임이 언제 그려질지 예측하지 않고 그 자리에서
 * 그리므로, 주사율·콜백 순서·렌더 작업 시간과 무관하게 간격을 지킨다.
 * 입력(`wake`)은 그리지 않고 활성 기한만 늘린다. 다음 vsync에 이어받는다.
 *
 * @param render 한 프레임을 지금 그린다. 그릴 수 없으면(GL 루트 비활성 등) false를 돌려주면 다음 vsync에 다시 시도한다.
 * @param frameCounter 주면 R3F 내부 invalidate가 따로 프레임을 만들지 못하게 막는다.
 */
export function startLobbyFrameLoop(render: () => boolean | void, active: () => boolean, frameCounter?: FrameCounterHost) {
  let fullUntil = 0;
  let nextIdle = 0;
  let probe: number | null = null;
  let stopped = false;
  let mode: LobbyFrameMode = "normal";
  let lastRender = Number.NEGATIVE_INFINITY;
  /** 최근 렌더 시각(오래된 것부터). 1초 구간 상한 확인에 쓴다. */
  const renderTimes: number[] = [];
  const unlock = frameCounter ? lockFrames(frameCounter) : null;

  function windowOk(now: number) {
    return renderTimes.length < WINDOW_MAX_FRAMES || now - renderTimes[renderTimes.length - WINDOW_MAX_FRAMES] >= WINDOW_MS;
  }

  function draw(now: number) {
    if (render() === false) return;
    lastRender = now;
    renderTimes.push(now);
    if (renderTimes.length > WINDOW_MAX_FRAMES) renderTimes.shift();
  }

  function poll() {
    probe = null;
    if (stopped) return;
    const now = performance.now();
    if (mode === "normal" && active()) fullUntil = now + IDLE_DELAY_MS;
    const allowed = now - lastRender >= ACTIVE_MIN_INTERVAL_MS && windowOk(now);
    if (mode === "normal" && now < fullUntil) {
      if (allowed) draw(now);
      nextIdle = now + IDLE_INTERVAL_MS;
    } else if (now >= nextIdle && allowed) {
      // 다음 주사로 밀린 시간을 누적하지 않고, 배경 복귀 때 밀린 프레임은 버린다.
      nextIdle += (1 + Math.floor((now - nextIdle) / IDLE_INTERVAL_MS)) * IDLE_INTERVAL_MS;
      draw(now);
    }
    if (!stopped && mode !== "paused" && probe === null) probe = requestAnimationFrame(poll);
  }

  function wake() {
    if (stopped || mode === "paused") return;
    if (mode === "normal") fullUntil = performance.now() + IDLE_DELAY_MS;
    if (probe === null) probe = requestAnimationFrame(poll);
  }

  wake();
  return {
    wake,
    setMode(next: LobbyFrameMode) {
      if (stopped || mode === next) return;
      mode = next;
      if (next === "paused") {
        if (probe !== null) cancelAnimationFrame(probe);
        probe = null;
      } else {
        nextIdle = performance.now();
        wake();
      }
    },
    stop() {
      stopped = true;
      if (probe !== null) cancelAnimationFrame(probe);
      probe = null;
      unlock?.();
    }
  };
}
