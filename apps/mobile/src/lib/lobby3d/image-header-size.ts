type ImageSize = { width: number; height: number };

function size(width: number, height: number): ImageSize | null {
  return width > 0 && height > 0 ? { width, height } : null;
}

function jpegSize(view: DataView): ImageSize | null {
  let i = 2;
  while (i < view.byteLength && view.getUint8(i) === 0xff) {
    while (i < view.byteLength && view.getUint8(i) === 0xff) i++;
    if (i >= view.byteLength) return null;
    const marker = view.getUint8(i++);
    if (marker === 0 || marker === 0xda || marker === 0xd9) return null;
    if (marker === 1 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (i + 2 > view.byteLength) return null;
    const length = view.getUint16(i);
    if (length < 2 || i + length > view.byteLength) return null;
    // C4(DHT), C8(JPG), CC(DAC)는 SOF가 아니다.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (length < 8) return null;
      return size(view.getUint16(i + 5), view.getUint16(i + 3));
    }
    i += length;
  }
  return null;
}

/** 파일 앞부분만 받는다. JPEG 메타데이터가 읽은 범위를 넘으면 기기의 크기 판독기로 넘긴다. */
export function parseImageHeaderSize(bytes: Uint8Array): ImageSize | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return jpegSize(view);
  if (bytes.length >= 24 && view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a &&
      view.getUint32(8) === 13 && view.getUint32(12) === 0x49484452) { // PNG IHDR
    return size(view.getUint32(16), view.getUint32(20));
  }
  if (bytes.length < 20 || view.getUint32(0) !== 0x52494646 || view.getUint32(8) !== 0x57454250) return null; // RIFF WEBP
  const chunkSize = view.getUint32(16, true);
  switch (view.getUint32(12)) {
    case 0x56503820: // VP8 키프레임
      if (bytes.length < 30 || chunkSize < 10 || (bytes[20] & 1) || bytes[23] !== 0x9d || bytes[24] !== 1 || bytes[25] !== 0x2a) return null;
      return size(view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff);
    case 0x5650384c: { // VP8L
      if (bytes.length < 25 || chunkSize < 5 || bytes[20] !== 0x2f || (bytes[24] >> 5) !== 0) return null;
      const bits = view.getUint32(21, true);
      return size(1 + (bits & 0x3fff), 1 + ((bits >>> 14) & 0x3fff));
    }
    case 0x56503858: // VP8X 캔버스 크기는 각각 24비트
      if (bytes.length < 30 || chunkSize !== 10) return null;
      return size(1 + view.getUint16(24, true) + (bytes[26] << 16), 1 + view.getUint16(27, true) + (bytes[29] << 16));
    default:
      return null;
  }
}
