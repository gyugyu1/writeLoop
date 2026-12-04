import { useLayoutEffect, useMemo, useState } from "react";
import * as THREE from "three";
import type { Daylight } from "@/lib/lobby3d/daylight";

const WINDOW_MIN_INTERVAL_MS = 50;
const skipPresent = () => {};

// R3F native가 gl.render 끝에서 context.endFrameEXP()를 부른다. 그림판을 그리는 동기 호출 동안만 제출을 막는다.
function drawOffscreen(context: WebGLRenderingContext & { endFrameEXP?: () => void }, draw: () => void) {
  const present = context.endFrameEXP;
  if (typeof present !== "function") return draw();
  context.endFrameEXP = skipPresent;
  try {
    draw();
  } finally {
    context.endFrameEXP = present;
  }
}
// 방의 창 그리기 구독마다 새 기한을 쓴다. 첫 프레임과 새 그림판은 직전 구독의 제한을 상속하지 않는다.
const lobbyWindowVisits = new WeakMap<THREE.WebGLRenderer, object>();

/** 가구·그림판을 재생성하지 않고 창의 프레임 구독만 갱신한다. */
export function useLobbyWindowFrames(gl: THREE.WebGLRenderer, visible: boolean, daylight: Daylight, behindSheet = false) {
  const view = useMemo(() => ({ daylight, behindSheet }), [daylight, behindSheet]);
  const [subscribedView, setSubscribedView] = useState(view);
  // 가구는 active 전환 때 마지막 카메라·창 위치를 잊는다. 레이아웃 효과로 다음 주사 전에 다시 구독한다.
  useLayoutEffect(() => setSubscribedView(view), [view]);
  const active = visible && subscribedView === view;
  useLayoutEffect(() => {
    if (!active || !gl) return;
    const visit = {};
    lobbyWindowVisits.set(gl, visit);
    return () => {
      if (lobbyWindowVisits.get(gl) === visit) lobbyWindowVisits.delete(gl);
    };
  }, [active, gl]);
  return active;
}

/** 창 안쪽 재질과 같은 수명. 타깃의 GPU 자원은 실제로 그리는 렌더러와 컨텍스트가 소유한다. */
export class WindowRenderPass {
  private renderer?: THREE.WebGLRenderer;
  private context?: WebGLRenderingContext;
  private target?: THREE.WebGLRenderTarget;
  private retryAfter = 0;
  private lastVisit?: object;
  private nextDraw = 0;
  private readonly frustum = new THREE.Frustum();
  private readonly clipFromWindow = new THREE.Matrix4();

  constructor(private readonly material: THREE.MeshBasicMaterial) {}

  isVisible(camera: THREE.Camera, plane: THREE.Mesh) {
    for (let object: THREE.Object3D | null = plane; object; object = object.parent) {
      if (!object.visible) {
        this.nextDraw = 0;
        return false;
      }
    }
    camera.updateWorldMatrix(true, false);
    plane.updateWorldMatrix(true, false);
    this.clipFromWindow.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(plane.matrixWorld);
    this.frustum.setFromProjectionMatrix(this.clipFromWindow, camera.coordinateSystem, camera.reversedDepth);
    if (!plane.geometry.boundingBox) plane.geometry.computeBoundingBox();
    const visible = this.frustum.intersectsBox(plane.geometry.boundingBox!);
    if (!visible) this.nextDraw = 0;
    return visible;
  }

  dispose() {
    const target = this.target;
    this.target = undefined;
    if (this.material.map) {
      this.material.map = null;
      this.material.needsUpdate = true;
    }
    try {
      target?.dispose();
    } catch (error) {
      console.warn("[lobby3d] 창밖 그림판 해제 실패", error);
    }
  }

  render(gl: THREE.WebGLRenderer, draw: () => void) {
    const now = Date.now();
    try {
      const context = gl.getContext();
      if (this.renderer !== gl || this.context !== context) {
        this.dispose();
        this.renderer = gl;
        this.context = context;
        this.retryAfter = 0;
      }
      if (now < this.retryAfter) return;
      if (!context || context.isContextLost()) {
        this.dispose();
        return;
      }
      const visit = lobbyWindowVisits.get(gl);
      const frameTime = performance.now();
      if (visit && this.target && this.lastVisit === visit && frameTime < this.nextDraw) return;
      const previous = gl.getRenderTarget();
      const face = gl.getActiveCubeFace();
      const level = gl.getActiveMipmapLevel();
      try {
        const target = this.target ??= new THREE.WebGLRenderTarget(768, 680);
        // 설치된 expo-gl은 폐기된 컨텍스트에서도 isContextLost()가 false이고 createFramebuffer()는 undefined다.
        // Three가 실제로 할당한 단일 2D 프레임버퍼를 검사한다. setRenderTarget은 이 값을 WeakMap 키로 쓴다.
        gl.initRenderTarget(target);
        const { __webglFramebuffer: framebuffer } = gl.properties.get(target) as { __webglFramebuffer?: unknown };
        if (!framebuffer || typeof framebuffer !== "object") {
          this.retryAfter = now + 1000;
          this.dispose();
          return;
        }
        gl.setRenderTarget(target);
        drawOffscreen(context, draw);
        this.lastVisit = visit;
        this.nextDraw = frameTime + WINDOW_MIN_INTERVAL_MS;
        if (this.material.map !== target.texture) {
          this.material.map = target.texture;
          this.material.needsUpdate = true;
        }
      } finally {
        // 초기화도 바인딩을 바꾸며 setRenderTarget은 drawBuffers보다 먼저 현재 타깃을 바꾼다.
        try {
          gl.setRenderTarget(previous, face, level);
        } catch (error) {
          gl.resetState(); // 이전 타깃도 사라졌다면 본 장면은 기본 프레임버퍼에서 그린다
          throw error;
        }
      }
    } catch (error) {
      this.retryAfter = now + 1000;
      this.dispose();
      console.warn("[lobby3d] 창밖 그림판을 잠시 쉽니다", error);
    }
  }
}
