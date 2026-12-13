/** @jest-environment node */
import * as path from "path";
import * as THREE from "three";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { BODY_RADIUS } from "@/lib/lobby3d/engine/pathfinding";
import { OUTDOOR_PROP_CATALOG, type PlacedOutdoorProp } from "@/lib/lobby3d/outdoor-prop-catalog";
import { DEFAULT_VILLAGE_DATA, withVillagePlayerProps } from "@/lib/lobby3d/village";
import {
  OUTDOOR_EDIT_CATEGORIES,
  OUTDOOR_EDIT_INVENTORY,
  VillageOutdoorEditor,
  canPlaceOutdoorProp,
  outdoorInventoryOf,
  snapOutdoor,
  snapOutdoorRotation
} from "@/lib/lobby3d/village-outdoor-edit";
import {
  VILLAGE_OUTDOOR_MAX_PROPS,
  VILLAGE_OUTDOOR_STORAGE_PREFIX,
  clearVillageOutdoorProps,
  loadVillageOutdoorProps,
  sanitizePlayerOutdoorProps,
  saveVillageOutdoorProps,
  type PlayerOutdoorProp
} from "@/lib/lobby3d/village-outdoor-storage";
import { VillageRoaming, roamingBenches } from "@/lib/lobby3d/village-roaming";
import { seededRandom } from "@/lib/lobby3d/village-roaming-schedule";
import { smartSlots } from "@/lib/lobby3d/village-smart-objects";
import { OUTDOOR_PREVIEW_LIFT, buildOutdoorPropPreview } from "@/components/lobby3d/village-props-kit";
import { parseTerrainKitGlb } from "../__fixtures__/terrain-kit-glb";

jest.mock("three", () => {
  const nodeModule = (process as unknown as { getBuiltinModule: (id: string) => typeof import("module") }).getBuiltinModule("module");
  const file = require.resolve("three");
  return nodeModule.createRequire(file)(file);
});

jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

const data = DEFAULT_VILLAGE_DATA;
const terrain = data.terrain!;

/** 격자(0.5칸) 위에서 소품을 여러 개 나란히 놓을 수 있는 넓은 빈 풀밭 자리. */
function findOpenArea(): { x: number; z: number } {
  for (let z = -35; z <= 45; z += 1) {
    for (let x = -35; x <= 65; x += 1) {
      if (
        [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [3, 3], [-3, -3]].every(([dx, dz]) =>
          canPlaceOutdoorProp(data, { part: "cobble-pad", x: x + dx, z: z + dz, rotationY: 0 })
        )
      ) {
        return { x, z };
      }
    }
  }
  throw new Error("빈 풀밭 자리 없음");
}

const OPEN = findOpenArea();

describe("VillageOutdoorEditor (야외 꾸미기 편집 엔진)", () => {
  it("25종 인벤토리가 연못 수련잎을 빼고 화살표 이정표·가게 입간판을 포함하며, 카테고리 필터가 25종을 빠짐없이 나눈다", () => {
    expect(OUTDOOR_EDIT_INVENTORY).toHaveLength(25);
    expect(OUTDOOR_EDIT_INVENTORY).not.toContain("pond-lilypads");
    expect(OUTDOOR_EDIT_INVENTORY).toContain("signpost-arrow");
    expect(OUTDOOR_EDIT_INVENTORY).toContain("shop-easel-sign");
    expect(OUTDOOR_EDIT_CATEGORIES.map((c) => c.label)).toEqual(["전체", "바닥", "경계", "좌석", "생활", "자연"]);
    expect(outdoorInventoryOf("all")).toEqual([...OUTDOOR_EDIT_INVENTORY]);
    const union = OUTDOOR_EDIT_CATEGORIES.filter((c) => c.id !== "all").flatMap((c) => outdoorInventoryOf(c.id));
    expect(new Set(union)).toEqual(new Set(OUTDOOR_EDIT_INVENTORY));
    expect(union).toHaveLength(OUTDOOR_EDIT_INVENTORY.length);
  });

  it("소품 꺼내기·0.5칸 스냅 이동·90도 회전·확정·선택·회수를 처리한다", () => {
    let seq = 0;
    const editor = new VillageOutdoorEditor(data, [], { newId: () => `p-${++seq}` });
    expect(editor.canFinish).toBe(true);
    expect(editor.takeOut("camp-chair", OPEN.x + 0.13, OPEN.z - 0.12)).toBeNull();
    expect(editor.count).toBe(1);
    expect(editor.selectedId).toBe("p-1");
    expect(editor.committed).toHaveLength(0);
    expect(editor.selection?.valid).toBe(true);
    expect(editor.selection!.prop.x).toBe(snapOutdoor(editor.selection!.prop.x));
    expect(editor.selection!.prop.z).toBe(snapOutdoor(editor.selection!.prop.z));

    // 0.5칸 스냅 이동
    editor.moveSelected(OPEN.x + 0.74, OPEN.z + 1.26);
    expect(editor.selection!.prop.x).toBe(OPEN.x + 0.5);
    expect(editor.selection!.prop.z).toBe(OPEN.z + 1.5);

    // 90도 회전(4번 돌리면 0)
    editor.rotateSelected();
    expect(editor.selection!.prop.rotationY).toBeCloseTo(Math.PI / 2, 6);
    editor.rotateSelected();
    expect(editor.selection!.prop.rotationY).toBeCloseTo(Math.PI, 6);
    editor.rotateSelected();
    expect(editor.selection!.prop.rotationY).toBeCloseTo((3 * Math.PI) / 2, 6);
    editor.rotateSelected();
    expect(editor.selection!.prop.rotationY).toBeCloseTo(0, 6);
    expect(snapOutdoorRotation(-Math.PI / 2)).toBeCloseTo((3 * Math.PI) / 2, 6);

    // 확정하면 committed에 들어가고 선택이 풀린다
    expect(editor.confirmSelected()).toBeNull();
    expect(editor.selectedId).toBeNull();
    expect(editor.committed).toHaveLength(1);

    // 점 아래 선택 후 회수
    const picked = editor.selectAt(OPEN.x + 0.5, OPEN.z + 1.5);
    expect(picked).toEqual({ id: "p-1", notice: null });
    expect(editor.removeSelected()).toBe(true);
    expect(editor.count).toBe(0);
    expect(editor.selectedId).toBeNull();
  });

  it("바닥 소품(디딤돌·판자길·포장석) 위에 일반 소품을 올릴 수 있고, 탭하면 위 소품이 먼저 선택된다", () => {
    let seq = 0;
    const editor = new VillageOutdoorEditor(data, [], { newId: () => `f-${++seq}` });
    expect(editor.takeOut("cobble-pad", OPEN.x, OPEN.z)).toBeNull();
    editor.moveSelected(OPEN.x, OPEN.z);
    expect(editor.selection?.valid).toBe(true);
    expect(editor.confirmSelected()).toBeNull();

    // 바닥 소품 위에 의자 올리기 허용
    expect(editor.takeOut("camp-chair", OPEN.x, OPEN.z)).toBeNull();
    editor.moveSelected(OPEN.x, OPEN.z);
    expect(editor.selection?.valid).toBe(true);
    expect(editor.confirmSelected()).toBeNull();

    // 겹친 자리를 탭하면 바닥보다 위에 올린 의자가 먼저 선택된다
    expect(editor.selectAt(OPEN.x, OPEN.z)).toEqual({ id: "f-2", notice: null });
    expect(editor.confirmSelected()).toBeNull();

    // 바닥끼리는 같은 자리에 겹칠 수 없다
    expect(editor.takeOut("stepping-stones", OPEN.x, OPEN.z)).toBeNull();
    editor.moveSelected(OPEN.x, OPEN.z);
    expect(editor.selection?.valid).toBe(false);
    expect(editor.confirmSelected()).toBe("invalid");
    expect(editor.canFinish).toBe(false);
    // 빨간 상태에서는 다른 소품을 꺼낼 수 없다
    expect(editor.takeOut("outdoor-lantern", OPEN.x + 3, OPEN.z)).toBe("red-first");
    expect(editor.removeSelected()).toBe(true);
    expect(editor.canFinish).toBe(true);

    // 차단 소품끼리도 같은 자리에 겹칠 수 없다
    expect(editor.takeOut("outdoor-lantern", OPEN.x + 2, OPEN.z)).toBeNull();
    editor.moveSelected(OPEN.x, OPEN.z);
    expect(editor.selection?.valid).toBe(false);
  });

  it("물·해안선 밖·다리·부두·건물·문 앞·분수·나무·바위·수풀·경사로 위에는 놓을 수 없다", () => {
    const pond = terrain.spec.pond!;
    expect(canPlaceOutdoorProp(data, { part: "camp-chair", x: pond.x, z: pond.z, rotationY: 0 })).toBe(false);
    // 바다(해안선 밖)
    expect(canPlaceOutdoorProp(data, { part: "camp-chair", x: data.bounds.maxX + 5, z: data.layout.boundary.z, rotationY: 0 })).toBe(false);
    // 다리·부두
    const bridge = terrain.spec.bridges[0].rect;
    expect(canPlaceOutdoorProp(data, { part: "camp-chair", x: (bridge[0] + bridge[2]) / 2, z: (bridge[1] + bridge[3]) / 2, rotationY: 0 })).toBe(false);
    if (terrain.spec.pier) {
      const pier = terrain.spec.pier.rect;
      expect(canPlaceOutdoorProp(data, { part: "camp-chair", x: (pier[0] + pier[2]) / 2, z: (pier[1] + pier[3]) / 2, rotationY: 0 })).toBe(false);
    }
    // 건물·문 앞·광장 분수·가로등·벤치·나무·바위·수풀·경사로
    const home = data.buildings.find((b) => b.id === "home")!;
    expect(canPlaceOutdoorProp(data, { part: "camp-chair", x: (home.rect[0] + home.rect[2]) / 2, z: (home.rect[1] + home.rect[3]) / 2, rotationY: 0 })).toBe(false);
    expect(canPlaceOutdoorProp(data, { part: "camp-chair", x: data.places.home.approach[0].x, z: data.places.home.approach[0].z, rotationY: 0 })).toBe(false);
    expect(canPlaceOutdoorProp(data, { part: "camp-chair", x: data.layout.fountain.x, z: data.layout.fountain.z, rotationY: 0 })).toBe(false);
    const [tx, tz] = data.layout.trees[0];
    expect(canPlaceOutdoorProp(data, { part: "camp-chair", x: tx, z: tz, rotationY: 0 })).toBe(false);
    const rock = data.rocks[0];
    expect(canPlaceOutdoorProp(data, { part: "camp-chair", x: rock.x, z: rock.z, rotationY: 0 })).toBe(false);
    const foliage = data.foliage[0];
    expect(canPlaceOutdoorProp(data, { part: "camp-chair", x: foliage.x, z: foliage.z, rotationY: 0 })).toBe(false);
    const incline = terrain.spec.terraces?.inclines[0];
    if (incline) {
      expect(canPlaceOutdoorProp(data, { part: "camp-chair", x: incline.x + 2, z: incline.z + 2, rotationY: 0 })).toBe(false);
    }
    // 연못 수련잎은 플레이어 배치 불가
    expect(canPlaceOutdoorProp(data, { part: "pond-lilypads", x: OPEN.x, z: OPEN.z, rotationY: 0 })).toBe(false);
  });

  it("최대 80개 상한을 지키고, 81번째 꺼내기는 limit을 돌려준다", () => {
    const initial: PlacedOutdoorProp[] = Array.from({ length: VILLAGE_OUTDOOR_MAX_PROPS }, (_, i) => ({
      id: `init-${i}`,
      part: "outdoor-lantern",
      x: OPEN.x + (i % 10) * 1.5,
      z: OPEN.z + Math.floor(i / 10) * 1.5,
      rotationY: 0,
      source: "player"
    }));
    const editor = new VillageOutdoorEditor(data, initial);
    expect(editor.count).toBe(80);
    expect(editor.takeOut("camp-chair", OPEN.x, OPEN.z)).toBe("limit");
    expect(editor.count).toBe(80);
  });

  it("takeOut을 연속으로 불러도 방금 꺼낸 소품과 겹치지 않는 옆 자리를 고른다", () => {
    let seq = 0;
    const editor = new VillageOutdoorEditor(data, [], { newId: () => `n-${++seq}` });
    expect(editor.takeOut("camp-chair", OPEN.x, OPEN.z)).toBeNull();
    const first = editor.selection!.prop;
    expect(editor.selection!.valid).toBe(true);
    // 확정하지 않고 바로 다음 소품을 꺼내도 첫 소품과 겹치지 않는다
    expect(editor.takeOut("camp-chair", first.x, first.z)).toBeNull();
    const second = editor.selection!.prop;
    expect(editor.selection!.valid).toBe(true);
    expect(Math.hypot(second.x - first.x, second.z - first.z)).toBeGreaterThan(0.4);
  });
});

describe("village-outdoor-storage (로컬 저장·로드·검증)", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    await clearVillageOutdoorProps();
  });

  it("주인(계정·게스트)별로 독립 저장·로드하고 빈 목록 저장 시 키를 지운다", async () => {
    const u1Props: PlayerOutdoorProp[] = [
      { id: "a1", part: "camp-chair", x: OPEN.x, z: OPEN.z, rotationY: Math.PI / 2, source: "player" }
    ];
    const guestProps: PlayerOutdoorProp[] = [
      { id: "g1", part: "stone-campfire", x: OPEN.x + 2, z: OPEN.z, rotationY: 0, source: "player" }
    ];
    await saveVillageOutdoorProps("user:101", u1Props);
    await saveVillageOutdoorProps("guest", guestProps);

    expect(await loadVillageOutdoorProps("user:101")).toEqual(u1Props);
    expect(await loadVillageOutdoorProps("guest")).toEqual(guestProps);
    expect(await loadVillageOutdoorProps("user:999")).toEqual([]);

    await saveVillageOutdoorProps("user:101", []);
    expect(await loadVillageOutdoorProps("user:101")).toEqual([]);
    expect(await AsyncStorage.getItem(`${VILLAGE_OUTDOOR_STORAGE_PREFIX}user:101`)).toBeNull();
    expect(await loadVillageOutdoorProps("guest")).toEqual(guestProps);
  });

  it("잘못된 항목·수련잎·중복 id·깨진 JSON·80개 초과분을 안전하게 거른다", async () => {
    const mixed = [
      { id: "ok-1", part: "outdoor-lantern", x: 1.5, z: 2.5, rotationY: 0, source: "player" },
      { id: "ok-1", part: "camp-chair", x: 3, z: 3, rotationY: 0, source: "player" }, // 중복 id
      { id: "bad-lily", part: "pond-lilypads", x: 1, z: 1, rotationY: 0, source: "player" }, // placeableByPlayer: false
      { id: "bad-part", part: "unknown-prop", x: 1, z: 1, rotationY: 0, source: "player" },
      { id: "bad-nan", part: "camp-chair", x: Number.NaN, z: 1, rotationY: 0, source: "player" },
      { id: "bad-far", part: "camp-chair", x: 5000, z: 1, rotationY: 0, source: "player" },
      null
    ];
    expect(sanitizePlayerOutdoorProps(mixed)).toEqual([
      { id: "ok-1", part: "outdoor-lantern", x: 1.5, z: 2.5, rotationY: 0, source: "player" }
    ]);

    const overLimit = Array.from({ length: 95 }, (_, i) => ({
      id: `cap-${i}`, part: "log-stool", x: i, z: 0, rotationY: 0, source: "player"
    }));
    expect(sanitizePlayerOutdoorProps(overLimit)).toHaveLength(VILLAGE_OUTDOOR_MAX_PROPS);

    await AsyncStorage.setItem(`${VILLAGE_OUTDOOR_STORAGE_PREFIX}guest`, "{not-json");
    expect(await loadVillageOutdoorProps("guest")).toEqual([]);
  });
});

describe("플레이어 소품 즉시 연동 (충돌·밤 빛·NPC 활동·3D 프리뷰)", () => {
  it("VillageRoaming.setVillageData가 새로 놓은 의자·화덕·원예대의 좌석·슬롯·충돌을 즉시 반영한다", () => {
    const roaming = new VillageRoaming(data, ["kyle", "hazel"], { random: seededRandom(7) });
    expect(roaming.spots.warm).toHaveLength(0);

    const next = withVillagePlayerProps(data, [
      { id: "live-chair", part: "camp-chair", x: OPEN.x + 0.5, z: OPEN.z + 0.5, rotationY: 0, source: "player" },
      { id: "live-fire", part: "stone-campfire", x: OPEN.x - 2.5, z: OPEN.z + 0.5, rotationY: 0, source: "player" },
      { id: "live-pot", part: "potting-bench", x: OPEN.x + 3.5, z: OPEN.z + 0.5, rotationY: 0, source: "player" }
    ]);
    roaming.setVillageData(next);

    expect(roaming.spots.warm.length).toBeGreaterThanOrEqual(1);
    expect(roamingBenches(next).some((b) => b.part === "camp-chair" && b.x === OPEN.x + 0.5)).toBe(true);
    expect(smartSlots(next).some((s) => s.id === "prop:live-fire" && s.offers.includes("warm"))).toBe(true);
    expect(smartSlots(next).some((s) => s.id === "prop:live-pot" && s.offers.includes("water"))).toBe(true);
    expect(next.size.canTravel!(OPEN.x - 2.5, OPEN.z + 0.5, OPEN.x - 2.5, OPEN.z + 0.5, BODY_RADIUS)).toBe(false);
    expect(next.enrichment!.lights.some((l) => l.kind === "campfire")).toBe(true);

    // 소품을 치우면 즉시 원래대로 돌아간다
    roaming.setVillageData(data);
    expect(roaming.spots.warm).toHaveLength(0);
  });

  it("buildOutdoorPropPreview는 선택 소품을 y + 0.12 띄우고 가능(초록)/불가(빨강) 발자국 색을 바꾼다", () => {
    const propsDir = path.resolve(__dirname, "../../assets/models/village-props");
    const sources = new Map<string, THREE.Object3D>([
      ["camp-chair", parseTerrainKitGlb(path.join(propsDir, "camp-chair.glb"))],
      ["stone-campfire", parseTerrainKitGlb(path.join(propsDir, "stone-campfire.glb"))]
    ]);
    const preview = buildOutdoorPropPreview(sources);
    expect(preview.group.visible).toBe(false);

    preview.setPreview({ part: "camp-chair", x: 10.5, y: 1.0, z: 20.5, rotationY: Math.PI / 2, valid: true });
    expect(preview.group.visible).toBe(true);
    const propHost = preview.group.getObjectByName("village-outdoor-preview-prop")!;
    const ringHost = preview.group.getObjectByName("village-outdoor-preview-ring")!;
    expect(propHost.position.y).toBeCloseTo(1.0 + OUTDOOR_PREVIEW_LIFT, 6);
    expect(propHost.rotation.y).toBeCloseTo(Math.PI / 2, 6);
    const ringMesh = ringHost.getObjectByName("outdoor-ring-camp-chair")!.children[0] as THREE.Mesh;
    expect((ringMesh.material as THREE.MeshBasicMaterial).color.getHex()).toBe(0x2ecc71);

    // 불가 자리(빨강) + 원형 소품 전환
    preview.setPreview({ part: "stone-campfire", x: 11, y: 0, z: 21, rotationY: 0, valid: false });
    expect(propHost.position.y).toBeCloseTo(OUTDOOR_PREVIEW_LIFT, 6);
    const fireRing = ringHost.getObjectByName("outdoor-ring-stone-campfire")!.children[0] as THREE.Mesh;
    expect((fireRing.material as THREE.MeshBasicMaterial).color.getHex()).toBe(0xe74c3c);

    // 선택 해제 시 숨김 및 정리
    preview.setPreview(null);
    expect(preview.group.visible).toBe(false);
    expect(() => preview.dispose()).not.toThrow();
    expect(OUTDOOR_PROP_CATALOG["camp-chair"].placeableByPlayer).toBe(true);
  });
});
