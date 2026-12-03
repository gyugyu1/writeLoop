import type * as THREE from "three";

/** SkeletonUtils.clone은 같은 리그도 메시마다 복제한다. 본 인덱스와 역바인드가 같은 복제본끼리만 공유한다. */
export function shareClonedSkeletons(meshes: THREE.SkinnedMesh[]): THREE.Skeleton[] {
  const shared: THREE.Skeleton[] = [];
  const replacements = new Map<THREE.Skeleton, THREE.Skeleton>();
  for (const mesh of meshes) {
    const own = mesh.skeleton;
    let skeleton = replacements.get(own);
    if (!skeleton) {
      skeleton = shared.find((s) =>
        s.bones.length === own.bones.length &&
        s.bones.every((bone, i) => bone === own.bones[i] && s.boneInverses[i].equals(own.boneInverses[i]))
      ) ?? own;
      replacements.set(own, skeleton);
      if (skeleton === own) shared.push(own);
      else own.dispose();
    }
    // bind()로 메시별 bindMatrix / bindMatrixInverse를 다시 계산하지 않는다.
    mesh.skeleton = skeleton;
  }
  return shared;
}

/** 혼합이 끝난 클립은 믹서의 활성 목록에서 빼고, 다시 필요할 때 현재 위상에서 재생한다. */
export function setClipWeight(action: THREE.AnimationAction | undefined, weight: number) {
  if (!action) return;
  if (weight === 0) {
    if (!action.enabled) return;
    action.stop();
    action.enabled = false;
  } else if (!action.isScheduled()) {
    action.enabled = true;
    const clip = action.getClip();
    if (clip.name === "idle" && clip.duration > 0) action.time = action.getMixer().time % clip.duration;
    action.play();
  }
  action.setEffectiveWeight(weight);
}
