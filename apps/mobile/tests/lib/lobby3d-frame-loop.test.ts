import { _roots, advance, createRoot, type RootState } from "@react-three/fiber";
import { startLobbyFrameLoop } from "@/lib/lobby3d/frame-loop";

jest.mock("three", () => {
  const modules = process.getBuiltinModule("module") as typeof import("module");
  const file = require.resolve("three");
  return modules.createRequire(file)(file);
});

/** 주사 간격 배열(ms)을 돌아가며 vsync를 흉내 내는 R3F demand 루트 */
function setupRoot(intervals: number[], workMs = 0) {
  let now = 0;
  let busyUntil = 0;
  let id = 0;
  const callbacks = new Map<number, FrameRequestCallback>();
  const timers = new Map<number, { due: number; run: () => void }>();
  jest.spyOn(global, "setTimeout").mockImplementation(((run: () => void, delay = 0) => {
    timers.set(++id, { due: now + Math.trunc(delay), run });
    return id;
  }) as typeof setTimeout);
  jest.spyOn(global, "clearTimeout").mockImplementation((key) => { timers.delete(Number(key)); });
  jest.spyOn(performance, "now").mockImplementation(() => now);
  jest.spyOn(global, "requestAnimationFrame").mockImplementation((cb) => {
    callbacks.set(++id, cb);
    return id;
  });
  jest.spyOn(global, "cancelAnimationFrame").mockImplementation((key) => { callbacks.delete(key); });
  const canvas = {} as HTMLCanvasElement;
  createRoot(canvas);
  const store = _roots.get(canvas)!.store;
  const renderTimes: number[] = [];
  /** 한 프레임 작업이 workMs 걸리면 그동안 JS 스레드가 막혀 다음 주사 콜백이 밀린다. */
  const render = jest.fn(() => {
    renderTimes.push(now);
    busyUntil = now + workMs;
  });
  const state = store.getState();
  store.setState({ gl: { render } as unknown as RootState["gl"] });
  state.setFrameloop("demand");
  state.internal.active = true;
  let tick = 0;
  /** subSteps > 1이면 주사 사이에 perStep을 여러 번 불러 vsync와 무관한 때의 입력을 흉내 낸다. */
  const refresh = (count: number, perStep?: () => void, subSteps = 1) => {
    for (let i = 0; i < count; i++) {
      const interval = intervals[tick++ % intervals.length];
      for (let k = 1; k < subSteps; k++) {
        now += interval / subSteps;
        perStep?.();
      }
      now += interval / subSteps;
      if (now >= busyUntil) {
        const frame = [...callbacks];
        for (const [key, timer] of [...timers]) {
          if (timer.due <= now && timers.delete(key)) timer.run();
        }
        for (const [key, cb] of frame) {
          if (callbacks.delete(key)) cb(now);
        }
      }
      perStep?.();
    }
  };
  const cleanup = (unsubscribe: () => void) => {
    unsubscribe();
    _roots.delete(canvas);
    refresh(2);
    jest.restoreAllMocks();
  };
  return { state, store, render, renderTimes, refresh, cleanup, timers, callbacks };
}

/** canvas와 같은 방식: 루프가 vsync마다 R3F `advance`로 직접 그리고 internal.frames를 맡는다 */
function startLoop(root: ReturnType<typeof setupRoot>, isActive: () => boolean) {
  const holder = { loop: startLobbyFrameLoop(() => advance(0, true, root.store.getState()), isActive, root.state.internal) };
  return { holder, unsubscribe: () => undefined };
}

it("120Hz 정지 구간에는 30Hz만 깨고, 연속 입력은 대기 타이머를 다음 주사 하나로 교체한다", () => {
  const root = setupRoot([1000 / 120]);
  const active = jest.fn(() => false);
  const { holder: { loop }, unsubscribe } = startLoop(root, active);
  try {
    root.refresh(240);
    active.mockClear();
    root.refresh(240);
    expect(active.mock.calls.length).toBeGreaterThanOrEqual(59);
    expect(active.mock.calls.length).toBeLessThanOrEqual(61);
    expect(root.callbacks.size).toBe(0);
    expect(root.timers.size).toBe(1);
    loop.wake();
    loop.wake();
    expect(root.timers.size).toBe(0);
    expect(root.callbacks.size).toBe(1);
    active.mockClear();
    root.refresh(1);
    expect(active).toHaveBeenCalledTimes(1);

    loop.setMode("idle");
    root.refresh(8, loop.wake);
    expect(root.callbacks.size).toBe(0);
    expect(root.timers.size).toBe(1);
    loop.setMode("paused");
    expect(root.timers.size).toBe(0);
    root.refresh(120);
    loop.setMode("idle");
    root.render.mockClear();
    root.refresh(1);
    expect(root.render).toHaveBeenCalledTimes(1);
    loop.stop();
    loop.wake();
    expect(root.callbacks.size + root.timers.size).toBe(0);
  } finally {
    loop.stop();
    root.cleanup(unsubscribe);
  }
});

it("정지 프레임에서 시뮬레이션이 이동을 시작하면 타이머 대기 없이 rAF를 예약한다", () => {
  const root = setupRoot([1000 / 120]);
  let moving = false;
  const { holder: { loop }, unsubscribe } = startLoop(root, () => moving);
  try {
    root.refresh(240);
    root.render.mockImplementationOnce(() => { moving = true; });
    for (let i = 0; i < 6 && !moving; i++) root.refresh(1);
    expect(moving).toBe(true);
    expect(root.timers.size).toBe(0);
    expect(root.callbacks.size).toBe(1);
  } finally {
    loop.stop();
    root.cleanup(unsubscribe);
  }
});

it("120Hz demand 루트의 실제 render 호출을 정지 중 30회, 활성 중 60회로 줄이고 입력 직후에는 60FPS로 돌아온다", () => {
  const root = setupRoot([1000 / 120]);
  const { render, refresh, state } = root;
  let active = false;
  const { holder, unsubscribe } = startLoop(root, () => active);
  try {
    refresh(120);
    render.mockClear();
    refresh(240); // 2초 정지
    expect(render.mock.calls.length).toBeGreaterThanOrEqual(59);
    expect(render.mock.calls.length).toBeLessThanOrEqual(61);

    holder.loop.wake();
    render.mockClear();
    refresh(60); // 0.5초: 입력 직후 감속 전
    expect(render.mock.calls.length).toBeGreaterThanOrEqual(29);
    expect(render.mock.calls.length).toBeLessThanOrEqual(31);

    active = true;
    refresh(60); // 활성 상태로 넘어가는 구간을 흘려보낸다
    render.mockClear();
    refresh(240); // 2초 활성
    expect(render.mock.calls.length).toBeGreaterThanOrEqual(118);
    expect(render.mock.calls.length).toBeLessThanOrEqual(122);

    active = false;
    refresh(120); // 750ms 감속 구간을 흘려보낸다
    render.mockClear();
    refresh(240);
    expect(render.mock.calls.length).toBeGreaterThanOrEqual(59);
    expect(render.mock.calls.length).toBeLessThanOrEqual(61);

    // 포인터 이벤트가 매 주사마다 와도 60FPS를 넘기지 않는다.
    render.mockClear();
    for (let i = 0; i < 240; i++) {
      holder.loop.wake();
      refresh(1);
    }
    expect(render.mock.calls.length).toBeLessThanOrEqual(122);
    expect(render.mock.calls.length).toBeGreaterThanOrEqual(118);

    holder.loop.stop();
    state.setFrameloop("never");
    refresh(2);
    render.mockClear();
    refresh(120);
    expect(render).toHaveBeenCalledTimes(0);
  } finally {
    holder.loop.stop();
    root.cleanup(unsubscribe);
  }
});

it("대화·피팅 중에는 입력과 캐릭터 동작에도 감속하고 전체 화면에서 멈췄다가 첫 주사에 복귀한다", () => {
  const root = setupRoot([1000 / 120]);
  const { holder, unsubscribe } = startLoop(root, () => true);
  const { loop } = holder;
  try {
    root.refresh(120);
    loop.setMode("idle");
    root.render.mockClear();
    root.refresh(120, loop.wake);
    expect(root.render.mock.calls.length).toBeGreaterThanOrEqual(29);
    expect(root.render.mock.calls.length).toBeLessThanOrEqual(31);
    loop.setMode("paused");
    root.render.mockClear();
    root.refresh(120, () => { root.state.invalidate(); loop.wake(); });
    expect(root.render).not.toHaveBeenCalled();
    loop.setMode("normal");
    root.refresh(1);
    expect(root.render).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 120; i++) {
      loop.setMode("idle");
      loop.setMode("normal");
      root.refresh(1);
    }
    expect(root.render.mock.calls.length).toBeLessThanOrEqual(61);
    expect(root.render.mock.calls.length).toBeGreaterThanOrEqual(59);
  } finally {
    loop.stop();
    root.cleanup(unsubscribe);
  }
});

it("정지한 루프를 다시 켜도 옛 wake와 옛 프레임 예약이 새 루프를 어지럽히지 않는다", () => {
  const root = setupRoot([1000 / 120]);
  const { render, refresh, state } = root;
  const active = false;
  const { holder, unsubscribe } = startLoop(root, () => active);
  const staleTick = () => undefined;
  try {
    refresh(240);
    const staleWake = holder.loop.wake;
    holder.loop.stop();
    state.setFrameloop("never");
    refresh(2);
    render.mockClear();
    refresh(120);
    expect(render).toHaveBeenCalledTimes(0);

    state.setFrameloop("demand");
    holder.loop = startLobbyFrameLoop(() => advance(0, true, root.store.getState()), () => active, state.internal);
    staleWake();
    staleTick();
    render.mockClear();
    refresh(240); // 입력 감속 구간 45회 + 정지 30FPS 구간
    expect(render.mock.calls.length).toBeGreaterThanOrEqual(45 + 30 * 1.25);
    expect(render.mock.calls.length).toBeLessThanOrEqual(45 + 30 * 1.25 + 4);
  } finally {
    holder.loop.stop();
    root.cleanup(unsubscribe);
  }
});

/** 어떤 1초 구간에 든 렌더 수의 최댓값 */
function maxRendersPerSecond(times: number[]) {
  let max = 0;
  for (let i = 0, j = 0; i < times.length; i++) {
    while (times[i] - times[j] >= 1000) j++;
    max = Math.max(max, i - j + 1);
  }
  return max;
}

describe("120Hz에서 60FPS 상한", () => {
  /** 입력·invalidate·R3F 저장소 변경을 주사 사이사이(1/4 간격)에 연타한다 */
  function spam(root: ReturnType<typeof setupRoot>, loop: ReturnType<typeof startLobbyFrameLoop>) {
    let n = 0;
    return () => {
      loop.wake();
      root.state.invalidate();
      root.store.setState({ frameloop: "demand", internal: root.state.internal, ...(n++ % 2 ? {} : { performance: { ...root.state.performance } }) });
    };
  }

  it.each([8, 14.5, 16, 20])("프레임당 %sms 작업 + 입력·invalidate·상태 변경 연타에도 초당 렌더가 61을 넘지 않는다", (workMs) => {
    const root = setupRoot([1000 / 120], workMs);
    const { refresh, renderTimes } = root;
    const { holder, unsubscribe } = startLoop(root, () => true);
    try {
      refresh(240);
      renderTimes.length = 0;
      refresh(1200, spam(root, holder.loop), 4); // 10초
      expect(maxRendersPerSecond(renderTimes)).toBeLessThanOrEqual(61);
      expect(renderTimes.length).toBeGreaterThanOrEqual(10 * (workMs <= 8 ? 55 : 30));
    } finally {
      holder.loop.stop();
      root.cleanup(unsubscribe);
    }
  });

  it("14.5ms 작업이어도 R3F 내부 invalidate와 상태 변경만으로는 프레임이 늘지 않는다", () => {
    const root = setupRoot([1000 / 120], 14.5);
    const { refresh, renderTimes, state, store } = root;
    let active = false;
    const { holder, unsubscribe } = startLoop(root, () => active);
    try {
      refresh(240);
      renderTimes.length = 0;
      refresh(480, () => {
        state.invalidate();
        store.setState({ performance: { ...state.performance } });
      }, 4); // 정지 상태 4초: 30FPS 안에서만 그린다
      expect(renderTimes.length).toBeLessThanOrEqual(4 * 31);
      expect(renderTimes.length).toBeGreaterThanOrEqual(4 * 28);
      active = true;
    } finally {
      holder.loop.stop();
      root.cleanup(unsubscribe);
    }
  });
});

describe("60Hz 기기", () => {
  const rates: Array<[string, number[]]> = [
    ["정확히 16.67ms", [1000 / 60]],
    ["15.8~16.6ms로 흔들리는 간격", [15.8, 16.6, 16.0, 16.6, 15.9, 16.4]],
    ["16.0ms 고정", [16.0]]
  ];
  it.each(rates)("활성 상태에서 %s 주사여도 30FPS로 반토막 나지 않고 60FPS 근처를 유지한다", (_name, intervals) => {
    const root = setupRoot(intervals);
    const { render, refresh } = root;
    let active = true;
    const { holder, unsubscribe } = startLoop(root, () => active);
    try {
      refresh(120);
      render.mockClear();
      refresh(300);
      // 평균 16.0~16.2ms 주사(61.7~62.5Hz)는 1초 61프레임 안전망이 가끔 한 주사를 거른다. 30FPS(150)와는 거리가 멀다.
      expect(render.mock.calls.length).toBeGreaterThanOrEqual(285);
      expect(render.mock.calls.length).toBeLessThanOrEqual(300);
      expect(maxRendersPerSecond(root.renderTimes.slice(-300))).toBeLessThanOrEqual(61);

      active = false;
      refresh(120); // 감속 구간
      render.mockClear();
      refresh(300); // 약 4.8~5초 정지: 30FPS
      expect(render.mock.calls.length).toBeGreaterThanOrEqual(142);
      expect(render.mock.calls.length).toBeLessThanOrEqual(152);
    } finally {
      holder.loop.stop();
      root.cleanup(unsubscribe);
    }
  });
});
