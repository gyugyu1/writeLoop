import { _roots, createRoot, type RootState } from "@react-three/fiber";
import { startLobbyFrameLoop } from "@/lib/lobby3d/frame-loop";

jest.mock("three", () => {
  const modules = process.getBuiltinModule("module") as typeof import("module");
  const file = require.resolve("three");
  return modules.createRequire(file)(file);
});

/** 주사 간격 배열(ms)을 돌아가며 vsync를 흉내 내는 R3F demand 루트 */
function setupRoot(intervals: number[]) {
  let now = 0;
  let id = 0;
  const callbacks = new Map<number, FrameRequestCallback>();
  jest.spyOn(performance, "now").mockImplementation(() => now);
  jest.spyOn(global, "requestAnimationFrame").mockImplementation((cb) => {
    callbacks.set(++id, cb);
    return id;
  });
  jest.spyOn(global, "cancelAnimationFrame").mockImplementation((key) => { callbacks.delete(key); });
  const canvas = {} as HTMLCanvasElement;
  createRoot(canvas);
  const store = _roots.get(canvas)!.store;
  const render = jest.fn();
  const state = store.getState();
  store.setState({ gl: { render } as unknown as RootState["gl"] });
  state.setFrameloop("demand");
  state.internal.active = true;
  let tick = 0;
  const refresh = (count: number) => {
    for (let i = 0; i < count; i++) {
      now += intervals[tick++ % intervals.length];
      for (const [key, cb] of [...callbacks]) {
        if (callbacks.delete(key)) cb(now);
      }
    }
  };
  const cleanup = (unsubscribe: () => void) => {
    unsubscribe();
    _roots.delete(canvas);
    refresh(2);
    jest.restoreAllMocks();
  };
  return { state, store, render, refresh, cleanup };
}

function startLoop(root: ReturnType<typeof setupRoot>, isActive: () => boolean) {
  const holder = { loop: startLobbyFrameLoop(root.state.invalidate, isActive) };
  const unsubscribe = root.state.internal.subscribe({ current: () => holder.loop.rendered() }, 0, root.store);
  return { holder, unsubscribe };
}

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
    holder.loop = startLobbyFrameLoop(state.invalidate, () => active);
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

describe("60Hz 기기", () => {
  const rates: Array<[string, number[]]> = [
    ["정확히 16.67ms", [1000 / 60]],
    ["15.8~16.6ms로 흔들리는 간격", [15.8, 16.6, 16.0, 16.6, 15.9, 16.4]],
    ["16.0ms 고정", [16.0]]
  ];
  it.each(rates)("활성 상태에서 %s 주사여도 매 주사마다 그려 30FPS로 반토막 나지 않는다", (_name, intervals) => {
    const root = setupRoot(intervals);
    const { render, refresh } = root;
    let active = true;
    const { holder, unsubscribe } = startLoop(root, () => active);
    try {
      refresh(120);
      render.mockClear();
      refresh(300);
      expect(render.mock.calls.length).toBeGreaterThanOrEqual(298);
      expect(render.mock.calls.length).toBeLessThanOrEqual(300);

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
