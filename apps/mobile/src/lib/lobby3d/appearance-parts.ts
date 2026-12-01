export const APPEARANCE_PART_SLOTS = ["hair", "eyes", "nose"] as const;
export type AppearancePartSlot = (typeof APPEARANCE_PART_SLOTS)[number];

export interface AppearancePart {
  slot: AppearancePartSlot;
  id: string;
  model: () => string;
  underHat?: () => string;
}

// Metro는 번들 자산마다 정적 require 경로가 필요하다.
/* eslint-disable @typescript-eslint/no-require-imports */
export const APPEARANCE_PARTS: readonly AppearancePart[] = [
  {
    slot: "hair",
    id: "buzz-cut",
    model: () => require("../../../assets/models/appearance/hair/buzz-cut.glb") as string,
    underHat: () => require("../../../assets/models/appearance/hair/buzz-cut-under-hat.glb") as string
  },
  {
    slot: "hair",
    id: "side-part",
    model: () => require("../../../assets/models/appearance/hair/side-part.glb") as string,
    underHat: () => require("../../../assets/models/appearance/hair/side-part-under-hat.glb") as string
  },
  {
    slot: "hair",
    id: "soft-fringe",
    model: () => require("../../../assets/models/appearance/hair/soft-fringe.glb") as string,
    underHat: () => require("../../../assets/models/appearance/hair/soft-fringe-under-hat.glb") as string
  },
  {
    slot: "hair",
    id: "spiky-crop",
    model: () => require("../../../assets/models/appearance/hair/spiky-crop.glb") as string,
    underHat: () => require("../../../assets/models/appearance/hair/spiky-crop-under-hat.glb") as string
  },
  {
    slot: "hair",
    id: "bob",
    model: () => require("../../../assets/models/appearance/hair/bob.glb") as string,
    underHat: () => require("../../../assets/models/appearance/hair/bob-under-hat.glb") as string
  },
  {
    slot: "hair",
    id: "long-straight",
    model: () => require("../../../assets/models/appearance/hair/long-straight.glb") as string,
    underHat: () => require("../../../assets/models/appearance/hair/long-straight-under-hat.glb") as string
  },
  {
    slot: "hair",
    id: "ponytail",
    model: () => require("../../../assets/models/appearance/hair/ponytail.glb") as string,
    underHat: () => require("../../../assets/models/appearance/hair/ponytail-under-hat.glb") as string
  },
  {
    slot: "hair",
    id: "twin-tails",
    model: () => require("../../../assets/models/appearance/hair/twin-tails.glb") as string,
    underHat: () => require("../../../assets/models/appearance/hair/twin-tails-under-hat.glb") as string
  },
  {
    slot: "hair",
    id: "quiff",
    model: () => require("../../../assets/models/appearance/hair/quiff.glb") as string,
    underHat: () => require("../../../assets/models/appearance/hair/quiff-under-hat.glb") as string
  },
  {
    slot: "hair",
    id: "curl-cloud",
    model: () => require("../../../assets/models/appearance/hair/curl-cloud.glb") as string,
    underHat: () => require("../../../assets/models/appearance/hair/curl-cloud-under-hat.glb") as string
  },
  {
    slot: "hair",
    id: "wolf-cut",
    model: () => require("../../../assets/models/appearance/hair/wolf-cut.glb") as string,
    underHat: () => require("../../../assets/models/appearance/hair/wolf-cut-under-hat.glb") as string
  },
  {
    slot: "hair",
    id: "double-buns",
    model: () => require("../../../assets/models/appearance/hair/double-buns.glb") as string,
    underHat: () => require("../../../assets/models/appearance/hair/double-buns-under-hat.glb") as string
  },
  {
    slot: "hair",
    id: "wave-long",
    model: () => require("../../../assets/models/appearance/hair/wave-long.glb") as string,
    underHat: () => require("../../../assets/models/appearance/hair/wave-long-under-hat.glb") as string
  },
  {
    slot: "hair",
    id: "twin-braids",
    model: () => require("../../../assets/models/appearance/hair/twin-braids.glb") as string,
    underHat: () => require("../../../assets/models/appearance/hair/twin-braids-under-hat.glb") as string
  },
  { slot: "eyes", id: "button", model: () => require("../../../assets/models/appearance/eyes/button.glb") as string },
  { slot: "eyes", id: "sharp", model: () => require("../../../assets/models/appearance/eyes/sharp.glb") as string },
  { slot: "eyes", id: "relaxed", model: () => require("../../../assets/models/appearance/eyes/relaxed.glb") as string },
  { slot: "eyes", id: "happy-arc", model: () => require("../../../assets/models/appearance/eyes/happy-arc.glb") as string },
  { slot: "eyes", id: "round-lash", model: () => require("../../../assets/models/appearance/eyes/round-lash.glb") as string },
  { slot: "eyes", id: "sweet-lash", model: () => require("../../../assets/models/appearance/eyes/sweet-lash.glb") as string },
  { slot: "eyes", id: "cat-lash", model: () => require("../../../assets/models/appearance/eyes/cat-lash.glb") as string },
  { slot: "eyes", id: "droopy-lash", model: () => require("../../../assets/models/appearance/eyes/droopy-lash.glb") as string },
  { slot: "eyes", id: "starry", model: () => require("../../../assets/models/appearance/eyes/starry.glb") as string },
  { slot: "eyes", id: "sleepy", model: () => require("../../../assets/models/appearance/eyes/sleepy.glb") as string },
  { slot: "eyes", id: "sparkle-boy", model: () => require("../../../assets/models/appearance/eyes/sparkle-boy.glb") as string },
  { slot: "eyes", id: "wink-charm", model: () => require("../../../assets/models/appearance/eyes/wink-charm.glb") as string },
  { slot: "nose", id: "triangle", model: () => require("../../../assets/models/appearance/nose/triangle.glb") as string },
  { slot: "nose", id: "round", model: () => require("../../../assets/models/appearance/nose/round.glb") as string },
  { slot: "nose", id: "small-button", model: () => require("../../../assets/models/appearance/nose/small-button.glb") as string },
  { slot: "nose", id: "square", model: () => require("../../../assets/models/appearance/nose/square.glb") as string }
];
/* eslint-enable @typescript-eslint/no-require-imports */
