import { _roots, createRoot, type RootState } from "@react-three/fiber";
import { startLobbyFrameLoop } from "@/lib/lobby3d/frame-loop";

jest.mock("three", () => {
  const modules = process.getBuiltinModule("module") as typeof import("module");
  const file = require.resolve("three");
  return modules.createRequire(file)(file);
});

it("120Hz demand 루트의 실제 render 호출을 정지 중 30회로 줄이고, 입력·복귀 직후 매 주사마다 그린다", () => {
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
      now = (++tick * 1000) / 120;
      for (const [key, cb] of [...callbacks]) {
        if (callbacks.delete(key)) cb(now);
      }
    }
  };
  let active = false;
  let loop = startLobbyFrameLoop(state.invalidate, () => active);
  const unsubscribe = state.internal.subscribe({ current: () => loop.rendered() }, 0, store);
  const staleTick = [...callbacks.values()].at(-1)!;
  try {
    refresh(120);
    render.mockClear();
    refresh(240);
    expect(render.mock.calls.length).toBeGreaterThanOrEqual(59);
    expect(render.mock.calls.length).toBeLessThanOrEqual(61);

    loop.wake();
    render.mockClear();
    refresh(30);
    expect(render).toHaveBeenCalledTimes(30);
    active = true;
    refresh(180);
    expect(render).toHaveBeenCalledTimes(210);

    loop.stop();
    state.setFrameloop("never");
    refresh(2);
    render.mockClear();
    refresh(120);
    expect(render).toHaveBeenCalledTimes(0);

    state.setFrameloop("demand");
    active = false;
    const staleWake = loop.wake;
    loop = startLobbyFrameLoop(state.invalidate, () => active);
    staleWake();
    staleTick(now);
    refresh(30);
    expect(render).toHaveBeenCalledTimes(30);
  } finally {
    loop.stop();
    unsubscribe();
    _roots.delete(canvas);
    refresh(2);
    jest.restoreAllMocks();
  }
});
