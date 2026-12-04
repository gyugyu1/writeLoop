// 아이템 목록 기기 저장(lib/item-catalog)의 업그레이드 경로(2026-12-01 외모 검토 지적 2): 외모(kind appearance)를 모르는 앱은
// 서버 목록에서 외모 항목을 걸러 낸 채 서버 version과 함께 예전 키(writeloop.item-catalog.v1)에 적어 둔다. 업데이트한 앱은 그 목록을 쓰지 않고
// 서버 목록(외모 포함)을 쓰며, 예전 키는 지운다. 새 키(v2)에 같은 version이 있으면 그것을 쓴다.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getItemCatalog } from "@/lib/api";

jest.mock("@/lib/api", () => ({ getItemCatalog: jest.fn() }));
jest.mock("@/lib/item-files", () => ({ pruneItemFiles: jest.fn() }));

const wearable = { id: "tshirtOrange", kind: "wearable", name: "주황 티셔츠", shopName: "주황 티셔츠", description: "", category: "clothes", price: 60, slot: "top", draw: null, assets: null };
const look = { id: "look-hair-side-part", kind: "appearance", name: "단정한 머리", shopName: "단정한 머리", description: "", category: null, price: null, slot: "hair", part: "side-part", tier: "basic", isDefault: false, draw: null, assets: null };

function freshModules() {
  let mods: { catalog: typeof import("@/lib/item-catalog"); store: typeof import("@/lib/item-catalog-store") } | null = null;
  jest.isolateModules(() => {
    mods = {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      catalog: require("@/lib/item-catalog"),
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      store: require("@/lib/item-catalog-store")
    };
  });
  return mods!;
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.mocked(getItemCatalog).mockReset().mockResolvedValue({ version: "2026-12-01", items: [wearable, look] });
});

describe("아이템 목록 업그레이드", () => {
  it("예전 키에 외모가 빠진 같은 version 목록이 있어도 서버 목록(외모 포함)을 쓰고, 예전 키는 지우고 새 키에 적는다", async () => {
    await AsyncStorage.setItem("writeloop.item-catalog.v1", JSON.stringify({ version: "2026-12-01", items: [wearable] }));
    const { catalog, store } = freshModules();
    await catalog.refreshItemCatalog({ store: true });
    expect(store.currentItemCatalog()?.items.map((i) => i.id)).toEqual(["tshirtOrange", "look-hair-side-part"]);
    expect(await AsyncStorage.getItem("writeloop.item-catalog.v1")).toBeNull();
    const saved = JSON.parse((await AsyncStorage.getItem("writeloop.item-catalog.v2"))!) as { items: { id: string }[] };
    expect(saved.items.map((i) => i.id)).toEqual(["tshirtOrange", "look-hair-side-part"]);
  });

  it("같은 저장 키에 옛 외모가 있어도 서버 버전이 바뀌면 새 부품으로 교체한다", async () => {
    const key = "writeloop.item-catalog.v2";
    const old = { ...look, id: "look-hair-crop", part: "crop" };
    await AsyncStorage.setItem(key, JSON.stringify({ version: "old", items: [wearable, old] }));
    const { catalog, store } = freshModules();
    await catalog.refreshItemCatalog({ store: true });
    expect(store.currentItemCatalog()?.items.map((i) => i.id)).toEqual([wearable.id, look.id]);
    expect(JSON.parse((await AsyncStorage.getItem(key))!).items.map((item: { id: string }) => item.id)).toEqual([wearable.id, look.id]);
  });

  it("새 키에 같은 version 목록이 있으면 그것을 쓴다", async () => {
    await AsyncStorage.setItem("writeloop.item-catalog.v2", JSON.stringify({ version: "2026-12-01", items: [wearable, look] }));
    const { catalog, store } = freshModules();
    await catalog.refreshItemCatalog({ store: true });
    expect(store.currentItemCatalog()?.items.map((i) => i.id)).toEqual(["tshirtOrange", "look-hair-side-part"]);
  });

  it("업데이트 직후 목록을 받지 못하면 예전 키의 목록(옷·가구)을 임시로 쓰고 지우지 않으며, 다음에 받으면 새 키에 적고 예전 키를 지운다", async () => {
    await AsyncStorage.setItem("writeloop.item-catalog.v1", JSON.stringify({ version: "2026-12-01", items: [wearable] }));
    jest.mocked(getItemCatalog).mockRejectedValueOnce(new Error("offline"));
    let mods = freshModules();
    await mods.catalog.refreshItemCatalog({ store: true });
    expect(mods.store.currentItemCatalog()?.items.map((i) => i.id)).toEqual(["tshirtOrange"]);
    expect(await AsyncStorage.getItem("writeloop.item-catalog.v1")).not.toBeNull();
    expect(await AsyncStorage.getItem("writeloop.item-catalog.v2")).toBeNull();
    // 다음에 앱을 켜서(같은 version) 받으면 외모가 든 목록을 쓰고 새 키에 적은 뒤 예전 키를 지운다
    mods = freshModules();
    await mods.catalog.refreshItemCatalog({ store: true });
    expect(mods.store.currentItemCatalog()?.items.map((i) => i.id)).toEqual(["tshirtOrange", "look-hair-side-part"]);
    expect(await AsyncStorage.getItem("writeloop.item-catalog.v1")).toBeNull();
    expect(JSON.parse((await AsyncStorage.getItem("writeloop.item-catalog.v2"))!).items).toHaveLength(2);
  });

  it("기기에 적지 않는 요청(세션을 확인하는 중·손님)은 받아도 예전 키를 지우지 않는다(새 키에 적은 뒤에만 지운다)", async () => {
    await AsyncStorage.setItem("writeloop.item-catalog.v1", JSON.stringify({ version: "2026-12-01", items: [wearable] }));
    const { catalog, store } = freshModules();
    await catalog.refreshItemCatalog({ store: false });
    expect(store.currentItemCatalog()?.items.map((i) => i.id)).toEqual(["tshirtOrange", "look-hair-side-part"]);
    expect(await AsyncStorage.getItem("writeloop.item-catalog.v1")).not.toBeNull();
    expect(await AsyncStorage.getItem("writeloop.item-catalog.v2")).toBeNull();
  });

  it("예전 키와 새 키가 함께 있어도 기기에 적지 않는 요청은 예전 키를 지우지 않는다(같은 version)", async () => {
    await AsyncStorage.setItem("writeloop.item-catalog.v1", JSON.stringify({ version: "2026-12-01", items: [wearable] }));
    await AsyncStorage.setItem("writeloop.item-catalog.v2", JSON.stringify({ version: "2026-12-01", items: [wearable, look] }));
    const { catalog } = freshModules();
    await catalog.refreshItemCatalog({ store: false });
    expect(await AsyncStorage.getItem("writeloop.item-catalog.v1")).not.toBeNull();
    // 기기에 적는 요청이면 지운다
    const again = freshModules();
    await again.catalog.refreshItemCatalog({ store: true });
    expect(await AsyncStorage.getItem("writeloop.item-catalog.v1")).toBeNull();
  });
  it("받기에 실패하면 같은 날 다음 호출에서 다시 받고, 성공한 뒤에는 그날 다시 받지 않는다", async () => {
    const { catalog, store } = freshModules();
    jest.mocked(getItemCatalog).mockRejectedValueOnce(new Error("offline"));
    await catalog.refreshItemCatalog({ store: true });
    expect(getItemCatalog).toHaveBeenCalledTimes(1);
    expect(store.currentItemCatalog()).toBeNull();
    // 모양이 틀린 응답도 실패로 본다
    jest.mocked(getItemCatalog).mockResolvedValueOnce({ nonsense: true } as never);
    await catalog.refreshItemCatalog({ store: true });
    expect(getItemCatalog).toHaveBeenCalledTimes(2);
    await catalog.refreshItemCatalog({ store: true });
    expect(getItemCatalog).toHaveBeenCalledTimes(3);
    expect(store.currentItemCatalog()?.items).toHaveLength(2);
    await catalog.refreshItemCatalog({ store: true });
    expect(getItemCatalog).toHaveBeenCalledTimes(3);
  });

  it("받는 중에 들어온 같은 날 요청은 하나로 합친다", async () => {
    const { catalog } = freshModules();
    await Promise.all([catalog.refreshItemCatalog({ store: true }), catalog.refreshItemCatalog({ store: true })]);
    expect(getItemCatalog).toHaveBeenCalledTimes(1);
  });
});
