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

/** 널빤지 바닥재의 바탕색(sRGB 0~255)과 널빤지 무늬 씨앗. 바닥재 스타일(인테리어 공방)마다 다르다. */
const PLANK_FLOORS: Readonly<Record<string, { base: readonly [number, number, number]; seed: number }>> = {
  "floor-basic": { base: [0xdc, 0x9c, 0x62], seed: 7 },
  "floor-pine": { base: [0xec, 0xc9, 0x92], seed: 11 },
  "floor-maple": { base: [0xc4, 0x7b, 0x4b], seed: 19 }
};

/**
 * 바닥재 스타일의 바닥 그림. 기본·소나무·단풍나무는 널빤지(색만 다르다), 체크 타일은 크림·세이지 바둑판, 헤링본은 엇갈린 짧은 널빤지다.
 * 모르는 스타일은 기본 바닥이다. 한 장 = 4칸 × 4칸.
 */
export function floorTextureFor(styleId: string, width: number, depth: number): THREE.DataTexture {
  if (styleId === "floor-tile") return checkerFloorTexture(width, depth);
  if (styleId === "floor-herringbone") return herringboneFloorTexture(width, depth);
  const plank = PLANK_FLOORS[styleId] ?? PLANK_FLOORS["floor-basic"];
  return floorTexture(width, depth, plank.base, plank.seed);
}

// 체크 타일: 0.5칸 크기 바둑판(크림·세이지), 타일 사이 옅은 줄눈과 타일마다 조금 다른 밝기.
function checkerFloorTexture(width: number, depth: number): THREE.DataTexture {
  const size = 512;
  const tile = 64;
  const data = new Uint8Array(size * size * 4);
  const light = [0xf1, 0xe6, 0xcf];
  const dark = [0x9f, 0xb6, 0x8f];
  const rand = seeded(23);
  const shade = Array.from({ length: (size / tile) ** 2 }, () => 0.95 + rand() * 0.08);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const cx = Math.floor(x / tile);
      const cy = Math.floor(y / tile);
      const base = (cx + cy) % 2 === 0 ? light : dark;
      const grout = x % tile < 2 || y % tile < 2 ? 0.82 : 1;
      const k = grout * shade[cy * (size / tile) + cx];
      const i = (y * size + x) * 4;
      data[i] = Math.min(255, Math.round(base[0] * k));
      data[i + 1] = Math.min(255, Math.round(base[1] * k));
      data[i + 2] = Math.min(255, Math.round(base[2] * k));
      data[i + 3] = 255;
    }
  }
  const texture = rgbaTexture(data, size, size, true);
  texture.repeat.set(width / 4, depth / 4);
  return texture;
}

// 헤링본 마루: 0.25칸 폭 × 1칸 길이 널빤지를 ㅅ자로 엇갈려 깐다(가로·세로 널빤지가 번갈아 계단을 이룬다).
function herringboneFloorTexture(width: number, depth: number): THREE.DataTexture {
  const size = 512;
  const unit = 32; // 널빤지 폭 = 0.25칸, 길이 = 4 × unit = 1칸
  const data = new Uint8Array(size * size * 4);
  const base = [0xcb, 0x91, 0x5d];
  const rand = seeded(31);
  const tints = Array.from({ length: 4096 }, () => 0.86 + rand() * 0.18);
  const period = unit * 4;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      // 대각선 띠마다 가로 널빤지와 세로 널빤지가 번갈아 놓인다
      const u = x + y;
      const band = Math.floor(u / period);
      const horizontal = band % 2 === 0;
      const along = horizontal ? x : y;
      const across = horizontal ? y : x;
      const plank = Math.floor(across / unit);
      const offset = (plank * unit) % period;
      const pos = (along + offset) % period;
      const seam = pos < 2 || across % unit < 2 ? 0.74 : 1;
      const id = (band * 131 + plank * 17 + Math.floor((along + offset) / period)) & 4095;
      const grain = 1 + 0.025 * Math.sin(pos * 0.21 + id);
      const k = seam * tints[id] * grain;
      const i = (y * size + x) * 4;
      data[i] = Math.min(255, Math.round(base[0] * k));
      data[i + 1] = Math.min(255, Math.round(base[1] * k));
      data[i + 2] = Math.min(255, Math.round(base[2] * k));
      data[i + 3] = 255;
    }
  }
  const texture = rgbaTexture(data, size, size, true);
  texture.repeat.set(width / 4, depth / 4);
  return texture;
}

// 나무 널빤지 바닥: 가로로 긴 널빤지를 줄마다 어긋나게 깔고, 널빤지마다 색과 나뭇결을 조금씩 달리한다. 한 장 = 4칸 × 4칸.
// width·depth는 바닥 크기(칸)로, 그림을 몇 번 반복할지 정한다. base·seed를 주지 않으면 기본 바닥이다.
export function floorTexture(width: number, depth: number, base: readonly [number, number, number] = [0xdc, 0x9c, 0x62], seed = 7): THREE.DataTexture {
  const size = 512;
  const rowPx = 64; // 한 줄(널빤지 폭) = 0.5칸
  const data = new Uint8Array(size * size * 4);
  const rand = seeded(seed);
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

/**
 * 벽지 스타일의 벽 그림(가로 한 장 = 1칸, 세로는 벽 높이 전체). 기본은 크림 줄무늬·점, 리넨은 고운 짜임,
 * 줄무늬는 굵은 세로 줄, 풀잎은 세이지 바탕 작은 잎, 꽃밭은 분홍 바탕 작은 꽃이다. 모르는 스타일은 기본 벽지다.
 */
export function wallpaperTextureFor(styleId: string): THREE.DataTexture {
  if (styleId === "wallpaper-linen") return patternWallpaper([0xee, 0xe4, 0xd2], (x, y) => 1 - 0.035 * (((x % 4) < 2 ? 1 : 0) ^ ((y % 4) < 2 ? 1 : 0)) - 0.02 * ((x * 7 + y * 13) % 5 === 0 ? 1 : 0));
  if (styleId === "wallpaper-stripe") {
    // 굵은 캐러멜 줄(24px)과 크림 줄(40px), 줄 가장자리는 조금 어둡게
    return patternWallpaper([0xf3, 0xe2, 0xc2], (x) => ((x % 64) === 24 || (x % 64) === 63 ? 0.92 : 1), (x) => ((x % 64) < 24 ? [0xd8, 0xb0, 0x86] : null));
  }
  if (styleId === "wallpaper-leaf") {
    return patternWallpaper([0xcd, 0xdb, 0xba], () => 1, (x, y) => {
      // 비스듬한 작은 잎(타원) 두 줄을 어긋나게
      const row = Math.floor(y / 32);
      const cx = (x + (row % 2) * 16) % 32 - 16;
      const cy = (y % 32) - 16;
      const u = (cx + cy) * 0.7;
      const v = (cx - cy) * 0.7;
      return (u * u) / 40 + (v * v) / 10 < 1 ? [0x93, 0xb0, 0x7a] : null;
    });
  }
  if (styleId === "wallpaper-garden") {
    return patternWallpaper([0xf6, 0xe0, 0xd6], () => 1, (x, y) => {
      const row = Math.floor(y / 32);
      const cx = (x + (row % 2) * 16) % 32 - 16;
      const cy = (y % 32) - 16;
      const r = cx * cx + cy * cy;
      if (r < 5) return [0xf2, 0xc9, 0x4c];
      // 꽃잎 다섯 장(각도마다 반지름이 달라지는 꽃 모양)
      const angle = Math.atan2(cy, cx);
      const petal = 5.5 + 2.5 * Math.cos(5 * angle);
      return r < petal * petal ? [0xe3, 0x95, 0x8a] : null;
    });
  }
  return wallpaperTexture();
}

/** 바탕색에 밝기(shade)를 곱하고, ink가 색을 주는 점은 그 색으로 칠한 벽지 그림. */
function patternWallpaper(
  base: readonly [number, number, number],
  shade: (x: number, y: number) => number,
  ink: (x: number, y: number) => readonly [number, number, number] | null = () => null
): THREE.DataTexture {
  const w = 128;
  const h = 256;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const color = ink(x, y) ?? base;
      const k = shade(x, y);
      const i = (y * w + x) * 4;
      data[i] = Math.min(255, Math.round(color[0] * k));
      data[i + 1] = Math.min(255, Math.round(color[1] * k));
      data[i + 2] = Math.min(255, Math.round(color[2] * k));
      data[i + 3] = 255;
    }
  }
  return rgbaTexture(data, w, h, true);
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
