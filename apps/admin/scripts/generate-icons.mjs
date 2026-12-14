// public/icon.svg와 같은 모양의 PNG 아이콘을 외부 도구 없이 만든다.
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const NAVY = [0x14, 0x21, 0x3d];
const ORANGE = [0xfc, 0xa3, 0x11];
const WHITE = [0xff, 0xff, 0xff];
const STROKE = [
  [176, 214],
  [216, 316],
  [256, 230],
  [296, 316],
  [336, 214]
];

function distanceToSegment(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

function colorAt(x, y) {
  for (let i = 0; i < STROKE.length - 1; i += 1) {
    if (distanceToSegment(x, y, STROKE[i], STROKE[i + 1]) <= 17) return WHITE;
  }
  return Math.abs(Math.hypot(x - 256, y - 256) - 150) <= 22 ? ORANGE : NAVY;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  let crc = 0xffffffff;
  for (const byte of body) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, body.length + 4);
  return out;
}

function png(size) {
  const samples = 3;
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const sum = [0, 0, 0];
      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const color = colorAt(
            ((x + (sx + 0.5) / samples) / size) * 512,
            ((y + (sy + 0.5) / samples) / size) * 512
          );
          color.forEach((value, i) => (sum[i] += value));
        }
      }
      const offset = y * (size * 3 + 1) + 1 + x * 3;
      sum.forEach((value, i) => (raw[offset + i] = Math.round(value / (samples * samples))));
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0))
  ]);
}

for (const [name, size] of [
  ["icon-192.png", 192],
  ["icon-512.png", 512],
  ["apple-touch-icon.png", 180]
]) {
  writeFileSync(new URL(`../public/${name}`, import.meta.url), png(size));
}
