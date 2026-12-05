import * as THREE from "three";
import {
  CLOUD_PUFFS,
  SKY_BODY,
  SKY_LAYERS,
  STAR_HORIZON_FADE,
  STAR_HORIZON_GAP,
  STAR_TWINKLE,
  skyAnchor,
  skyBodyPlace,
  skyCloudAzimuth,
  skyCloudPresence,
  skyClouds,
  skyDirection,
  skyStars,
  type SkyVec3
} from "@/lib/lobby3d/sky-dome";
import { excludeFromWorldCurve } from "@/lib/lobby3d/world-curve-shader";
import { MeteorShower } from "./weather-fx";

// 마을의 먼 하늘 물체(그리기): 별(점 하나 묶음, 그리기 1번)·하늘 구름(봉우리 묶음, 1번)·해·달(판 하나씩)·별똥별.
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

/** 화면을 보는 판(빌보드): 판 가운데를 카메라 공간으로 옮긴 뒤 판 꼭짓점을 화면에 나란히 편다. */
const CLOUD_VERTEX = `
attribute vec4 aCloud;
varying vec2 vUv;
varying float vH;
varying float vAlpha;
void main() {
	vec4 center = instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
	float sx = length( instanceMatrix[ 0 ].xyz );
	float sy = length( instanceMatrix[ 1 ].xyz );
	vec4 mv = modelViewMatrix * center;
	mv.xy += position.xy * vec2( sx, sy );
	gl_Position = projectionMatrix * mv;
	float y = center.y + position.y * sy;
	vH = ( y - aCloud.x ) / max( aCloud.y - aCloud.x, 0.001 );
	vUv = position.xy * 2.0;
	vAlpha = aCloud.z;
}
`;

const CLOUD_FRAGMENT = `
uniform vec3 uLit;
uniform vec3 uShade;
uniform vec3 uRim;
uniform float uOpacity;
varying vec2 vUv;
varying float vH;
varying float vAlpha;
void main() {
	float r = length( vUv );
	float edge = 1.0 - smoothstep( 0.88, 1.0, r );
	float base = smoothstep( -0.03, 0.05, vH );
	float a = edge * base * vAlpha * uOpacity;
	if ( a < 0.01 ) discard;
	float h = clamp( vH, 0.0, 1.0 );
	vec3 col = mix( uShade, uLit, smoothstep( 0.04, 0.72, h ) );
	vec3 n = vec3( vUv, sqrt( max( 0.0, 1.0 - r * r ) ) );
	float light = clamp( 0.55 + 0.45 * dot( n, vec3( -0.32, 0.78, 0.54 ) ), 0.0, 1.0 );
	col *= mix( 0.86, 1.04, light );
	col = mix( col, uRim, smoothstep( 0.72, 0.98, r ) * smoothstep( 0.3, 0.9, h ) * 0.55 );
	gl_FragColor = vec4( col, a );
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
  /** 구름: 보이는 비율, 크기 배율, 불투명도, 윗면·아랫면·테두리 색, 흐름 바람 배율, 층운처럼 늘이는 정도(0~1) */
  cloudDensity: number;
  cloudScale: number;
  cloudOpacity: number;
  cloudLit: THREE.Color;
  cloudShade: THREE.Color;
  cloudRim: THREE.Color;
  wind: number;
  stretch: number;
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

  // 하늘 구름: 봉우리 판 묶음(멀리 있는 구름부터). 아랫면은 평평하게 자르고, 아랫면 그늘·윗면 빛·밝은 테두리로 입체감을 준다
  const cloudSeeds = skyClouds();
  const puffCount = cloudSeeds.length * CLOUD_PUFFS.length;
  const cloudGeometry = new THREE.PlaneGeometry(1, 1);
  const cloudAttr = new THREE.InstancedBufferAttribute(new Float32Array(puffCount * 4), 4);
  cloudAttr.setUsage(THREE.DynamicDrawUsage);
  cloudGeometry.setAttribute("aCloud", cloudAttr);
  const cloudUniforms = { uLit: { value: new THREE.Color(0xffffff) }, uShade: { value: new THREE.Color(0xb8c6da) }, uRim: { value: new THREE.Color(0xffffff) }, uOpacity: { value: 0 } };
  const cloudMaterial = new THREE.ShaderMaterial({
    uniforms: cloudUniforms,
    vertexShader: CLOUD_VERTEX,
    fragmentShader: CLOUD_FRAGMENT,
    transparent: true,
    depthWrite: false
  });
  excludeFromWorldCurve(cloudMaterial);
  const clouds = new THREE.InstancedMesh(cloudGeometry, cloudMaterial, puffCount);
  clouds.name = "weather-sky-clouds";
  clouds.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  clouds.renderOrder = SKY_RENDER_ORDER.clouds;
  clouds.visible = false;
  anchorToSky(clouds, SKY_LAYERS.clouds.follow);
  const cloudPresence = new Float32Array(cloudSeeds.length);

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

  const matrix = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const cloudDir: SkyVec3 = { x: 0, y: 0, z: 0 };
  const bodyPlace = { azimuth: 0, elevation: 0 };

  const placeClouds = (input: SkyDomeInput) => {
    const arr = cloudAttr.array as Float32Array;
    let k = 0;
    let any = false;
    for (let i = 0; i < cloudSeeds.length; i += 1) {
      const seed = cloudSeeds[i];
      const presence = skyCloudPresence(seed.rank, input.cloudDensity);
      cloudPresence[i] = presence;
      if (presence > 0) any = true;
      const size = seed.size * input.cloudScale * DEG * seed.radius;
      const stretch = 1 + 0.6 * seed.stretch * input.stretch;
      const az = skyCloudAzimuth(seed.azimuth, seed.speed * input.wind, input.t);
      skyDirection(az, seed.elevation, cloudDir);
      const cx = cloudDir.x * seed.radius;
      const cy = cloudDir.y * seed.radius;
      const cz = cloudDir.z * seed.radius;
      // 껍질을 따라 화면 오른쪽(방위가 줄어드는 쪽) 가로 방향. 봉우리 판은 셰이더가 화면에 나란히 펴므로 가운데 자리만 정한다
      const rad = az * DEG;
      const tx = -Math.cos(rad);
      const tz = -Math.sin(rad);
      const base = cy - size * 0.18;
      const top = cy + size * 0.9;
      for (const [px, py, d] of CLOUD_PUFFS) {
        const o = k * 4;
        arr[o] = base;
        arr[o + 1] = top;
        arr[o + 2] = presence;
        arr[o + 3] = 0;
        pos.set(cx + tx * px * size * stretch, cy + py * size, cz + tz * px * size * stretch);
        scale.set(d * size * stretch * (presence > 0 ? 1 : 0.0001), d * size, 1);
        matrix.compose(pos, quat, scale);
        clouds.setMatrixAt(k, matrix);
        k += 1;
      }
    }
    cloudAttr.needsUpdate = true;
    clouds.instanceMatrix.needsUpdate = true;
    return any;
  };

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
      // 구름
      cloudUniforms.uOpacity.value = input.cloudOpacity;
      cloudUniforms.uLit.value.copy(input.cloudLit);
      cloudUniforms.uShade.value.copy(input.cloudShade);
      cloudUniforms.uRim.value.copy(input.cloudRim);
      clouds.visible = input.cloudOpacity > 0.005 && placeClouds(input);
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
    /** 지금 구름 하나하나가 보이는 정도(테스트용) */
    cloudPresence(): Float32Array {
      return cloudPresence;
    },
    dispose() {
      starGeometry.dispose();
      starMaterial.dispose();
      cloudGeometry.dispose();
      cloudMaterial.dispose();
      clouds.dispose();
      bodyGeometry.dispose();
      sun.material.dispose();
      moon.material.dispose();
      meteors.dispose();
    }
  };
}

export type SkyDome = ReturnType<typeof createSkyDome>;
