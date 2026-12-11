/**
 * 아이템 목록(서버 GET /api/catalog, 원본은 백엔드 catalog/items.json)의 옷·가구 id → 이웃·점원이 영어 대사에 넣는 이름.
 * 아이템 목록에는 영어 이름 칸이 없어서 앱이 목록의 id마다 하나씩 둔다. 목록에 옷·가구를 더하면 여기도 더한다
 * (tests/lib/item-names-en.test.ts가 목록의 모든 옷·가구에 이름이 있는지 확인한다). 외모(appearance)는 대사에 넣지 않는다.
 *
 * 이름에는 단수(bed)도 복수(goggles, navy shorts, brown sneakers, books)도 있다. 그래서 대사 틀은 이름 뒤에 is/are/has/gives처럼
 * 수에 따라 달라지는 동사를 붙이지 않는 것만 쓴다(I love your {name}!, Seeing your {name} gives me…).
 */
export const ITEM_NAMES_EN: Readonly<Record<string, string>> = {
  // 기본 옷
  capOrange: "orange cap", capBlue: "blue cap", capGreen: "green cap",
  tshirtOrange: "orange T-shirt", tshirtWhite: "white T-shirt", tshirtYellow: "yellow T-shirt",
  shortsNavy: "navy shorts", shortsBrown: "brown shorts", shortsRed: "red shorts",
  shoesBrown: "brown sneakers", shoesRed: "red sneakers", shoesWhite: "white sneakers",
  goggles: "goggles", sunglassesBlack: "black sunglasses", backpackRed: "red backpack",
  mufflerRed: "red scarf", necklaceGold: "gold necklace", vestGreen: "green vest",
  // 옷집 의상
  "wear-hat-breakwater-bucket": "marine bucket hat", "wear-hat-bramble-beret": "berry beret", "wear-hat-field-cap": "field cap",
  "wear-hat-peddler-straw": "straw peddler hat", "wear-hat-newsboy-walnut": "walnut newsboy cap", "wear-hat-pawprint-cap": "paw print cap",
  "wear-face-honey-panto": "honey panto sunglasses",
  "wear-top-tide-sailor": "striped sailor knit", "wear-top-kiln-jacket": "coral work jacket", "wear-top-quilted-liner": "quilted liner jacket",
  "wear-top-field-blouse": "camo field shirt", "wear-top-henley-oatmeal": "oatmeal henley tee",
  "wear-bottom-sage-cargo": "sage cargo shorts", "wear-bottom-jetty-denim": "indigo denim shorts",
  "wear-bottom-field-trousers": "cargo field trousers", "wear-bottom-chino-graphite": "graphite chino shorts",
  "wear-shoe-combat-boot": "lace-up combat boots", "wear-shoe-strap-sneaker": "ivory strap sneakers",
  // 기본 가구(고정 가구 포함)
  wardrobe: "wardrobe", rug: "rug", lamp: "desk lamp", bed: "bed", nightstand: "nightstand",
  floorLamp: "floor lamp", plant: "plant", smallPlant: "little plant", books: "books", frame: "picture frame",
  desk: "diary desk", bookcase: "bookcase", board: "question board", window: "window", armchair: "armchair",
  // 가구점 가구
  catPostDesk: "cat letter desk", stargazerBed: "stargazer bed", rainbootPlanter: "rain boot planter",
  walnutBed: "walnut bed", grandmasFloorBedding: "floor bedding", cloudDesk: "cloud desk"
};

/** 그 아이템의 영어 이름. 모르는 id(목록에 새로 든 것 등)면 null이고, 부르는 쪽은 그 아이템을 대사에서 건너뛴다. */
export function itemNameEn(id: string): string | null {
  return Object.prototype.hasOwnProperty.call(ITEM_NAMES_EN, id) ? ITEM_NAMES_EN[id] : null;
}
