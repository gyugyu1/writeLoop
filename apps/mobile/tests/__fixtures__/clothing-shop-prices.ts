export const CLOTHING_SHOP_PRICES: Record<string, number> = {
  "wear-top-kiln-jacket": 110,
  "wear-bottom-sage-cargo": 80,
  "wear-hat-breakwater-bucket": 70,
  "wear-top-tide-sailor": 100,
  "wear-bottom-jetty-denim": 80,
  "shoesWhite": 90,
  "capOrange": 60,
  "capBlue": 60,
  "mufflerRed": 90,
  "wear-top-field-blouse": 120,
  "wear-bottom-field-trousers": 100,
  "wear-shoe-combat-boot": 110,
  "wear-top-quilted-liner": 110,
  "wear-hat-peddler-straw": 80,
  "wear-hat-bramble-beret": 70,
  "necklaceGold": 110,
  "wear-face-honey-panto": 80,
  "backpackRed": 120,
  "shoesBrown": 90,
  "wear-hat-field-cap": 70,
  "tshirtOrange": 80,
  "shortsNavy": 70
};

export const DISPLAY_WEARABLE_IDS = Object.keys(CLOTHING_SHOP_PRICES).filter((id) => id.startsWith("wear-"));
