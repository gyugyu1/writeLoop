import { File } from "expo-file-system";
import { getItemCatalog } from "@/lib/api";
import { refreshItemCatalog } from "@/lib/item-catalog";
import { catalogItem } from "@/lib/item-catalog-store";
import { cachedItemFile, fetchItemFile, itemFileFailed } from "@/lib/item-files";
import { deviceUri, fakeRef, serve, type FileRef } from "../__fixtures__/wear-files-090";

jest.mock("@/lib/api", () => ({ getItemCatalog: jest.fn() }));
jest.mock("expo-file-system", () => require("../__fixtures__/wear-files-090").fakeExpoFileSystem());

function catalog(model: FileRef) {
  return {
    version: model.url,
    items: [{
      id: "cap", kind: "wearable", slot: "hat", name: "모자", shopName: "모자", description: "",
      price: null, category: "clothes", draw: null, assets: { model, icon: null }
    }]
  };
}

afterEach(() => jest.restoreAllMocks());

it.each(["새 해시", "새 URL만", "같은 파일", "다시 404"])(
  "모델 404 복구 (%s)는 같은 날 목록을 한 번 더 받고 바뀐 파일만 한 번 받는다",
  async (scenario) => {
    const old = fakeRef(`old-${scenario}`, "glb");
    let replacement = fakeRef(`new-${scenario}`, "glb");
    if (scenario === "같은 파일") replacement = old;
    if (scenario === "새 URL만") replacement = { ...old, url: "/api/catalog/files/moved.glb" };
    const api = jest.mocked(getItemCatalog).mockReset()
      .mockResolvedValueOnce(catalog(old)).mockResolvedValue(catalog(replacement));
    // 이 시도의 시작 목록을 받은 뒤, 당일 홈 갱신은 건너뛰는 상태다.
    await refreshItemCatalog({ store: false, force: true });
    await refreshItemCatalog({ store: false });
    expect(api).toHaveBeenCalledTimes(1);
    const missing = new Error("Unable to download file: response has status: 404");
    const download = jest.spyOn(File, "downloadFileAsync").mockRejectedValueOnce(missing);
    if (scenario === "다시 404") download.mockRejectedValueOnce(missing);
    else serve(replacement);

    const [uri, concurrent] = await Promise.all([fetchItemFile(old), fetchItemFile(old)]);
    expect(api).toHaveBeenCalledTimes(2);
    expect(catalogItem("cap")?.assets?.model).toEqual(replacement);
    const paths = download.mock.calls.map(([url]) => url.slice(url.indexOf("/api/")));
    expect(paths).toEqual(scenario === "같은 파일" ? [old.url] : [old.url, replacement.url]);
    expect(concurrent).toBe(uri);
    if (scenario === "같은 파일" || scenario === "다시 404") {
      expect(uri).toBeNull();
      expect(itemFileFailed(replacement)).toBe(true);
    } else {
      expect(uri).toBe(deviceUri(replacement));
      expect(cachedItemFile(replacement)).toBe(uri);
      expect(itemFileFailed(replacement)).toBe(false);
      expect(itemFileFailed(old)).toBe(false);
    }
  }
);

it("404바이트 크기 오류는 HTTP 404로 처리하지 않는다", async () => {
  const model = fakeRef("truncated", "glb");
  const api = jest.mocked(getItemCatalog).mockReset().mockResolvedValue(catalog(model));
  await refreshItemCatalog({ store: false, force: true });
  serve(model, 404);

  expect(await fetchItemFile(model)).toBeNull();
  expect(itemFileFailed(model)).toBe(true);
  expect(api).toHaveBeenCalledTimes(1);
});
