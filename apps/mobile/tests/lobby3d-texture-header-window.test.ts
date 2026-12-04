import { parseImageHeaderSize } from "@/lib/lobby3d/image-header-size";

const headers = [
  ["PNG IHDR", "89504e470d0a1a0a0000000d4948445200000140000000f0"],
  ["JPEG APP1·SOF2", "ffd8ffe1000600ffc000ffffc2000b0800f0014001011100"],
  ["WebP VP8", "524946461600000057454250565038200a0000001000009d012a4041f080"],
  ["WebP VP8L", "5249464612000000574542505650384c050000002f3fc13b0000"],
  ["WebP VP8X", "524946461600000057454250565038580a000000000000003f0100ef0000"]
] as const;

it.each(headers)("%s 헤더에서 픽셀 크기를 읽는다", (_format, hex) => {
  const bytes = Buffer.from(hex, "hex");
  expect(parseImageHeaderSize(bytes)).toEqual({ width: 320, height: 240 });
  expect(parseImageHeaderSize(bytes.subarray(0, 12))).toBeNull();
});

it.each([
  "474946383961", "ffd8ffe10001", "ffd8ffda0002ffc0000b0800f0014001011100",
  "89504e470d0a1a0a0000000d494844520000014000000000",
  "524946461600000057454250565038200a000000100000ffffff4041f080"
])("해석할 수 없는 헤더 %s는 폴백 대상으로 돌린다", (hex) => {
  expect(parseImageHeaderSize(Buffer.from(hex, "hex"))).toBeNull();
});
