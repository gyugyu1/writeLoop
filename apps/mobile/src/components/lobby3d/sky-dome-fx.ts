import * as THREE from "three";
import {
  SKY_BODY,
  SKY_CLOUD_LAYER,
  SKY_CLOUD_LIGHT,
  SKY_LAYERS,
  STAR_HORIZON_FADE,
  STAR_HORIZON_GAP,
  STAR_TWINKLE,
  skyAnchor,
  skyBodyPlace,
  skyCloudScale,
  skyCloudWindOffset,
  skyDirection,
  skyStars,
  type SkyVec3
} from "@/lib/lobby3d/sky-dome";
import { excludeFromWorldCurve } from "@/lib/lobby3d/world-curve-shader";
import { MeteorShower } from "./weather-fx";

// 마을의 먼 하늘 물체(그리기): 별(점 하나 묶음, 그리기 1번)·하늘 구름(구름층 껍질 한 장, 1번)·해·달(판 하나씩)·별똥별.
// 모두 세계 공간의 하늘 껍질(sky-dome) 위에 있고, 껍질 가운데는 그리기 직전(onBeforeRender, 이번 프레임 카메라)에 층마다 정한 비율만큼만
// 카메라를 따라간다. 그래서 걸으면 하늘이 먼 풍경처럼 천천히 밀리고(시차), 카메라가 돌거나 거리·시야각이 바뀌면 그대로 투영이 바뀐다.
// - 셰이더는 직접 쓴 짧은 것(ShaderMaterial)이라 둥근 지평선 곡률·안개 조각이 들어가지 않는다(먼 하늘은 굽히지 않는다. 표시로 WORLD_CURVE_OFF도 단다).
// - 깊이 검사는 켜고 깊이는 쓰지 않는다: 땅·숲·건물이 더 가까워 지평선 아래와 앞 물체 뒤는 가려진다. 별은 지평선 쪽에서 셰이더가 흐리게 한다.
// - 그리는 순서(renderOrder): 하늘 띠(1000) 뒤에 별 → 별똥별 → 해·달 → 구름. 달이 뒤 별을 가리고, 구름이 해·달·별똥별을 가린다.
// - 그리기 직전에만 행렬을 정하므로 매 프레임 객체를 만들지 않는다(벡터는 만들어 둔 것을 쓴다).

export const SKY_RENDER_ORDER = { stars: 1000.2, meteors: 1000.3, bodies: 1000.4, clouds: 1000.5 } as const;

const STAR_VERTEX = `
attribute vec4 aStar;
attribute vec3 aTint;
uniform float uTime;
uniform float uOpacity;
uniform float uHalfHeight;
uniform float uHorizon;
varying vec3 vTint;
varying float vAlpha;
void main() {
	vec4 mv = modelViewMatrix * vec4( position, 1.0 );
	gl_Position = projectionMatrix * mv;
	float ndcY = gl_Position.y / max( gl_Position.w, 0.0001 );
	float fade = smoothstep( uHorizon + ${STAR_HORIZON_GAP.toFixed(3)}, uHorizon + ${STAR_HORIZON_FADE.toFixed(3)}, ndcY );
	float twinkle = 1.0 - ${STAR_TWINKLE.toFixed(3)} * 0.5 * ( 1.0 + sin( uTime * aStar.z + aStar.w ) ) * ( 1.0 - 0.5 * aStar.y );
	vAlpha = aStar.y * twinkle * fade * uOpacity;
	vTint = aTint;
	gl_PointSize = max( 1.5, aStar.x * projectionMatrix[ 1 ][ 1 ] * uHalfHeight / max( -mv.z, 0.0001 ) );
}
`;

const STAR_FRAGMENT = `
varying vec3 vTint;
varying float vAlpha;
void main() {
	vec2 c = gl_PointCoord * 2.0 - 1.0;
	float r2 = dot( c, c );
	if ( r2 > 1.0 || vAlpha < 0.003 ) discard;
	float core = exp( -r2 * 12.0 );
	float halo = ( 1.0 - r2 ) * ( 1.0 - r2 ) * 0.3;
	gl_FragColor = vec4( vTint, ( core + halo ) * vAlpha );
}
`;

/** 하늘 구름층 껍질: 방향(껍질 가운데에서 꼭짓점)과 화면 세로를 넘긴다(y·w를 따로 넘겨 조각마다 나눈다). */
export const CLOUD_VERTEX = `
varying vec3 vDir;
varying vec2 vClip;
void main() {
	vDir = position;
	gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
	vClip = gl_Position.yw;
}
`;

const glslFloat = (v: number) => (Number.isInteger(v) ? `${v}.0` : `${v}`);
const C = SKY_CLOUD_LAYER;

/**
 * 하늘 구름층(프로시저럴): 시선을 머리 위 구름 평면에 원근 투영하고(지평선 쪽은 멀고 납작하다), 도메인 워핑한 FBM 구름결에
 * 구름 양 문턱(부드러운 가장자리)·흐린 날 연속 구름층·빛 쪽 표본 음영(해 쪽 하이라이트, 아랫면 그늘)·지평선 대기 원근을 입힌다.
 * 식은 lib/lobby3d/sky-dome의 skyCloud* 함수와 같다. GLSL ES 1.0(상수 반복 횟수)만 쓴다.
 */
export const CLOUD_FRAGMENT = `
uniform vec3 uLit;
uniform vec3 uShade;
uniform vec3 uRim;
uniform vec3 uHaze;
uniform float uOpacity;
uniform float uCoverage;
uniform float uScale;
uniform float uHorizon;
uniform float uSunLight;
uniform vec2 uWind;
uniform vec2 uSunDir;
varying vec3 vDir;
varying vec2 vClip;

float cloudHash( vec2 p ) {
	vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
	p3 += dot( p3, p3.yzx + 33.33 );
	return fract( ( p3.x + p3.y ) * p3.z );
}

float cloudNoise( vec2 p ) {
	vec2 i = floor( p );
	vec2 f = fract( p );
	vec2 u = f * f * ( 3.0 - 2.0 * f );
	float a = cloudHash( i );
	float b = cloudHash( i + vec2( 1.0, 0.0 ) );
	float c = cloudHash( i + vec2( 0.0, 1.0 ) );
	float d = cloudHash( i + vec2( 1.0, 1.0 ) );
	return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y );
}

vec2 cloudOctave( vec2 p ) {
	return mat2( 0.8, -0.6, 0.6, 0.8 ) * p * 2.03 + 17.1;
}

float cloudWarp( vec2 p ) {
	float s = 0.5 * cloudNoise( p );
	s += 0.25 * cloudNoise( cloudOctave( p ) );
	return s / 0.75;
}

float cloudLow( vec2 p ) {
	float s = 0.5 * cloudNoise( p );
	p = cloudOctave( p );
	s += 0.25 * cloudNoise( p );
	p = cloudOctave( p );
	s += 0.125 * cloudNoise( p );
	return s;
}

float cloudHigh( vec2 p ) {
	p = cloudOctave( cloudOctave( cloudOctave( p ) ) );
	float s = 0.0625 * cloudNoise( p );
	s += 0.03125 * cloudNoise( cloudOctave( p ) );
	return s;
}

void main() {
	vec3 dir = normalize( vDir );
	float e = degrees( asin( clamp( dir.y, -1.0, 1.0 ) ) );
	float rel = degrees( atan( dir.x, -dir.z ) );
	float edgeFade = ( 1.0 - smoothstep( ${glslFloat(C.azimuthSpan - C.azimuthFade)}, ${glslFloat(C.azimuthSpan)}, abs( rel ) ) ) * ( 1.0 - smoothstep( ${glslFloat(C.elevationMax - C.elevationFade)}, ${glslFloat(C.elevationMax)}, e ) );
	float th = radians( max( e - ( ${glslFloat(C.planeHorizon)} ), ${glslFloat(C.minAngle)} ) );
	vec2 h = dir.xz / max( length( dir.xz ), 0.00001 );
	vec2 p = h * ( ${glslFloat(C.scale)} / tan( th ) ) * uScale + uWind;
	vec2 q = vec2( cloudWarp( p * 0.9 + vec2( 3.1, 1.7 ) ), cloudWarp( p * 0.9 + vec2( 8.3, 2.8 ) ) );
	vec2 w = p + ${glslFloat(C.warp)} * ( q - 0.5 );
	float low = cloudLow( w );
	float n = ( low + cloudHigh( w ) ) / 0.96875;
	low /= 0.875;
	// 빛 쪽(화면 위 = 가까운 쪽, 해 쪽)으로 구름이 짙어지면 아랫면·해 반대편 그늘, 옅어지면 빛을 받는 가장자리
	vec2 toLight = normalize( -h + uSunDir * ( ${glslFloat(SKY_CLOUD_LIGHT.sunWeight)} * uSunLight ) + vec2( 0.0001, 0.0 ) );
	float toward = cloudLow( w + toLight * ${glslFloat(SKY_CLOUD_LIGHT.probe)} ) / 0.875;
	float lightT = clamp( 0.5 + ( low - toward ) * ${glslFloat(SKY_CLOUD_LIGHT.contrast)}, 0.0, 1.0 );
	// 구름 양 문턱(부드러운 가장자리)과 흐린 날 연속 구름층
	float thr = ${glslFloat(C.thresholdClear)} - ${glslFloat(C.thresholdDrop)} * uCoverage;
	float a = smoothstep( thr - ${glslFloat(C.soft)}, thr + ${glslFloat(C.soft)}, n );
	float deck = smoothstep( ${glslFloat(C.deckFrom)}, 1.0, uCoverage );
	float alpha = max( a, deck * ( 0.84 + 0.16 * smoothstep( 0.25, 0.65, n ) ) );
	// 짙은 속과 빛 반대편은 회청 그늘, 흐린 날은 구름결 따라 은은한 명암 굴곡
	float core = smoothstep( thr, thr + 0.3, n );
	float shadeAmt = clamp( core * 0.45 + ( 1.0 - lightT ) * 0.6 * ( 0.45 + 0.55 * uSunLight ), 0.0, 1.0 );
	shadeAmt = mix( shadeAmt, 0.2 + 0.55 * smoothstep( 0.26, 0.8, n ) * ( 0.7 + 0.3 * ( 1.0 - lightT ) ), deck );
	vec3 col = mix( uLit, uShade, shadeAmt );
	// 해를 향한 얇은 가장자리는 은빛 테두리
	col = mix( col, uRim, a * ( 1.0 - core ) * lightT * uSunLight * 0.55 * ( 1.0 - deck ) );
	// 지평선 쪽 대기 원근: 지평선 빛에 녹고(맑을수록) 옅어진다. 지평선 아래는 없다
	float ndcY = vClip.x / max( vClip.y, 0.0001 );
	float above = smoothstep( uHorizon, uHorizon + ${glslFloat(C.hazeFade)}, ndcY );
	col = mix( col, uHaze, 0.75 * ( 1.0 - above ) );
	alpha *= mix( 0.35 + 0.6 * deck, 1.0, above ) * smoothstep( uHorizon - 0.01, uHorizon + 0.05, ndcY );
	alpha *= edgeFade * uOpacity;
	if ( alpha < 0.004 ) discard;
	gl_FragColor = vec4( col, alpha );
}
`;

const BODY_VERTEX = `
uniform float uSize;
varying vec2 vUv;
void main() {
	vec4 mv = modelViewMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
	mv.xy += position.xy * uSize;
	gl_Position = projectionMatrix * mv;
	vUv = position.xy * 2.0;
}
`;

/** 해·달: 판의 1/4이 원반이고 바깥은 후광(달무리)이다. 달은 옅은 바다 무늬를 둔다. */
const BODY_FRAGMENT = `
uniform vec3 uDisc;
uniform vec3 uGlow;
uniform float uOpacity;
uniform float uGlowStrength;
uniform float uMoon;
varying vec2 vUv;
void main() {
	float r = length( vUv );
	float d = 0.25;
	float disc = 1.0 - smoothstep( d - 0.012, d, r );
	float glow = pow( max( 0.0, 1.0 - r ), 2.4 ) * uGlowStrength;
	vec3 col = uDisc;
	if ( uMoon > 0.5 ) {
		vec2 p = vUv / d;
		float m = ( 1.0 - smoothstep( 0.0, 0.36, length( p - vec2( -0.28, 0.2 ) ) ) ) * 0.16;
		m += ( 1.0 - smoothstep( 0.0, 0.28, length( p - vec2( 0.3, -0.12 ) ) ) ) * 0.12;
		m += ( 1.0 - smoothstep( 0.0, 0.2, length( p - vec2( 0.02, -0.46 ) ) ) ) * 0.1;
		col *= 1.0 - m;
	}
	float a = max( disc, glow ) * uOpacity;
	if ( a < 0.003 ) discard;
	gl_FragColor = vec4( mix( uGlow, col, disc ), a );
}
`;

const DEG = Math.PI / 180;
/** 해·달 판 크기(원반 반지름의 4배 = 판 지름의 절반 × 2). */
const BODY_QUAD = 8;

export interface SkyDomeInput {
  /** 지난 시간(초) */
  t: number;
  dt: number;
  /** 화면 세로 지평선 높이(반 = 1) */
  horizon: number;
  /** 별 세기(0~1) */
  stars: number;
  /** 구름: 구름 양(0 맑음 ~ 1 하늘을 덮음), 불투명도, 빛·그늘·테두리 색, 지평선 대기 빛, 햇빛 세기(0~1), 흐름 바람 배율 */
  cloudCoverage: number;
  cloudOpacity: number;
  cloudLit: THREE.Color;
  cloudShade: THREE.Color;
  cloudRim: THREE.Color;
  cloudHaze: THREE.Color;
  cloudSunLight: number;
  wind: number;
  /** 해: 진짜 방위·높이·남중 높이, 세기, 빛깔 */
  sun: { azimuth: number; elevation: number; noonElevation?: number };
  sunStrength: number;
  sunDisc: number;
  sunGlow: number;
  moonStrength: number;
  /** 별똥별을 띄울지(맑거나 구름 조금인 밤) */
  meteors: boolean;
}

/** 오브젝트를 하늘 층에 붙인다: 그리기 직전 카메라를 follow만큼 따라간 껍질 가운데로 옮긴다(아이 행렬도 다시 계산한다). */
function anchorToSky(object: THREE.Object3D, follow: number, apply?: (camera: THREE.Camera, renderer: THREE.WebGLRenderer) => void) {
  object.matrixAutoUpdate = false;
  object.frustumCulled = false;
  object.raycast = () => {};
  const anchor: SkyVec3 = { x: 0, y: 0, z: 0 };
  const camAt = new THREE.Vector3();
  object.onBeforeRender = (renderer, _scene, camera) => {
    camAt.setFromMatrixPosition(camera.matrixWorld);
    skyAnchor(camAt, follow, anchor);
    object.position.set(anchor.x, anchor.y, anchor.z);
    object.updateMatrix();
    object.updateMatrixWorld(true);
    apply?.(camera, renderer);
  };
}

export function createSkyDome() {
  const group = new THREE.Group();
  group.name = "weather-sky-dome";
  group.matrixAutoUpdate = false;
  const drawSize = new THREE.Vector2();

  // 별: 방향 × 반지름 자리(껍질 가운데 기준), 크기(세계 지름 = 각 지름 × 반지름), 밝기, 반짝임
  const seeds = skyStars();
  const positions = new Float32Array(seeds.length * 3);
  const starData = new Float32Array(seeds.length * 4);
  const tints = new Float32Array(seeds.length * 3);
  const dir: SkyVec3 = { x: 0, y: 0, z: 0 };
  const tint = new THREE.Color();
  seeds.forEach((s, i) => {
    skyDirection(s.azimuth, s.elevation, dir);
    positions.set([dir.x * s.radius, dir.y * s.radius, dir.z * s.radius], i * 3);
    starData.set([s.size * DEG * s.radius, s.bright, s.speed, s.phase], i * 4);
    tint.setHex(s.tint);
    tints.set([tint.r, tint.g, tint.b], i * 3);
  });
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  starGeometry.setAttribute("aStar", new THREE.BufferAttribute(starData, 4));
  starGeometry.setAttribute("aTint", new THREE.BufferAttribute(tints, 3));
  const starUniforms = { uTime: { value: 0 }, uOpacity: { value: 0 }, uHalfHeight: { value: 400 }, uHorizon: { value: 0 } };
  const starMaterial = new THREE.ShaderMaterial({
    uniforms: starUniforms,
    vertexShader: STAR_VERTEX,
    fragmentShader: STAR_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  excludeFromWorldCurve(starMaterial);
  const stars = new THREE.Points(starGeometry, starMaterial);
  stars.name = "weather-night-stars";
  stars.renderOrder = SKY_RENDER_ORDER.stars;
  stars.visible = false;
  anchorToSky(stars, SKY_LAYERS.stars.follow, (_camera, renderer) => {
    renderer.getDrawingBufferSize(drawSize);
    starUniforms.uHalfHeight.value = drawSize.y * 0.5;
  });

  // 하늘 구름: 남쪽 하늘을 두른 껍질 한 장(그리기 1번). 구름결·빛·그늘·지평선 대기는 프래그먼트 셰이더가 그린다
  // (판을 겹쳐 쌓지 않으므로 같은 모양 반복·판 겹침이 없다). 껍질은 구름 층 비율만큼 카메라를 따라가 걸으면 시차가 생긴다
  const cloudGeometry = new THREE.SphereGeometry(
    SKY_CLOUD_LAYER.radius,
    32,
    12,
    (-90 - SKY_CLOUD_LAYER.azimuthSpan) * DEG,
    SKY_CLOUD_LAYER.azimuthSpan * 2 * DEG,
    (90 - SKY_CLOUD_LAYER.elevationMax) * DEG,
    (SKY_CLOUD_LAYER.elevationMax - SKY_CLOUD_LAYER.elevationMin) * DEG
  );
  const cloudUniforms = {
    uLit: { value: new THREE.Color(0xffffff) },
    uShade: { value: new THREE.Color(0xb8c6da) },
    uRim: { value: new THREE.Color(0xffffff) },
    uHaze: { value: new THREE.Color(0xd2ecf8) },
    uOpacity: { value: 0 },
    uCoverage: { value: 0 },
    uScale: { value: 1 },
    uHorizon: { value: 0 },
    uSunLight: { value: 0 },
    uWind: { value: new THREE.Vector2() },
    uSunDir: { value: new THREE.Vector2(0, -1) }
  };
  const cloudMaterial = new THREE.ShaderMaterial({
    uniforms: cloudUniforms,
    vertexShader: CLOUD_VERTEX,
    fragmentShader: CLOUD_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  excludeFromWorldCurve(cloudMaterial);
  const clouds = new THREE.Mesh(cloudGeometry, cloudMaterial);
  clouds.name = "weather-sky-clouds";
  clouds.renderOrder = SKY_RENDER_ORDER.clouds;
  clouds.visible = false;
  anchorToSky(clouds, SKY_LAYERS.clouds.follow);

  // 해·달
  const bodyGeometry = new THREE.PlaneGeometry(1, 1);
  const makeBody = (name: string, moon: boolean) => {
    const uniforms = {
      uSize: { value: 1 },
      uDisc: { value: new THREE.Color(moon ? 0xf4f1e2 : 0xfff6dc) },
      uGlow: { value: new THREE.Color(moon ? 0xc8d6f2 : 0xffd88c) },
      uOpacity: { value: 0 },
      uGlowStrength: { value: moon ? 0.38 : 0.6 },
      uMoon: { value: moon ? 1 : 0 }
    };
    const material = excludeFromWorldCurve(new THREE.ShaderMaterial({ uniforms, vertexShader: BODY_VERTEX, fragmentShader: BODY_FRAGMENT, transparent: true, depthWrite: false }));
    const mesh = new THREE.Mesh(bodyGeometry, material);
    mesh.name = name;
    mesh.renderOrder = SKY_RENDER_ORDER.bodies;
    mesh.visible = false;
    const place = { azimuth: 180, elevation: 0 };
    const at: SkyVec3 = { x: 0, y: 0, z: 0 };
    anchorToSky(mesh, SKY_LAYERS.bodies.follow, () => {
      skyDirection(place.azimuth, place.elevation, at);
      const r = SKY_LAYERS.bodies.radius;
      mesh.position.set(mesh.position.x + at.x * r, mesh.position.y + at.y * r, mesh.position.z + at.z * r);
      mesh.updateMatrix();
      mesh.updateMatrixWorld(true);
    });
    return { mesh, material, uniforms, place };
  };
  const sun = makeBody("weather-sun", false);
  const moon = makeBody("weather-moon", true);
  sun.uniforms.uSize.value = SKY_BODY.sunRadius * DEG * SKY_LAYERS.bodies.radius * BODY_QUAD;
  moon.uniforms.uSize.value = SKY_BODY.moonRadius * DEG * SKY_LAYERS.bodies.radius * BODY_QUAD;

  // 별똥별: 남쪽 하늘(껍질 반지름)에 세운 판 위를 비스듬히 가로지른다(좌표는 칸). 판은 하늘 층과 같이 카메라를 조금만 따라간다
  const meteorPlane = new THREE.Group();
  meteorPlane.name = "weather-meteor-sky";
  meteorPlane.matrixAutoUpdate = false;
  const R = SKY_LAYERS.meteors.radius;
  const tanAt = (deg: number) => Math.tan(deg * DEG) * R;
  const meteors = new MeteorShower(2, (random) => {
    const leftward = random() < 0.5;
    return {
      x: (random() * 2 - 1) * tanAt(9),
      y: tanAt(-3.2) + random() * (tanAt(0.6) - tanAt(-3.2)),
      angle: leftward ? Math.PI + 0.28 + random() * 0.32 : -0.28 - random() * 0.32,
      distance: tanAt(5) + random() * tanAt(3),
      length: tanAt(2.4),
      seconds: 0.7 + random() * 0.5
    };
  });
  const meteorAnchor: SkyVec3 = { x: 0, y: 0, z: 0 };
  const camAt = new THREE.Vector3();
  for (const m of meteors.meshes) {
    m.renderOrder = SKY_RENDER_ORDER.meteors;
    excludeFromWorldCurve(m.material as THREE.Material);
    meteorPlane.add(m);
    m.onBeforeRender = (_renderer, _scene, camera) => {
      camAt.setFromMatrixPosition(camera.matrixWorld);
      skyAnchor(camAt, SKY_LAYERS.meteors.follow, meteorAnchor);
      meteorPlane.position.set(meteorAnchor.x, meteorAnchor.y, meteorAnchor.z - R);
      meteorPlane.updateMatrix();
      meteorPlane.matrixWorld.copy(meteorPlane.matrix);
      m.matrixWorld.multiplyMatrices(meteorPlane.matrixWorld, m.matrix);
    };
  }

  group.add(stars, meteorPlane, sun.mesh, moon.mesh, clouds);

  const bodyPlace = { azimuth: 0, elevation: 0 };
  const sunFlat: SkyVec3 = { x: 0, y: 0, z: 0 };

  return {
    group,
    stars,
    clouds,
    sun: sun.mesh,
    moon: moon.mesh,
    meteors,
    /** 하늘 껍질 물체 모두(미리 컴파일·테스트용) */
    objects(): THREE.Object3D[] {
      return [stars, clouds, sun.mesh, moon.mesh, ...meteors.meshes];
    },
    update(input: SkyDomeInput) {
      // 별
      starUniforms.uTime.value = input.t;
      starUniforms.uOpacity.value = input.stars;
      starUniforms.uHorizon.value = input.horizon;
      stars.visible = input.stars > 0.01 && input.horizon + STAR_HORIZON_GAP < 1.05;
      // 구름층: 구름 양·빛깔·지평선 높이·햇빛 방향(평면 좌표의 해 쪽)·바람 흐름
      cloudUniforms.uOpacity.value = input.cloudOpacity;
      cloudUniforms.uCoverage.value = input.cloudCoverage;
      cloudUniforms.uScale.value = skyCloudScale(input.cloudCoverage);
      cloudUniforms.uHorizon.value = input.horizon;
      cloudUniforms.uSunLight.value = input.cloudSunLight;
      cloudUniforms.uLit.value.copy(input.cloudLit);
      cloudUniforms.uShade.value.copy(input.cloudShade);
      cloudUniforms.uRim.value.copy(input.cloudRim);
      cloudUniforms.uHaze.value.copy(input.cloudHaze);
      skyCloudWindOffset(input.t, input.wind, cloudUniforms.uWind.value);
      skyDirection(input.sun.azimuth, 0, sunFlat);
      cloudUniforms.uSunDir.value.set(sunFlat.x, sunFlat.z).normalize();
      clouds.visible = input.cloudOpacity > 0.005 && input.horizon < 0.95;
      // 해: 진짜 자리를 하늘 띠 안으로 옮긴다
      skyBodyPlace(input.sun.azimuth, input.sun.elevation, input.sun.noonElevation, bodyPlace);
      sun.place.azimuth = bodyPlace.azimuth;
      sun.place.elevation = bodyPlace.elevation;
      sun.uniforms.uOpacity.value = input.sunStrength;
      sun.uniforms.uDisc.value.setHex(input.sunDisc);
      sun.uniforms.uGlow.value.setHex(input.sunGlow);
      sun.mesh.visible = input.sunStrength > 0.01;
      // 달: 해의 반대편(보름달처럼 해가 질 때 동쪽에서 떠 밤새 남쪽 하늘을 지난다)
      skyBodyPlace(input.sun.azimuth + 180, -input.sun.elevation, input.sun.noonElevation, bodyPlace);
      moon.place.azimuth = bodyPlace.azimuth;
      moon.place.elevation = bodyPlace.elevation;
      moon.uniforms.uOpacity.value = input.moonStrength;
      moon.mesh.visible = input.moonStrength > 0.01;
      // 별똥별
      meteors.update(input.dt, input.meteors);
    },
    /** 처음 지은 때처럼 숨기고 별똥별을 지운다. */
    reset() {
      starUniforms.uOpacity.value = 0;
      cloudUniforms.uOpacity.value = 0;
      sun.uniforms.uOpacity.value = 0;
      moon.uniforms.uOpacity.value = 0;
      for (const o of [stars, clouds, sun.mesh, moon.mesh]) o.visible = false;
      meteors.reset();
    },
    dispose() {
      starGeometry.dispose();
      starMaterial.dispose();
      cloudGeometry.dispose();
      cloudMaterial.dispose();
      bodyGeometry.dispose();
      sun.material.dispose();
      moon.material.dispose();
      meteors.dispose();
    }
  };
}

export type SkyDome = ReturnType<typeof createSkyDome>;
