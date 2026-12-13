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
  VillagePocket,
  canPlaceOutdoorProp,
  outdoorEditCategoryOf,
  outdoorInventoryOf,
  pocketFrontSpot,
  snapOutdoor,
  snapOutdoorRotation,
  starterPocket,
  starterPocketCount
} from "@/lib/lobby3d/village-outdoor-edit";
import {
  VILLAGE_OUTDOOR_MAX_PROPS,
  VILLAGE_OUTDOOR_STORAGE_PREFIX,
  clearVillageOutdoorProps,
  loadVillageOutdoorProps,
  loadVillageOutdoorState,
  parseVillageOutdoorState,
  sanitizeOutdoorPocket,
  sanitizePlayerOutdoorProps,
  saveVillageOutdoorState,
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

describe("소지품 목록·분류·처음 개수", () => {
  it("놓을 수 있는 34종(Pack 1~4)이 연못 수련잎을 빼고 들어가며, 7개 분류 칩이 빠짐없이 나눈다", () => {
    expect(OUTDOOR_EDIT_INVENTORY).toHaveLength(34);
    expect(OUTDOOR_EDIT_INVENTORY).not.toContain("pond-lilypads");
    expect(OUTDOOR_EDIT_INVENTORY).toContain("signpost-arrow");
    expect(OUTDOOR_EDIT_INVENTORY).toContain("beach-driftwood-shells");
    expect(OUTDOOR_EDIT_CATEGORIES.map((c) => c.label)).toEqual(["전체", "바닥", "경계", "좌석", "생활", "명소·해변", "자연"]);
    expect(outdoorInventoryOf("all")).toEqual([...OUTDOOR_EDIT_INVENTORY]);
    const union = OUTDOOR_EDIT_CATEGORIES.filter((c) => c.id !== "all").flatMap((c) => outdoorInventoryOf(c.id));
    expect(new Set(union)).toEqual(new Set(OUTDOOR_EDIT_INVENTORY));
    expect(union).toHaveLength(OUTDOOR_EDIT_INVENTORY.length);
    expect(outdoorInventoryOf("landmark")).toEqual([
      "rock-spring-pool", "stone-garden-lantern", "stone-birdbath", "beach-parasol", "pier-bollard-lantern"
    ]);
    expect(outdoorEditCategoryOf("stone-curved-bench")).toBe("seat");
    expect(outdoorEditCategoryOf("beach-lounge-chair")).toBe("seat");
    expect(outdoorEditCategoryOf("beach-rope-fence")).toBe("border");
    expect(outdoorEditCategoryOf("beach-driftwood-shells")).toBe("nature");
  });

  it("처음 소지품은 바닥·경계 6개, 그 밖 3개이고 놓을 수 없는 소품은 0개다", () => {
    const pocket = starterPocket();
    expect(pocket["cobble-pad"]).toBe(6);
    expect(pocket["beach-rope-fence"]).toBe(6);
    expect(pocket["camp-chair"]).toBe(3);
    expect(pocket["rock-spring-pool"]).toBe(3);
    expect(pocket["pond-lilypads"]).toBe(0);
    expect(starterPocketCount("log-stakes")).toBe(6);
    expect(OUTDOOR_EDIT_INVENTORY.every((id) => pocket[id] > 0)).toBe(true);
  });
});

describe("캐릭터 앞자리(pocketFrontSpot)", () => {
  it("heading 쪽으로 0.55 + 반깊이 앞, 0.5칸 격자, 정면이 캐릭터를 보게 직교로 돌린다", () => {
    const x0 = Math.round(OPEN.x), z0 = Math.round(OPEN.z);
    // 북(+Z)을 보면 소품은 +Z 쪽, 소품 정면은 -Z(캐릭터 쪽). 반깊이 hz 0.21 → 0.76 → 1칸
    const north = pocketFrontSpot({ x: x0, z: z0, heading: 0 }, "log-stakes");
    expect(north).toMatchObject({ part: "log-stakes", x: x0, z: z0 + 1 });
    expect(north.rotationY).toBeCloseTo(Math.PI, 6);
    // ↻ 한 번: 캐릭터 쪽 깊이는 hx 0.825 → 1.375 → 1.5칸
    const turned = pocketFrontSpot({ x: x0, z: z0, heading: 0 }, "log-stakes", 1);
    expect(turned.z).toBe(z0 + 1.5);
    expect(turned.rotationY).toBeCloseTo((3 * Math.PI) / 2, 6);
    // 동(+X)을 보면 +X 쪽
    const east = pocketFrontSpot({ x: x0, z: z0, heading: Math.PI / 2 }, "log-stakes");
    expect(east.x).toBe(x0 + 1);
    expect(east.z).toBe(z0);
    expect(east.rotationY).toBeCloseTo((3 * Math.PI) / 2, 6);
    // 비스듬한 heading도 직교로 붙고 격자에 맞는다
    const slant = pocketFrontSpot({ x: x0 + 0.2, z: z0 - 0.1, heading: 0.3 }, "camp-chair");
    expect(slant.x).toBe(snapOutdoor(slant.x));
    expect(slant.z).toBe(snapOutdoor(slant.z));
    expect(slant.rotationY).toBeCloseTo(Math.PI, 6);
  });
});

describe("VillagePocket (꺼내 놓기·돌리기·줍기)", () => {
  const actor = () => ({ x: Math.round(OPEN.x), z: Math.round(OPEN.z) - 2, heading: 0 });

  it("앞자리에 놓으면 개수가 1 줄고, 돌리고, 주우면 1 늘어난다", () => {
    let seq = 0;
    const pocket = new VillagePocket(data, { placed: [] }, { newId: () => `p-${++seq}` });
    expect(pocket.countOf("camp-chair")).toBe(3);
    const { spot, valid } = pocket.front(actor(), "camp-chair");
    expect(valid).toBe(true);
    const placed = pocket.place(spot);
    expect(placed.notice).toBeNull();
    expect(placed.prop).toMatchObject({ id: "p-1", part: "camp-chair", x: spot.x, z: spot.z, source: "player" });
    expect(pocket.countOf("camp-chair")).toBe(2);
    expect(pocket.placed).toHaveLength(1);
    expect(pocket.propAt(spot.x, spot.z)?.id).toBe("p-1");

    expect(pocket.rotate("p-1")).toBeNull();
    expect(pocket.find("p-1")!.rotationY).toBeCloseTo(snapOutdoorRotation(spot.rotationY + Math.PI / 2), 6);
    expect(snapOutdoorRotation(-Math.PI / 2)).toBeCloseTo((3 * Math.PI) / 2, 6);

    expect(pocket.pickUp("p-1")).toBeNull();
    expect(pocket.placed).toHaveLength(0);
    expect(pocket.countOf("camp-chair")).toBe(3);
  });

  it("남은 개수가 없거나 놓을 수 없는 자리면 놓지 않고 개수도 그대로다", () => {
    const pocket = new VillagePocket(data, { placed: [], pocket: { "camp-chair": 0 } });
    const { spot } = pocket.front(actor(), "camp-chair");
    expect(pocket.place(spot).notice).toBe("empty");
    const pond = terrain.spec.pond!;
    const wet = { part: "outdoor-lantern" as const, x: pond.x, z: pond.z, rotationY: 0 };
    expect(pocket.canPlace(wet)).toBe(false);
    expect(pocket.place(wet).notice).toBe("invalid");
    expect(pocket.countOf("outdoor-lantern")).toBe(3);
    expect(pocket.placed).toHaveLength(0);
    expect(pocket.rotate("없는-id")).toBe("invalid");
    expect(pocket.pickUp("없는-id")).toBe("invalid");
  });

  it("바닥 소품 위에 일반 소품을 올리고, 누르면 위 소품이 먼저 잡히며, 바닥은 위 소품부터 주워야 한다", () => {
    let seq = 0;
    const pocket = new VillagePocket(data, { placed: [] }, { newId: () => `f-${++seq}` });
    expect(pocket.place({ part: "cobble-pad", x: OPEN.x, z: OPEN.z, rotationY: 0 }).notice).toBeNull();
    expect(pocket.place({ part: "camp-chair", x: OPEN.x, z: OPEN.z, rotationY: 0 }).notice).toBeNull();
    expect(pocket.propAt(OPEN.x, OPEN.z)?.id).toBe("f-2");
    expect(pocket.propAt(OPEN.x + 0.8, OPEN.z + 0.8)?.id).toBe("f-1");
    expect(pocket.hasPropOnTop("f-1")).toBe(true);
    expect(pocket.pickUp("f-1")).toBe("stacked");
    expect(pocket.countOf("cobble-pad")).toBe(5);
    // 바닥끼리·막는 소품끼리는 겹칠 수 없다
    expect(pocket.place({ part: "stepping-stones", x: OPEN.x, z: OPEN.z, rotationY: 0 }).notice).toBe("invalid");
    expect(pocket.place({ part: "outdoor-lantern", x: OPEN.x, z: OPEN.z, rotationY: 0 }).notice).toBe("invalid");
    // 위 소품을 주우면 바닥도 주울 수 있다
    expect(pocket.pickUp("f-2")).toBeNull();
    expect(pocket.pickUp("f-1")).toBeNull();
    expect(pocket.countOf("cobble-pad")).toBe(6);
    expect(pocket.countOf("camp-chair")).toBe(3);
  });

  it("돌린 자리에 놓을 수 없으면 돌리지 않는다", () => {
    let seq = 0;
    const pocket = new VillagePocket(data, { placed: [] }, { newId: () => `r-${++seq}` });
    // 긴 말뚝 옆에 등불을 붙여 두면 90° 돌릴 때 등불과 겹친다
    expect(pocket.place({ part: "log-stakes", x: OPEN.x, z: OPEN.z, rotationY: 0 }).notice).toBeNull();
    expect(pocket.place({ part: "outdoor-lantern", x: OPEN.x, z: OPEN.z + 1, rotationY: 0 }).notice).toBeNull();
    expect(pocket.rotate("r-1")).toBe("invalid");
    expect(pocket.find("r-1")!.rotationY).toBe(0);
  });

  it("소품 앞에 설 자리는 정면이 먼저이고, 막혀 있으면 옆·뒤 가운데 걸을 수 있는 자리다", () => {
    const pocket = new VillagePocket(data, { placed: [{ id: "a", part: "camp-chair", x: OPEN.x, z: OPEN.z, rotationY: 0, source: "player" as const }] });
    const front = pocket.approachSpot("a", () => true)!;
    expect(front.x).toBeCloseTo(OPEN.x, 6);
    expect(front.z).toBeCloseTo(OPEN.z + 0.43 + 0.6, 6);
    const back = pocket.approachSpot("a", (_x, z) => z < OPEN.z - 0.5)!;
    expect(back.z).toBeCloseTo(OPEN.z - 1.03, 6);
    expect(pocket.approachSpot("a", () => false)).toBeNull();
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

  it("마을 소품 80개 상한을 지키고, 81번째는 limit을 돌려준다", () => {
    const initial: PlacedOutdoorProp[] = Array.from({ length: VILLAGE_OUTDOOR_MAX_PROPS }, (_, i) => ({
      id: `init-${i}`,
      part: "outdoor-lantern",
      x: OPEN.x + (i % 10) * 1.5,
      z: OPEN.z + Math.floor(i / 10) * 1.5,
      rotationY: 0,
      source: "player"
    }));
    const pocket = new VillagePocket(data, { placed: initial });
    expect(pocket.count).toBe(80);
    expect(pocket.place({ part: "camp-chair", x: OPEN.x, z: OPEN.z - 4, rotationY: 0 }).notice).toBe("limit");
    expect(pocket.count).toBe(80);
  });
});

describe("village-outdoor-storage (소지품·놓인 소품 저장·옛 꼴 옮기기)", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    await clearVillageOutdoorProps();
  });

  it("주인(계정·게스트)별로 놓인 소품과 소지품 개수를 따로 저장·복원한다", async () => {
    const u1Props: PlayerOutdoorProp[] = [
      { id: "a1", part: "camp-chair", x: OPEN.x, z: OPEN.z, rotationY: Math.PI / 2, source: "player" }
    ];
    await saveVillageOutdoorState("user:101", { placed: u1Props, pocket: { ...starterPocket(), "camp-chair": 2 } });
    await saveVillageOutdoorState("guest", { placed: [], pocket: { ...starterPocket(), "cobble-pad": 1 } });

    const u1 = await loadVillageOutdoorState("user:101");
    expect(u1.placed).toEqual(u1Props);
    expect(u1.pocket["camp-chair"]).toBe(2);
    expect(u1.pocket["cobble-pad"]).toBe(6);
    expect(await loadVillageOutdoorProps("user:101")).toEqual(u1Props);
    const guest = await loadVillageOutdoorState("guest");
    expect(guest.placed).toEqual([]);
    expect(guest.pocket["cobble-pad"]).toBe(1);
    // 저장이 없으면 처음 소지품
    expect(await loadVillageOutdoorState("user:999")).toEqual({ placed: [], pocket: starterPocket() });
    const raw = JSON.parse((await AsyncStorage.getItem(`${VILLAGE_OUTDOOR_STORAGE_PREFIX}user:101`))!);
    expect(raw.v).toBe(2);

    await clearVillageOutdoorProps("user:101");
    expect(await AsyncStorage.getItem(`${VILLAGE_OUTDOOR_STORAGE_PREFIX}user:101`)).toBeNull();
    expect((await loadVillageOutdoorState("guest")).pocket["cobble-pad"]).toBe(1);
  });

  it("옛 꼴(놓인 소품 배열)은 처음 개수에서 놓인 만큼 빼서(0 아래로 안 감) 옮긴다", async () => {
    const legacy = [
      { id: "l1", part: "camp-chair", x: 1, z: 1, rotationY: 0, source: "player" },
      { id: "l2", part: "camp-chair", x: 3, z: 1, rotationY: 0, source: "player" },
      { id: "l3", part: "cobble-pad", x: 5, z: 1, rotationY: 0, source: "player" },
      ...Array.from({ length: 5 }, (_, i) => ({ id: `t${i}`, part: "outdoor-lantern", x: 10 + i * 2, z: 5, rotationY: 0, source: "player" }))
    ];
    await AsyncStorage.setItem(`${VILLAGE_OUTDOOR_STORAGE_PREFIX}guest`, JSON.stringify(legacy));
    const state = await loadVillageOutdoorState("guest");
    expect(state.placed).toHaveLength(8);
    expect(state.pocket["camp-chair"]).toBe(1);
    expect(state.pocket["cobble-pad"]).toBe(5);
    expect(state.pocket["outdoor-lantern"]).toBe(0);
    expect(state.pocket["stone-birdbath"]).toBe(3);
  });

  it("깨진 JSON·빠진 품목·음수·큰 수·놓을 수 없는 소품 개수를 안전하게 고친다", async () => {
    await AsyncStorage.setItem(`${VILLAGE_OUTDOOR_STORAGE_PREFIX}guest`, "{not-json");
    expect(await loadVillageOutdoorState("guest")).toEqual({ placed: [], pocket: starterPocket() });

    const parsed = parseVillageOutdoorState({
      v: 2,
      placed: [{ id: "x", part: "camp-chair", x: 1, z: 1, rotationY: 0, source: "player" }],
      pocket: { "camp-chair": -4, "cobble-pad": 1000, "pond-lilypads": 7, "stone-birdbath": 2.7, "unknown": 5 }
    });
    expect(parsed.placed).toHaveLength(1);
    expect(parsed.pocket["camp-chair"]).toBe(0);
    expect(parsed.pocket["cobble-pad"]).toBe(99);
    expect(parsed.pocket["pond-lilypads"]).toBe(0);
    expect(parsed.pocket["stone-birdbath"]).toBe(2);
    expect(parsed.pocket["outdoor-lantern"]).toBe(3);
    expect("unknown" in parsed.pocket).toBe(false);
    // pocket이 없으면 놓인 만큼 뺀 처음 개수
    expect(parseVillageOutdoorState({ placed: [{ id: "y", part: "camp-chair", x: 1, z: 1, rotationY: 0 }] }).pocket["camp-chair"]).toBe(2);
    expect(sanitizeOutdoorPocket(null)).toEqual(starterPocket());
  });

  it("잘못된 항목·수련잎·중복 id·80개 초과분을 거른다", () => {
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
