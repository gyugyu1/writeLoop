import { AppState } from "react-native";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

export interface AssetLease<T> {
  readonly ready: Promise<T>;
  release(): void;
}

interface Entry<T> {
  ready: Promise<T>;
  value?: T;
  refs: number;
}

/** Map 순서는 마지막 acquire 순서다. 사용 중이거나 아직 로딩 중이면 상한을 일시 초과할 수 있다. */
export class AssetCache<T extends NonNullable<unknown>> {
  private entries = new Map<string, Entry<T>>();
  private background = false;
  private trimScheduled = false;

  constructor(private limit: number, private load: (key: string) => Promise<T>, private dispose: (value: T) => void) {}

  acquire(key: string): AssetLease<T> {
    let entry = this.entries.get(key);
    if (entry) {
      this.entries.delete(key);
    } else {
      const created: Entry<T> = {
        refs: 0,
        ready: Promise.resolve().then(() => this.load(key)).then((value) => {
          created.value = value;
          this.trim();
          return value;
        }, (error: unknown) => {
          this.entries.delete(key);
          throw error;
        })
      };
      entry = created;
    }
    entry.refs++;
    this.entries.set(key, entry);
    if (!this.trimScheduled || this.background) this.trim();
    let released = false;
    return {
      ready: entry.ready,
      release: () => {
        if (released) return;
        released = true;
        entry.refs--;
        if (entry.refs) return;
        if (this.background) {
          this.trim();
        } else if (!this.trimScheduled) {
          // 한 commit 안에서 여러 effect가 놓은 키를 모두 다시 빌릴 때까지 기다린다.
          this.trimScheduled = true;
          queueMicrotask(() => {
            this.trimScheduled = false;
            this.trim();
          });
        }
      }
    };
  }

  setBackground(background: boolean) {
    this.background = background;
    this.trim();
  }

  private trim() {
    const target = this.background ? 0 : this.limit;
    if (this.entries.size <= target) return;
    for (const [key, entry] of this.entries) {
      if (entry.refs || entry.value === undefined) continue;
      this.entries.delete(key);
      this.dispose(entry.value);
      if (this.entries.size <= target) break;
    }
  }
}

/** 직접 읽은 GLTF만 소유한다. 한 파일 안의 장면·메시·재질 슬롯이 공유하는 자원은 한 번만 버린다. */
export function disposeModel(gltf: GLTF) {
  const resources = new Set<{ dispose(): void }>();
  const materials = new Set<THREE.Material>();
  const bitmaps = new Set<ImageBitmap>();
  for (const root of new Set([gltf.scene, ...(gltf.scenes ?? [])])) {
    root.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.geometry) resources.add(mesh.geometry);
      if (mesh.material) {
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material);
      }
      const skinned = object as THREE.SkinnedMesh;
      if (skinned.isSkinnedMesh && skinned.skeleton) resources.add(skinned.skeleton);
      const instanced = object as THREE.InstancedMesh;
      if (instanced.isInstancedMesh) resources.add(instanced);
    });
  }
  for (const material of materials) {
    for (const slot of Object.values(material)) {
      if (!(slot instanceof THREE.Texture)) continue;
      resources.add(slot);
      // 네이티브는 파일 주소를 쓴다. 웹에서 로더가 직접 만든 ImageBitmap의 픽셀은 별도로 닫는다.
      if (!THREE.Cache.enabled && typeof ImageBitmap !== "undefined" && slot.image instanceof ImageBitmap) {
        bitmaps.add(slot.image);
      }
    }
    resources.add(material);
  }
  for (const resource of resources) resource.dispose();
  for (const bitmap of bitmaps) bitmap.close();
}

// 가구점과 방에서 같은 기기 파일을 열면 원본과 참조 수를 공유한다. 번들 useLoader 캐시는 별도 소유다.
export const modelCache = new AssetCache(12, (uri) => new GLTFLoader().loadAsync(uri), disposeModel);
export const nameplateCache = new AssetCache(8, async (uri) => {
  const texture = await new THREE.TextureLoader().loadAsync(uri);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}, (texture) => texture.dispose());

function onAppState(state: string | null) {
  modelCache.setBackground(state === "background");
  nameplateCache.setBackground(state === "background");
}
onAppState(AppState.currentState);
AppState.addEventListener("change", onAppState);
