// 2026-12-04 경량화 GLB 12종 반영(perf: 마을·실내·점원 3D 모델 12종 경량화). 마을 모델(lobby-village.glb)의 일부 메시가 줄었다.
// 기준 커밋(옛 모델)과 메시를 견주는 테스트(098 K5, 099 K7, 101 K9, 106 K5, 107 K4, 114 K4, 115 K3, 120 F2·F3)는 기준 쪽 값 가운데
// 경량화로 바뀐 메시만 이 표의 새 값(경량화 GLB 실측)으로 바꾸고, 나머지 묶음은 그대로 기준 커밋과 견준다. 점 자리·삼각형 수·sha256은 단언을 약화하지 않고 정확히 고정한다.
// 묶음 이름·배치·위치·재질·유리 단언은 이 표로 바꾸지 않는다.

/** 옛 메시 설명("삼각형/점 수/점 자리 sha256") → 경량화 뒤 설명. 건물(집·가구점·옷집), 소품의 벤치 둘, 나무 잎(마을 나무 틀)만 바뀌었다. */
export const LOWPOLY_12_MESH: Record<string, string> = {
  "7242/3474/80367ab9e385aab463f01a9c46a2652781809ee3f382aba94d31445ffd52e6e8": "4580/2146/3ee2fa531bc1c12068348b001a6a718a4c5948deb15a5281fdb273e1ec9f865f",
  "10000/4756/bd051191f60542e0360240b3c9b88d4ed57748bf11f48c95656c2cb34d870a8a": "9634/4574/ec57262869510272759aa69a0a067a8471b07b721146a382bed7bd80b6324ad3",
  "10852/5518/198b725d6dc1895f2e77fe60aa79c8264e3a11e5e4c698de5b6bcc01bf8cf60f": "10728/5456/ed606227df0663a3ba416dd11b6b2f4e0d18081d94d468c169a718cc5eef3086",
  "4220/2226/23ad8f1074ca77c71d2c1595144ec96fee97cb1d1f0a6c003a56603912e30434": "2180/1210/3145cddb7477b81e1aa832004f528dbee630d7118f0bc768d462c7fc638f02ee",
  "144/89/e0d4c814ff94e67c105542e866429a8770e62ba7f2a03ce5b25732b8ff42a019": "86/60/02e0827a244ef53337bfcc690871437d0fc4ee8915f50acb25fb3506b04f0370",
  "144/89/9775f4ec2d94a149a8e860bc5cf36686353b9f63a17d49dda33ba491b6820545": "86/60/f47d8a5a86708277997458daf92fe2f57064cb914b4d29aac94fc56f561f3323",
  "150/93/09641f1984af8f7442fbfecb04d397279cdc56fc4965368ef3aa6cb26c53f409": "90/63/3260e7b90cbd4d56e2bbfd7c8f51dcef34800b1c7716d6e6b60bda40988f79df",
  "76/40/2da60d3e54298784253bf6a2e7c4d7a81c464d03ed5d2204ed4ce9a3eb30bf0a": "68/36/4cfeaa4b9aab1aeeb17e948e5aa141bf43bd49703abbbc8809080ff5339d4dce",
  "150/93/ca377241f70a0406a8b2f425006d9b09bf2f2aede487eadac401d902c79f0e66": "90/63/c9e49107275c619dd29a7cfec42c3e489849fc3e4e203a57469a4ce26007e49d"
};

/** describeGroups 모양({ 묶음 > 메시: 설명[] })의 기준 쪽 값에 경량화 표를 적용한다. */
export function lowpolyBase12(meshes: Record<string, string[]>): Record<string, string[]> {
  return Object.fromEntries(Object.entries(meshes).map(([key, descs]) => [key, descs.map((d) => LOWPOLY_12_MESH[d] ?? d).sort()]));
}

/** 099 K7처럼 { triangles, points, pointsSha256 } 모양의 기준 쪽 값에 경량화 표를 적용한다(프리미티브가 하나인 메시만 바뀐다). */
export function lowpolyBaseObjects12<T extends { triangles: number[]; points: number; pointsSha256: string }>(meshes: Record<string, T>): Record<string, T> {
  return Object.fromEntries(
    Object.entries(meshes).map(([key, v]) => {
      if (v.triangles.length !== 1) return [key, v];
      const next = LOWPOLY_12_MESH[`${v.triangles[0]}/${v.points}/${v.pointsSha256}`];
      if (!next) return [key, v];
      const [triangles, points, pointsSha256] = next.split("/");
      return [key, { ...v, triangles: [Number(triangles)], points: Number(points), pointsSha256 }];
    })
  );
}

/** 소품 묶음(props)의 삼각형이 경량화로 줄어든 수: 벤치 둘(4220 → 2180). 소품 묶음의 삼각형 수를 기준 커밋과 견주는 테스트(118 F2, 120 F3)에서 뺀다. */
export const PROPS_TRIANGLES_REDUCED_12 = 4220 - 2180;
