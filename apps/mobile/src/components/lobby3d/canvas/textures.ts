import * as THREE from "three";

export function gradientTexture(steps: 2 | 3): THREE.DataTexture {
  const tones = steps === 2 ? [175, 255] : [150, 210, 255];
  const data = new Uint8Array(tones.length * 4);
  tones.forEach((tone, i) => data.set([tone, tone, tone, 255], i * 4));
  const texture = new THREE.DataTexture(data, tones.length, 1, THREE.RGBAFormat);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

export function seeded(seed: number) {
  let v = seed;
  return () => {
    v = (v * 16807) % 2147483647;
    return v / 2147483647;
  };
}

export function rgbaTexture(data: Uint8Array, width: number, height: number, srgb: boolean): THREE.DataTexture {
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

// 나무 널빤지 바닥: 가로로 긴 널빤지를 줄마다 어긋나게 깔고, 널빤지마다 색과 나뭇결을 조금씩 달리한다. 한 장 = 4칸 × 4칸.
// width·depth는 바닥 크기(칸)로, 그림을 몇 번 반복할지 정한다.
export function floorTexture(width: number, depth: number): THREE.DataTexture {
  const size = 512;
  const rowPx = 64; // 한 줄(널빤지 폭) = 0.5칸
  const data = new Uint8Array(size * size * 4);
  const base = [0xdc, 0x9c, 0x62];
  const rand = seeded(7);
  for (let row = 0; row < size / rowPx; row += 1) {
    // 이 줄의 널빤지: x마다 몇 번째 널빤지인지, 이음매인지
    const plankOf = new Int16Array(size);
    const seamAt = new Uint8Array(size);
    let next = Math.floor(rand() * 160);
    let plank = 0;
    for (let px = 0; px < size; px += 1) {
      if (px === next) {
        plank += 1;
        next += 160 + Math.floor(rand() * 200);
      }
      plankOf[px] = plank;
    }
    for (let px = 1; px < size; px += 1) {
      if (plankOf[px] !== plankOf[px - 1]) for (const q of [px - 1, px, px + 1]) if (q < size) seamAt[q] = 1;
    }
    const tints = Array.from({ length: plank + 1 }, () => 0.9 + rand() * 0.14);
    const phases = Array.from({ length: plank + 1 }, () => rand() * 100);
    // 나뭇결 가운데 줄 안의 높이(ry)와 상관없는 부분은 x마다 한 번만 계산해 둔다(한 점마다 sin 셋을 하나로. 값은 같다)
    const seamK = new Float64Array(size);
    const tintOf = new Float64Array(size);
    const phaseOf = new Float64Array(size);
    const wave = new Float64Array(size);
    const fine = new Float64Array(size);
    for (let px = 0; px < size; px += 1) {
      const pl = plankOf[px];
      const ph = phases[pl];
      seamK[px] = seamAt[px] ? 0.78 : 1;
      tintOf[px] = tints[pl];
      phaseOf[px] = ph;
      wave[px] = Math.sin(px * 0.02 + ph) * 2.2;
      fine[px] = 0.01 * Math.sin(px * 0.13 + ph);
    }
    for (let y = row * rowPx; y < (row + 1) * rowPx; y += 1) {
      const ry = y - row * rowPx;
      const edge = ry < 2 ? 0.74 : ry === 2 ? 1.05 : 1;
      for (let px = 0; px < size; px += 1) {
        const grain = 1 + 0.02 * Math.sin(ry * 0.3 + wave[px] + phaseOf[px]) + fine[px];
        const k = seamK[px] * edge * tintOf[px] * grain;
        const i = (y * size + px) * 4;
        data[i] = Math.min(255, Math.round(base[0] * k));
        data[i + 1] = Math.min(255, Math.round(base[1] * k));
        data[i + 2] = Math.min(255, Math.round(base[2] * k));
        data[i + 3] = 255;
      }
    }
  }
  const texture = rgbaTexture(data, size, size, true);
  texture.repeat.set(width / 4, depth / 4);
  return texture;
}

// 벽지: 크림색 바탕에 옅은 세로 줄무늬와 작은 점. 가로 한 장 = 1칸, 세로는 벽 높이 전체.
export function wallpaperTexture(): THREE.DataTexture {
  const w = 128;
  const h = 256;
  const data = new Uint8Array(w * h * 4);
  const base = [0xf4, 0xe6, 0xcf];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const stripe = x % 64 < 32 ? 1 : 0.965;
      const edge = x % 32 === 0 ? 0.95 : 1;
      const dx = (x % 32) - 16;
      const dy = (y % 32) - 16;
      const dot = stripe === 1 && dx * dx + dy * dy < 7 ? 0.93 : 1;
      const k = stripe * edge * dot;
      const i = (y * w + x) * 4;
      data[i] = Math.round(base[0] * k);
      data[i + 1] = Math.round(base[1] * k);
      data[i + 2] = Math.round(base[2] * k);
      data[i + 3] = 255;
    }
  }
  return rgbaTexture(data, w, h, true);
}

// 가운데가 진하고 둘레로 갈수록 투명해지는 둥근 그림자
export function blobTexture(): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const r = Math.hypot(x - size / 2 + 0.5, y - size / 2 + 0.5) / (size / 2);
      const a = Math.max(0, 1 - r);
      data.set([255, 255, 255, Math.round(255 * a * a * (3 - 2 * a))], (y * size + x) * 4);
    }
  }
  const texture = rgbaTexture(data, size, size, false);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

// 모서리가 둥근 네모 그림자. 가운데 60%는 고르게 진하고, 바깥 40%에서 옅어진다(네모난 가구 밑과 벽에 건 것 뒤에 쓴다).
export function softRectTexture(): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = Math.abs((x + 0.5) / size - 0.5) * 2;
      const v = Math.abs((y + 0.5) / size - 0.5) * 2;
      const r = Math.hypot(Math.max(0, u - 0.6), Math.max(0, v - 0.6)) / 0.4;
      const a = Math.max(0, 1 - r);
      data.set([255, 255, 255, Math.round(255 * a * a * (3 - 2 * a))], (y * size + x) * 4);
    }
  }
  const texture = rgbaTexture(data, size, size, false);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}
