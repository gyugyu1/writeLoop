// GLB의 bufferView 그림은 바이트 그대로 캐시한다. data:·blob: 주소와 바이너리 API가 없는 기기는
// 기존 TextureLoader 경로를 쓴다. r3f가 먼저 네이티브 로더를 설치한 뒤 두 경로를 연결한다.
import "@react-three/fiber/native";
import * as Crypto from "expo-crypto";
import { File } from "expo-file-system";
import * as LegacyFS from "expo-file-system/legacy";
import { Image, NativeModules, Platform } from "react-native";
import * as THREE from "three";
import { GLTFLoader, type GLTFParser } from "three/examples/jsm/loaders/GLTFLoader.js";
import { parseImageHeaderSize } from "./image-header-size";

type Load = THREE.TextureLoader["load"];

// EXGL은 image.data의 파일 주소로 업로드한다. Texture.clone()이 같은 생성자로 복제할 때도 이 경로를 쓰게 한다.
class NativeFileTexture extends THREE.Texture {
  readonly isDataTexture = true;
}

/** r3f가 예전에 GLB 안 그림을 쓰던 이름(캐시 폴더 맨 위의 uuid v4 + 그림 확장자). */
const OLD_IMAGE_FILE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(png|jpe?g|webp)$/;
const OLD_HASH_FILE = /^model-image-[0-9a-f]{64}\.(png|jpe?g|webp)(\.part)?$/;
// 새 파일은 하위 폴더에 둔다. 루트의 이전 문자열 해시와 바이트 해시는 이름만으로 구분할 수 없다.
let creatingDirectory: Promise<void> | undefined;

function blobScheme(): string | undefined {
  return (NativeModules.BlobModule as { BLOB_URI_SCHEME?: string } | undefined)?.BLOB_URI_SCHEME;
}

/** GLB 안 그림 주소(data:, blob:)인지. */
function isEmbedded(url: unknown): url is string {
  if (typeof url !== "string") return false;
  if (url.startsWith("data:") || url.startsWith("blob:")) return true;
  const scheme = blobScheme();
  return !!scheme && url.startsWith(scheme);
}

/** blob: 주소를 data: 주소로 푼다(r3f와 같은 방법). */
async function blobToDataUri(url: string): Promise<string> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("GET", url);
    xhr.responseType = "blob";
    xhr.onload = () => resolve(xhr.response as Blob);
    xhr.onerror = reject;
    xhr.send();
  });
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsText(blob);
  });
  return `data:${blob.type};base64,${data}`;
}

// 같은 그림을 동시에 읽으면 쓰기 하나를 함께 기다린다(쓰는 중인 파일을 다른 읽기가 덮어쓰지 않게)
const writing = new Map<string, Promise<string>>();

async function cacheImage(hash: string, type: string, write: (part: string) => void | Promise<void>, size?: number): Promise<string> {
  const dir = `${LegacyFS.cacheDirectory}model-images/`;
  const uri = `${dir}model-image-${hash}.${type}`;
  const pending = writing.get(uri);
  if (pending) return pending;
  const job = (async () => {
    const info = await LegacyFS.getInfoAsync(uri);
    if (info.exists && info.isDirectory) throw new Error(`그림 캐시 경로가 폴더입니다: ${uri}`);
    if (!info.exists || info.size <= 0 || (size !== undefined && info.size !== size)) {
      creatingDirectory ??= LegacyFS.makeDirectoryAsync(dir, { intermediates: true }).finally(() => {
        creatingDirectory = undefined;
      });
      await creatingDirectory;
      // 임시 이름에 다 쓴 뒤 옮긴다: 쓰다 끊기면(저장 공간 부족, 앱 종료) 내용 이름으로 잘린 파일이 남아 다시 쓰이지 않는 것을 막는다
      const part = `${uri}.part`;
      try {
        await write(part);
        if (info.exists) await LegacyFS.deleteAsync(uri, { idempotent: true });
        await LegacyFS.moveAsync({ from: part, to: uri });
      } catch (error) {
        await LegacyFS.deleteAsync(part, { idempotent: true }).catch(() => undefined);
        throw error;
      }
    }
    return uri;
  })();
  writing.set(uri, job);
  try {
    return await job;
  } finally {
    writing.delete(uri);
  }
}

export async function embeddedImageFile(url: string): Promise<string> {
  const dataUri = url.startsWith("data:") ? url : await blobToDataUri(url);
  const [header, data = ""] = dataUri.split(";base64,");
  const type = header.split("/")[1] || "png";
  const hash = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, data);
  return cacheImage(hash, type, (part) => LegacyFS.writeAsStringAsync(part, data, { encoding: LegacyFS.EncodingType.Base64 }));
}

async function byteImageFile(bytes: Uint8Array<ArrayBuffer>, type: string) {
  const digest = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes);
  const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return cacheImage(hash, type, (part) => new File(part).write(bytes), bytes.byteLength);
}

const MAX_HEADER_BYTES = 64 * 1024;

function fileHeaderSize(uri: string) {
  try {
    const file = new File(uri).open();
    try {
      return parseImageHeaderSize(file.readBytes(Math.min(file.size ?? MAX_HEADER_BYTES, MAX_HEADER_BYTES)));
    } finally {
      file.close();
    }
  } catch {
    // 이전 네이티브 모듈에 File.open이 없거나 파일을 읽지 못하면 Image.getSize로 넘긴다.
    return null;
  }
}

async function loadFileTexture(uri: string, texture: NativeFileTexture, bytes?: Uint8Array) {
  const header = bytes
    ? parseImageHeaderSize(bytes.subarray(0, MAX_HEADER_BYTES))
    : fileHeaderSize(uri);
  const { width, height } = header ?? await new Promise<{ width: number; height: number }>((resolve, reject) =>
    Image.getSize(uri, (w, h) => resolve({ width: w, height: h }), reject)
  );
  texture.image = { data: { localUri: uri }, width, height };
  texture.needsUpdate = true;
  return texture;
}

function embeddedImagesPlugin(parser: GLTFParser) {
  const original = parser.loadImageSource.bind(parser);
  const sources = new Map<number, Promise<THREE.Texture>>();
  parser.loadImageSource = (index, loader) => {
    const source = parser.json.images[index];
    if (
      source.bufferView === undefined || loader !== parser.textureLoader ||
      !/^image\/(png|jpeg|webp)$/.test(source.mimeType) ||
      typeof Crypto.digest !== "function" || typeof File?.prototype.write !== "function"
    ) {
      return original(index, loader);
    }
    const cached = sources.get(index);
    if (cached) return cached.then((texture) => texture.clone());
    const loaded = parser.getDependency("bufferView", source.bufferView).then(async (buffer: ArrayBuffer | Uint8Array<ArrayBuffer>) => {
      // JS API가 있어도 설치된 네이티브 모듈이 바이너리 연산을 지원하지 않을 수 있다.
      const bytes = ArrayBuffer.isView(buffer) ? buffer : new Uint8Array(buffer);
      const uri = await byteImageFile(bytes, source.mimeType.slice(6)).catch(() => null);
      if (!uri) return original(index, loader);
      const texture = await loadFileTexture(uri, new NativeFileTexture(), bytes);
      if (typeof source.extras === "object") Object.assign(texture.userData, source.extras);
      texture.userData.mimeType = source.mimeType;
      return texture;
    });
    sources.set(index, loaded);
    return loaded;
  };
  return { name: "NativeEmbeddedImages" };
}

/**
 * 캐시 루트의 이전 UUID·문자열 해시 그림 파일을 지운다. 지운 수를 준다.
 * 그 밖의 파일·폴더는 건드리지 않고, 읽거나 지우다 실패해도 던지지 않는다.
 */
export async function removeOldEmbeddedImageFiles(): Promise<number> {
  const dir = LegacyFS.cacheDirectory;
  if (!dir) return 0;
  let names: string[];
  try {
    names = await LegacyFS.readDirectoryAsync(dir);
  } catch {
    return 0;
  }
  let removed = 0;
  for (const name of names) {
    if (!OLD_IMAGE_FILE.test(name) && !OLD_HASH_FILE.test(name)) continue;
    try {
      const info = await LegacyFS.getInfoAsync(dir + name);
      if (!info.exists || info.isDirectory) continue;
      await LegacyFS.deleteAsync(dir + name, { idempotent: true });
      removed += 1;
    } catch {
      // 지우지 못한 파일은 다음에 다시 지운다
    }
  }
  return removed;
}

if (Platform.OS !== "web") {
  const parse = GLTFLoader.prototype.parse;
  GLTFLoader.prototype.parse = function (...args) {
    // register는 같은 함수의 중복 등록을 막는다. 매 parse마다 새 parser에 한 번 적용된다.
    this.register(embeddedImagesPlugin);
    return parse.apply(this, args);
  };
  const fallback = THREE.TextureLoader.prototype.load;
  THREE.TextureLoader.prototype.load = function load(this: THREE.TextureLoader, input, onLoad, onProgress, onError) {
    if (!isEmbedded(input)) return fallback.call(this, input, onLoad, onProgress, onError);
    const texture = new NativeFileTexture();
    embeddedImageFile(input)
      .then((uri) => loadFileTexture(uri, texture))
      .then(() => onLoad?.(texture as THREE.Texture<HTMLImageElement>))
      .catch((error: unknown) => onError?.(error));
    return texture as THREE.Texture<HTMLImageElement>;
  } as Load;
}
