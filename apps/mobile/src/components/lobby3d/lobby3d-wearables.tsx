import { Component, Suspense, useEffect, useMemo, useState, type ReactNode } from "react";
import { useLoader } from "@react-three/fiber/native";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { useItemCatalog } from "@/lib/item-catalog-store";
import { cachedItemFile, fetchItemFile, itemFileFailed, useItemFiles } from "@/lib/item-files";
import { BODY_WEARABLES, shownLook, wearDraw, type WearDraw, type WearLook, type WearState } from "@/lib/lobby3d/wear";
import type { WardrobeSlot } from "@/lib/types";
import { hideObjects } from "./base-mesh-visibility";
import { characterOutlineMaterial, type CharacterOutlineUniforms, type ToonKit } from "./lobby3d-character";

// 라룹이 착용 아이템(캐릭터 꾸미기 ①·⑤, 아이템 목록 ③).
// 입은 옷마다 받은 아이템 목록의 그리기 정보(wearDraw)와 모델 파일을 쓴다. 모델 파일은 처음 입을 때 서버에서 받아 기기에 두고(item-files),
// 받는 동안이나 받지 못했으면 그 옷은 그리지 않는다(받으면 바로 입힌다). 그릴 줄 모르는 옷(그리기 정보가 없거나 몸 판이 다름)도 그리지 않는다.
// - bone: 모델(라룹이 쉬는 자세 좌표)을 그 뼈에 단단히 붙인다(자리는 쉬는 자세 기준). mirror가 있으면 좌우로 뒤집어 그 뼈에도 붙인다(신발 오른짝).
// - skin: 모델의 뼈대로 휘는 껍질을 라룹이 뼈대에 뼈 이름으로 다시 묶는다.
// 아이템에 색이 있으면 모델을 그 색으로 칠한다(같은 모양의 다른 색 아이템). 라룹이와 같은 카툰 명암과 갈색 외곽선으로 그린다.
// 라룹이 고글은 모두 처음부터 가진 얼굴장식이라 앱에 든 사람형 모델(wear-goggles-human.glb)로 머리 뼈에 붙인다.
// 라룹이 펫은 라룹이 몸에 맞춘 고글(wear-goggles.glb)을 늘 쓴다(PetGoggles).
// 옷 모델 파일은 scripts/lobby3d/build-wearables.py, 고글은 build-goggles.py가 만든다. 이 모듈은 그릴 것(고글 포함)이 있을 때 처음 불러온다.

/**
 * 플레이어 쪽에서 넘겨 주는 것: 모델 뿌리(착용 모델을 같은 좌표로 둔다), 몸 메시(뼈대·묶음 행렬), 외곽선 설정, 카툰 명암,
 * 기본 착장 메시(이름 → 그 메시와 외곽선 껍질. 옷의 hide가 이 이름으로 숨긴다).
 */
export interface WearHost {
  model: THREE.Object3D;
  body: THREE.SkinnedMesh;
  uniforms: CharacterOutlineUniforms;
  kit: ToonKit;
  baseMeshes?: ReadonlyMap<string, readonly THREE.Object3D[]>;
  onHatMounted?: (hat: string | null) => void;
}

const LOOK_SLOTS: readonly WardrobeSlot[] = ["hat", "top", "bottom", "shoes", "face", "back", "accessory"];

/**
 * 라룹이 고글: 모두 처음부터 가진 얼굴장식이라 앱에 든 사람형 모델로 머리 뼈에 붙인다(내려받지 않는다). 모델은 플레이어 쉬는 자세 좌표다.
 * 파일은 고글을 그릴 때 처음 찾는다(번들에는 늘 들어 있다).
 */
function gogglesAsset(): string {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("../../../assets/models/wear-goggles-human.glb") as string;
}
const GOGGLES_DRAW: WearDraw = {
  type: "goggles",
  slot: "face",
  attach: "bone",
  bone: "head",
  mirror: null,
  color: null,
  hide: [],
  model: { url: "", sha256: "bundled:wear-goggles-human", bytes: 0 }
};

/** 기기에 받은 모델 파일을 읽은 것(파일 해시 → 읽기). 읽지 못하면 지워 다음에 다시 읽는다. */
const MODELS = new Map<string, Promise<GLTF | null>>();

function loadWearModel(sha256: string, uri: string): Promise<GLTF | null> {
  let job = MODELS.get(sha256);
  if (!job) {
    job = new GLTFLoader().loadAsync(uri).catch((error: unknown) => {
      console.warn("[lobby3d] 착용 모델을 읽지 못했습니다", error);
      MODELS.delete(sha256);
      return null;
    });
    MODELS.set(sha256, job);
  }
  return job;
}

/** 노드 아래의 메시들(여러 재질이면 glTF 불러오기가 묶음 아래 메시 여럿으로 만든다). */
function meshesOf(node: THREE.Object3D): THREE.Mesh[] {
  if ((node as THREE.Mesh).isMesh) return [node as THREE.Mesh];
  const list: THREE.Mesh[] = [];
  node.traverse((o) => {
    if (o !== node && (o as THREE.Mesh).isMesh) list.push(o as THREE.Mesh);
  });
  return list;
}

export function Wearables({ host, wear, look }: { host: WearHost; wear: WearState; look?: WearLook | null }) {
  // 받은 목록·받은 파일이 바뀌면 다시 고른다
  const catalog = useItemCatalog();
  const filesTick = useItemFiles();
  const shown = shownLook(wear, look);
  const key = LOOK_SLOTS.map((slot) => shown[slot] ?? "").join("|");
  const draws = useMemo(() => {
    const list: WearDraw[] = [];
    for (const slot of LOOK_SLOTS) {
      const draw = wearDraw(shown[slot]);
      if (draw && draw.slot === slot) list.push(draw);
    }
    return list;
  }, [key, catalog]); // eslint-disable-line react-hooks/exhaustive-deps

  // 입은 옷의 모델: 기기에 있으면 읽고, 없으면 받기 시작한다(받으면 filesTick이 바뀌어 다시 온다)
  const [models, setModels] = useState<ReadonlyMap<string, GLTF>>(() => new Map());
  useEffect(() => {
    let alive = true;
    for (const { model } of draws) {
      if (models.has(model.sha256)) continue;
      const uri = cachedItemFile(model);
      if (!uri) {
        if (!itemFileFailed(model)) void fetchItemFile(model);
        continue;
      }
      void loadWearModel(model.sha256, uri).then((gltf) => {
        if (!alive || !gltf) return;
        setModels((current) => (current.has(model.sha256) ? current : new Map(current).set(model.sha256, gltf)));
      });
    }
    return () => {
      alive = false;
    };
  }, [draws, filesTick, models]);

  return (
    <>
      {shown.face === "goggles" && BODY_WEARABLES.has("goggles") ? (
        // 고글은 따로 기다리고 따로 실패한다(읽는 동안이나 읽지 못해도 다른 옷은 그대로 붙는다)
        <WearablesErrorBoundary>
          <Suspense fallback={null}>
            <Goggles host={host} />
          </Suspense>
        </WearablesErrorBoundary>
      ) : null}
      {draws.map((draw) => {
        const gltf = models.get(draw.model.sha256);
        return gltf ? <WearPiece key={`${draw.slot}:${draw.type}:${draw.model.sha256}`} host={host} draw={draw} gltf={gltf} /> : null;
      })}
    </>
  );
}

/** 앱에 든 라룹이 고글(읽는 동안은 바깥 Suspense가 기다린다). */
function Goggles({ host }: { host: WearHost }) {
  const gltf = useLoader(GLTFLoader, gogglesAsset()) as GLTF;
  return <WearPiece host={host} draw={GOGGLES_DRAW} gltf={gltf} />;
}

/** 라룹이 펫이 늘 쓰는 고글: 라룹이 몸(writeloop.glb) 쉬는 자세 좌표로 만든 모델을 머리 뼈에 붙인다. 벗길 수 없다(입은 것과 관계없다). */
const PET_GOGGLES_DRAW: WearDraw = { ...GOGGLES_DRAW, model: { url: "", sha256: "bundled:wear-goggles", bytes: 0 } };

export function PetGoggles({ host, onVisualReady }: { host: WearHost; onVisualReady?: (root: THREE.Object3D) => void }) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const gltf = useLoader(GLTFLoader, require("../../../assets/models/wear-goggles.glb") as string) as GLTF;
  // WearPiece가 머리 뼈에 붙인 뒤 새 재질과 그림을 준비한다.
  useEffect(() => {
    onVisualReady?.(host.model);
  }, [host, gltf, onVisualReady]);
  return <WearPiece host={host} draw={PET_GOGGLES_DRAW} gltf={gltf} />;
}

/**
 * 옷 하나를 라룹이에 붙인다(사라지면 떼고 버린다).
 * 메시는 그리기 중(useMemo)에 만들기만 하고, 라룹이에 붙이고 떼는 일은 화면에 들어간 뒤(useEffect)에만 한다.
 * React가 그리기를 버리고 다시 하면(동시 그리기·Suspense 등) 그리기 중에 붙인 메시는 떼어지지 않고 남기 때문이다.
 */
function WearPiece({ host, draw, gltf }: { host: WearHost; draw: WearDraw; gltf: GLTF }) {
  const built = useMemo(() => {
    /** 붙일 곳과 붙일 것(useEffect가 붙이고 뗀다). */
    const objects: { parent: THREE.Object3D; object: THREE.Object3D }[] = [];
    const materials: THREE.MeshToonMaterial[] = [];
    const disposables: (THREE.Material | THREE.BufferGeometry)[] = [];
    const skeleton = host.body.skeleton;
    const boneIndex = new Map(skeleton.bones.map((bone, i) => [bone.name, i]));
    const toon = (source: THREE.Material) => {
      const s = source as THREE.MeshStandardMaterial;
      if (s.map) s.map.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.MeshToonMaterial({ map: s.map ?? null, color: s.map ? 0xffffff : s.color.clone(), gradientMap: host.kit.gradient });
      if (draw.color) m.color.set(draw.color);
      materials.push(m);
      disposables.push(m);
      return m;
    };
    const outline = () => {
      const m = characterOutlineMaterial(host.uniforms);
      disposables.push(m);
      return m;
    };
    gltf.scene.updateWorldMatrix(true, true);

    if (draw.attach === "bone") {
      // 모델 파일의 맨 위 노드들(뼈대가 아닌 것)을 붙인다
      const sources = gltf.scene.children.filter((node) => !(node as THREE.Bone).isBone && meshesOf(node).some((m) => !(m as THREE.SkinnedMesh).isSkinnedMesh));
      const attach = (boneName: string, mirror: boolean) => {
        const index = boneIndex.get(boneName);
        const bone = index === undefined ? undefined : skeleton.bones[index];
        if (!bone || index === undefined) return;
        // 쉬는 자세의 그 뼈에 대한 자리: (뼈의 묶음 역행렬) × (몸의 묶음 행렬) × (모델 좌표의 자리)
        const toBone = new THREE.Matrix4().multiplyMatrices(skeleton.boneInverses[index], host.body.bindMatrix);
        // 모델 좌표에서 x를 뒤집는다(자리째 반대쪽으로 간다). 음수 배율로 그리면 three가 앞뒷면을 알아서 바꿔 그린다
        if (mirror) toBone.multiply(new THREE.Matrix4().makeScale(-1, 1, 1));
        const group = new THREE.Group();
        for (const node of sources) {
          for (const source of meshesOf(node)) {
            const local = toBone.clone().multiply(source.matrixWorld);
            const part = new THREE.Group();
            local.decompose(part.position, part.quaternion, part.scale);
            const geometry = source.geometry.clone();
            if (!geometry.attributes.normal) geometry.computeVertexNormals();
            disposables.push(geometry);
            const mesh = new THREE.Mesh(geometry, toon(source.material as THREE.Material));
            const shell = new THREE.Mesh(geometry, outline());
            for (const m of [mesh, shell]) {
              m.raycast = () => {};
              m.frustumCulled = false;
            }
            part.add(mesh, shell);
            group.add(part);
          }
        }
        if (group.children.length) objects.push({ parent: bone, object: group });
      };
      if (draw.bone) attach(draw.bone, false);
      if (draw.mirror) attach(draw.mirror, true);
    } else {
      const sources: THREE.SkinnedMesh[] = [];
      gltf.scene.traverse((o) => {
        if ((o as THREE.SkinnedMesh).isSkinnedMesh) sources.push(o as THREE.SkinnedMesh);
      });
      for (const source of sources) {
        const from = source.skeleton;
        if (!from) continue;
        // 모델의 뼈 번호를 라룹이 뼈대의 번호로 바꾼다(이름이 같다)
        const geometry = source.geometry.clone();
        disposables.push(geometry);
        const skinIndex = geometry.attributes.skinIndex as THREE.BufferAttribute | undefined;
        if (!skinIndex) continue;
        const remap = from.bones.map((bone) => boneIndex.get(bone.name) ?? 0);
        for (let i = 0; i < skinIndex.count; i += 1) {
          for (let k = 0; k < 4; k += 1) skinIndex.setComponent(i, k, remap[skinIndex.getComponent(i, k)] ?? 0);
        }
        skinIndex.needsUpdate = true;
        if (!geometry.attributes.normal) geometry.computeVertexNormals();
        const mesh = new THREE.SkinnedMesh(geometry, toon(source.material as THREE.Material));
        const shell = new THREE.SkinnedMesh(geometry, outline());
        const parent = host.body.parent;
        for (const m of [mesh, shell]) {
          m.bind(skeleton, host.body.bindMatrix);
          m.raycast = () => {};
          m.frustumCulled = false;
          if (parent) objects.push({ parent, object: m });
        }
      }
    }
    return { objects, materials, disposables };
  }, [host, draw, gltf]);

  // 플레이어에 붙이고, 카툰 명암 단계를 바꾸면 플레이어와 함께 바뀌게 명암 목록에 넣는다. 그리는 동안 이 옷의 hide 기본 메시를 숨긴다. 사라지면 떼고 버린다
  useEffect(() => {
    for (const { parent, object } of built.objects) parent.add(object);
    host.kit.toonMaterials.push(...built.materials);
    const hidden = hideBaseMeshes(host, built.objects.length ? draw.hide : []);
    const hatOnHead = draw.slot === "hat" && built.objects.some(({ parent }) => parent.name === "head");
    if (hatOnHead) host.onHatMounted?.(draw.type);
    return () => {
      hidden();
      for (const m of built.materials) {
        const i = host.kit.toonMaterials.indexOf(m);
        if (i >= 0) host.kit.toonMaterials.splice(i, 1);
      }
      for (const { object } of built.objects) object.removeFromParent();
      if (hatOnHead) host.onHatMounted?.(null);
      built.disposables.forEach((d) => d.dispose());
    };
  }, [built, host, draw]);

  return null;
}

/** 옷의 hide 이름에 맞는 기본 착장 메시(본 메시·외곽선 껍질)를 숨기고, 되돌리는 함수를 돌려준다(외모 부품이 숨긴 것과 함께 센다). */
function hideBaseMeshes(host: WearHost, names: readonly string[]): () => void {
  const objects: THREE.Object3D[] = [];
  for (const name of names) for (const object of host.baseMeshes?.get(name) ?? []) objects.push(object);
  return hideObjects(objects);
}

/** 착용 모델을 그리다 오류가 나면 라룹이는 그대로 둔다(옷이 붙지 않는다). */
export class WearablesErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.warn("[lobby3d] 착용 모델을 불러오지 못했습니다", error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
