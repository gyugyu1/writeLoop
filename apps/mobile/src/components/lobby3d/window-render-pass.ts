import * as THREE from "three";

/** 창 안쪽 재질과 같은 수명. 타깃의 GPU 자원은 실제로 그리는 렌더러와 컨텍스트가 소유한다. */
export class WindowRenderPass {
  private renderer?: THREE.WebGLRenderer;
  private context?: WebGLRenderingContext;
  private target?: THREE.WebGLRenderTarget;
  private retryAfter = 0;

  constructor(private readonly material: THREE.MeshBasicMaterial) {}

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
        draw();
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
