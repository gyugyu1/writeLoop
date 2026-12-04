import * as THREE from "three";

interface RainMotion {
  tilt: number;
  speed: number;
  length: number;
  width: number;
}

interface FallBox {
  cx: number;
  cz: number;
  y: number;
  w: number;
  h: number;
  d: number;
}

const PARTICLE_VERTEX = `#include <common>
attribute vec4 particleSeed;
uniform float particleTime;
uniform vec3 boxMin;
uniform vec3 boxSize;
uniform vec4 rainMotion;

vec3 particleCenter(vec2 drift, float fall) {
  vec2 xz = boxMin.xz + mod(particleSeed.xz * 97.0 + drift - boxMin.xz, boxSize.xz);
  float y = boxMin.y + boxSize.y - mod(fall, boxSize.y);
  return vec3(xz.x, y, xz.y);
}`;

const SNOW_VERTEX = `
  float phase = particleSeed.w * 6.2831853;
  float fall = particleSeed.y * boxSize.y + particleTime * (0.9 + 0.6 * particleSeed.w);
  vec2 drift = vec2(sin(particleTime * 0.9 + phase) * 0.35 + particleTime * 0.15,
                    cos(particleTime * 0.7 + phase) * 0.2);
  vec3 transformed = particleCenter(drift, fall);`;

const RAIN_VERTEX = `
  float fall = particleSeed.y * boxSize.y + particleTime * rainMotion.y * (0.85 + 0.3 * particleSeed.w);
  vec3 transformed = particleCenter(vec2(-fall * tan(rainMotion.x), 0.0), fall);
  float c = cos(rainMotion.x), s = sin(rainMotion.x);
  transformed.xy += mat2(c, -s, s, c) * (position.xy * rainMotion.wz);`;

/** 고정 씨앗만 인스턴스 속성으로 올린다. 화면을 옮겨도 낙하 궤적은 세계 좌표에 붙는다. */
export function createVillagePrecipitation(kind: "snow" | "rain", max: number, random: () => number, map: THREE.Texture | null = null) {
  const snow = kind === "snow";
  const quad = new THREE.PlaneGeometry(snow ? 0.13 : 0.035, snow ? 0.13 : 0.9);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex(quad.index);
  geometry.setAttribute("position", quad.attributes.position);
  geometry.setAttribute("uv", quad.attributes.uv);
  geometry.setAttribute("particleSeed", new THREE.InstancedBufferAttribute(Float32Array.from({ length: max * 4 }, random), 4));
  geometry.instanceCount = 0;

  const uniforms = {
    particleTime: { value: 0 },
    boxMin: { value: new THREE.Vector3() },
    boxSize: { value: new THREE.Vector3() },
    rainMotion: { value: new THREE.Vector4() }
  };
  const material = new THREE.MeshBasicMaterial({
    color: snow ? 0xffffff : 0xc8d6e8, map, transparent: true, opacity: snow ? 0.95 : 0.5, depthWrite: false
  });
  material.customProgramCacheKey = () => `village-precipitation-${kind}`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", PARTICLE_VERTEX)
      .replace("#include <begin_vertex>", snow ? SNOW_VERTEX : RAIN_VERTEX);
    if (snow) {
      // 중심을 뷰 좌표로 옮긴 뒤 판을 펼쳐 항상 앞면으로 보이게 한다.
      shader.vertexShader = shader.vertexShader.replace("#include <project_vertex>", `
        vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
        mvPosition.xy += position.xy * (0.7 + 0.6 * particleSeed.w);
        gl_Position = projectionMatrix * mvPosition;`);
    }
  };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `weather-${kind}`;
  mesh.visible = false;
  mesh.matrixAutoUpdate = false;
  mesh.frustumCulled = false;
  mesh.raycast = () => {};

  return {
    mesh,
    update(time: number, box: FallBox, amount: number, motion?: RainMotion) {
      geometry.instanceCount = Math.round(max * THREE.MathUtils.clamp(amount, 0, 1));
      mesh.visible = geometry.instanceCount > 0;
      if (!mesh.visible) return;
      uniforms.particleTime.value = time;
      uniforms.boxMin.value.set(box.cx - box.w / 2, box.y, box.cz - box.d / 2);
      uniforms.boxSize.value.set(box.w, box.h, box.d);
      if (motion) uniforms.rainMotion.value.set(motion.tilt, motion.speed, motion.length, motion.width);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      map?.dispose();
    }
  };
}
