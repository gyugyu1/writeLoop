import * as THREE from "three";

// 방을 처음 보이기 전, 프레임이 고르게 그려지는지 보는 기준(사용자 결정: 연달아 5프레임이 각각 34ms 안, 늦어도 3초)
export const ROOM_SMOOTH_FRAMES = 5;
export const ROOM_SMOOTH_FRAME_S = 0.034;
export const ROOM_SHOW_LIMIT_S = 3;

export function framesSettled(state: { since: number; smooth: number; frames: number }, delta: number) {
  state.frames++;
  state.since += delta;
  state.smooth = delta <= ROOM_SMOOTH_FRAME_S ? state.smooth + 1 : 0;
  return state.smooth >= ROOM_SMOOTH_FRAMES || (state.frames >= 2 && state.since >= ROOM_SHOW_LIMIT_S);
}
/** 꾸미기 '완료' 뒤 부드럽게 그려지지 않아도 이만큼 지나면 알린다(로딩 표시를 내린다). */
export const ROOM_SETTLE_LIMIT_S = 1.5;

// GPU 자원은 GL 컨텍스트마다 별개다. 방·창밖은 처음 한 번, 마을은 그 방문의 마을 뿌리만 훑는다.
const rendererWarmth = new WeakMap<THREE.WebGLRenderer, {
  materials: WeakSet<THREE.Material>;
  textures: WeakMap<THREE.Texture, number>;
}>();

export function warmUpScenes(gl: THREE.WebGLRenderer, camera: THREE.Camera, roots: (THREE.Object3D | null)[], lighting?: THREE.Scene) {
  let warmth = rendererWarmth.get(gl);
  if (!warmth) {
    warmth = { materials: new WeakSet(), textures: new WeakMap() };
    rendererWarmth.set(gl, warmth);
  }
  const { materials, textures } = warmth;
  for (const root of roots) {
    if (!root) continue;
    const pending = new THREE.Scene();
    const compiling = new Set<THREE.Material>();
    root.traverse((o) => {
      const material = (o as THREE.Mesh).material;
      if (!material) return;
      let needsCompile = false;
      for (const m of Array.isArray(material) ? material : [material]) {
        if (lighting) {
          const gpu = gl.properties?.get?.(m) as { currentProgram?: unknown; __version?: number } | undefined;
          if (gpu) {
            // 일반 렌더·인스턴스 준비가 먼저 끝났을 수도 있고, 나간 사이 재질이 dispose됐을 수도 있다.
            if (gpu.currentProgram && (gpu.__version === undefined || gpu.__version === m.version)) materials.add(m);
            else materials.delete(m);
          }
          if (!materials.has(m)) {
            compiling.add(m);
            needsCompile = true;
          }
        }
        if (typeof gl.initTexture !== "function") continue;
        for (const value of Object.values(m)) {
          if (!(value instanceof THREE.Texture) || value.isRenderTargetTexture) continue;
          const gpu = gl.properties?.get?.(value) as { __version?: number } | undefined;
          if ((gpu ? gpu.__version : textures.get(value)) === value.version) continue;
          gl.initTexture(value);
          textures.set(value, value.version);
        }
      }
      // compile은 읽기만 한다. 실제 메시의 부모와 인스턴스·모프 속성을 보존한다.
      if (needsCompile) pending.children.push(o.children.length ? o.clone(false) : o);
    });
    if (typeof gl.compile !== "function") continue;
    if (!lighting) gl.compile(root, camera);
    else if (pending.children.length) {
      gl.compile(pending, camera, lighting);
      for (const material of compiling) materials.add(material);
    }
  }
}

/**
 * 장면에 붙지 않은 대역(아직 숨은 날씨 셰이더)을 lighting 장면의 빛·안개로 미리 compile한다. 이미 만든 재질은 건너뛴다(warmUpScenes).
 * 대역은 도형·재질만 원본 것을 빌린 물체라 다 쓰면 버린다.
 */
export function warmUpStandIns(gl: THREE.WebGLRenderer, camera: THREE.Camera, standIns: THREE.Object3D[], lighting: THREE.Scene | null) {
  if (!lighting || standIns.length === 0) return;
  const warm = new THREE.Scene();
  for (const standIn of standIns) warm.add(standIn);
  warmUpScenes(gl, camera, [warm], lighting);
}
