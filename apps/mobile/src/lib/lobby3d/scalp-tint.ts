import * as THREE from "three";

// 모자를 쓴 플레이어의 뒤통수 틈 메우기(head_skin 재질 셰이더 고치기).
// 모자용 헤어(-under-hat.glb)는 모자 아래로 띠만 남겨 윗선이 Y≈0.82에서 끝나고, 모자 아래 끝은 뒤쪽에서 Y≈0.83~0.88이라
// 그 사이로 피부색 두피가 보인다(뒤에서 보면 대머리 틈). 모자용 헤어가 붙어 있는 동안만 head_skin의 그 자리(뒤통수·옆머리 위)를
// 고른 머리색으로 칠한다. 앞쪽 이마·얼굴과 귀는 칠하지 않는다.
// - 판정은 쉬는 자세(바인드 포즈)의 꼭짓점 자리(position, 뼈대로 휘기 전)를 varying으로 넘겨 조각마다 한다. 고개를 돌리거나 걸어도
//   칠한 자리가 머리를 따라 움직인다. 귀는 귀 뼈(ear_l·ear_r) 무게로도 한 번 더 뺀다.
// - 켜고 끄기와 머리색은 유니폼이라 셰이더를 다시 만들지 않는다. 꺼져 있으면(scalpTint 0) 조각 셰이더가 색을 건드리지 않는다.
// - 수치는 실제 모델(player-human.glb head_skin, 모자용 헤어 14종, 모자 7모양)에서 잰 것이다. tests/lib/lobby3d-scalp-tint.test.ts가 GLB로 확인한다.

/** 칠하는 자리(머리 키 1, 발바닥 원점, 앞 +Z 모델 좌표). */
export const SCALP_TINT = {
  /** 머리 가운데 축의 Z(앞뒤 가운데. head_skin Z -0.254~0.171). 방위는 이 축(X 0)에서 잰다. */
  centerZ: -0.04,
  /**
   * 이 높이부터 칠하기 시작한다(귀 윗끝 0.796 바로 위). 모자용 헤어 띠는 귀 둘레(옆 65~115도)에서 끊기므로,
   * 거기서는 귀 바로 위에서 머리색이 시작돼 귀 위 머리선처럼 보인다.
   */
  lineStart: 0.797,
  /** 이 높이부터 머리색만 보인다(옆·뒤 띠 윗선 0.806~0.820보다 아래라 띠와 칠한 자리 사이 틈이 없다). */
  lineFull: 0.805,
  /** 앞에서 잰 방위의 cos이 이 값 이상이면(50도 안쪽: 이마·얼굴) 칠하지 않는다. */
  frontCos: 0.643,
  /** 앞에서 잰 방위의 cos이 이 값 이하면(70도 바깥: 관자놀이 뒤·옆머리·뒤통수) 다 칠한다. 사이는 부드럽게 잇는다. */
  sideCos: 0.342,
  /** 이 높이부터는 앞쪽도 칠한다(모든 모자 속. 모자 앞 아래 끝은 0.862 이하). 정수리에서 방위가 흔들리지 않게 한다. */
  crownStart: 0.9,
  crownFull: 0.94,
  /** 귀 뼈 무게가 이 사이를 넘으면 칠하지 않는다. */
  earStart: 0.35,
  earFull: 0.65,
  /** 모자용 헤어 띠의 평균 명암(회색조 텍스처 × 정점 색, 선형. 뒤쪽 윗선 근처 0.81~0.87). 머리색에 곱해 띠와 같은 밝기로 잇는다. */
  shade: 0.84,
  /** 챙 아래로 올라갈수록 조금 어둡게(모자 그늘). 띠 윗선부터 모자 아래 끝까지 이만큼 줄인다. */
  brimShadow: 0.15,
  brimStart: 0.82,
  brimFull: 0.88
} as const;

const glslFloat = (v: number) => (Number.isInteger(v) ? `${v}.0` : `${v}`);
const S = SCALP_TINT;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** 바인드 포즈 자리(x, y, z)와 귀 뼈 무게에서 머리색으로 칠할 몫(0~1). 셰이더의 scalpTintMask와 같은 식이다. */
export function scalpTintMask(x: number, y: number, z: number, ear = 0): number {
  const dz = z - S.centerZ;
  const len = Math.hypot(x, dz);
  const front = len > 1e-4 ? dz / len : 0;
  const side = 1 - smoothstep(S.sideCos, S.frontCos, front);
  const crown = smoothstep(S.crownStart, S.crownFull, y);
  const height = smoothstep(S.lineStart, S.lineFull, y);
  return height * Math.max(side, crown) * (1 - smoothstep(S.earStart, S.earFull, ear));
}

/** 칠한 자리의 명암 배율(머리색에 곱한다). 셰이더의 scalpTintShade와 같은 식이다. */
export function scalpTintShade(y: number): number {
  return S.shade * (1 - S.brimShadow * smoothstep(S.brimStart, S.brimFull, y));
}

/** 꼭짓점 셰이더 머리에 더하는 선언. */
export const SCALP_VERTEX_HEAD_GLSL = `
uniform vec2 scalpEarBones;
varying vec3 vScalpPosition;
varying float vScalpEar;
`;

/** begin_vertex 뒤에 넣는다: 휘기 전 자리와 귀 뼈 무게를 넘긴다. */
export const SCALP_VERTEX_GLSL = `
vScalpPosition = position;
#ifdef USE_SKINNING
	vec4 scalpEarHit = vec4( 1.0 ) - step( vec4( 0.5 ), abs( skinIndex - vec4( scalpEarBones.x ) ) );
	scalpEarHit += vec4( 1.0 ) - step( vec4( 0.5 ), abs( skinIndex - vec4( scalpEarBones.y ) ) );
	vScalpEar = dot( skinWeight, scalpEarHit );
#else
	vScalpEar = 0.0;
#endif
`;

/** 조각 셰이더 머리에 더하는 선언과 판정 함수(주석은 ASCII만). */
export const SCALP_FRAGMENT_HEAD_GLSL = `
uniform float scalpTint;
uniform vec3 scalpHairColor;
varying vec3 vScalpPosition;
varying float vScalpEar;
float scalpTintMask( vec3 p, float ear ) {
	vec2 d = vec2( p.x, p.z - ${glslFloat(S.centerZ)} );
	float len = length( d );
	float front = len > 0.0001 ? d.y / len : 0.0;
	float side = 1.0 - smoothstep( ${glslFloat(S.sideCos)}, ${glslFloat(S.frontCos)}, front );
	float crown = smoothstep( ${glslFloat(S.crownStart)}, ${glslFloat(S.crownFull)}, p.y );
	float height = smoothstep( ${glslFloat(S.lineStart)}, ${glslFloat(S.lineFull)}, p.y );
	return height * max( side, crown ) * ( 1.0 - smoothstep( ${glslFloat(S.earStart)}, ${glslFloat(S.earFull)}, ear ) );
}
float scalpTintShade( float y ) {
	return ${glslFloat(S.shade)} * ( 1.0 - ${glslFloat(S.brimShadow)} * smoothstep( ${glslFloat(S.brimStart)}, ${glslFloat(S.brimFull)}, y ) );
}
`;

/** color_fragment 뒤에 넣는다(재질 색 x 텍스처까지 정한 diffuseColor를 바꾼다. 조명·명암 단계는 그대로 탄다). */
export const SCALP_FRAGMENT_GLSL = `
if ( scalpTint > 0.0 ) {
	float scalpAmount = scalpTint * scalpTintMask( vScalpPosition, vScalpEar );
	diffuseColor.rgb = mix( diffuseColor.rgb, scalpHairColor * scalpTintShade( vScalpPosition.y ), scalpAmount );
}
`;

const VERTEX_ANCHOR = "#include <begin_vertex>";
const FRAGMENT_ANCHOR = "#include <color_fragment>";
const CACHE_KEY = "writeloop-scalp-tint-v1";

export interface ScalpTintUniforms {
  scalpTint: { value: number };
  scalpHairColor: { value: THREE.Color };
  scalpEarBones: { value: THREE.Vector2 };
}

/** 한 플레이어(Character 하나)의 두피 칠하기. 그 플레이어의 head_skin 재질만 바꾼다. */
export interface ScalpTint {
  readonly uniforms: ScalpTintUniforms;
  /** 모자용 헤어가 붙어 있는 동안 켠다. 돌려준 함수로 끈다(두 번 불러도 한 번만 끈다). */
  show(): () => void;
  /** 머리색(sRGB 글)을 바꾼다. 켜져 있으면 바로 보인다. */
  setHairColor(color: string): void;
}

export function createScalpTint(): ScalpTint {
  const uniforms: ScalpTintUniforms = {
    scalpTint: { value: 0 },
    scalpHairColor: { value: new THREE.Color(1, 1, 1) },
    scalpEarBones: { value: new THREE.Vector2(-10, -10) }
  };
  let shown = 0;
  return {
    uniforms,
    show() {
      shown += 1;
      uniforms.scalpTint.value = 1;
      let done = false;
      return () => {
        if (done) return;
        done = true;
        shown -= 1;
        if (shown <= 0) {
          shown = 0;
          uniforms.scalpTint.value = 0;
        }
      };
    },
    setHairColor(color) {
      uniforms.scalpHairColor.value.set(color);
    }
  };
}

/**
 * 재질(플레이어 복제본마다 따로 만든 head_skin Toon 재질)에 두피 칠하기를 넣는다. 처음 그리기 전에 부른다.
 * 기존 onBeforeCompile은 그대로 먼저 부르고, 셰이더 캐시 키에 원래 키를 남겨 몸·코처럼 같은 설정의 다른 재질과 프로그램을 나눈다.
 * earBones는 그 메시 뼈대에서 ear_l·ear_r의 번호다(없으면 -1).
 */
export function installScalpTint(material: THREE.Material, scalp: ScalpTint, earBones: readonly [number, number]): void {
  const before = material.onBeforeCompile;
  const baseKey = material.customProgramCacheKey();
  scalp.uniforms.scalpEarBones.value.set(earBones[0] < 0 ? -10 : earBones[0], earBones[1] < 0 ? -10 : earBones[1]);
  material.onBeforeCompile = function scalpTintCompile(shader, renderer) {
    before.call(this, shader, renderer);
    if (!shader.vertexShader.includes(VERTEX_ANCHOR) || !shader.fragmentShader.includes(FRAGMENT_ANCHOR)) {
      throw new Error("[lobby3d] 두피 칠하기: three 셰이더 조각(begin_vertex·color_fragment)을 찾지 못했습니다");
    }
    shader.uniforms.scalpTint = scalp.uniforms.scalpTint;
    shader.uniforms.scalpHairColor = scalp.uniforms.scalpHairColor;
    shader.uniforms.scalpEarBones = scalp.uniforms.scalpEarBones;
    shader.vertexShader = SCALP_VERTEX_HEAD_GLSL + shader.vertexShader.replace(VERTEX_ANCHOR, `${VERTEX_ANCHOR}\n${SCALP_VERTEX_GLSL}`);
    shader.fragmentShader = SCALP_FRAGMENT_HEAD_GLSL + shader.fragmentShader.replace(FRAGMENT_ANCHOR, `${FRAGMENT_ANCHOR}\n${SCALP_FRAGMENT_GLSL}`);
  };
  material.customProgramCacheKey = () => `${baseKey}|${CACHE_KEY}`;
  material.needsUpdate = true;
}
