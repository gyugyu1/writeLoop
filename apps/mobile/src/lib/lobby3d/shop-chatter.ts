import { StoryletHistory } from "../storylet-selector";
import { DEFAULT_APPEARANCE, type AppearanceValue } from "./appearance";
import type { ShopFamiliarityTier } from "./shop-familiarity";
import { villageShopChatterPool } from "../village-dialogue-pack";
import type { NpcRelationshipTone } from "../types";

// 마을 상점 NPC 다섯(가구점 아서, 옷집 클로이, 미용실 레오, 메이크업 숍 셀린, 인테리어 공방 브루노)이 가게에 들어오거나 가까이 갈 때 하는 영어+한국어 한마디.
// 눈에 보이는 것(마을 날씨, 입은 옷과 방 가구의 이름, 외모, 입은 칸 수·가구 수)과 폰 시각만 읽는다. 서버 요청도 LLM 호출도 없고 그리기에도 부담이 없다.
// NPC는 플레이어와 지내며 서서히 알아 가는 이웃이다: 학습 통계·연속 일수·오늘 쓰기 완료 여부 같은 앱 기록은 알지도 말하지도 않는다(2026-12-05 사용자 결정).
// 상태를 모르면(null) 그 말은 건너뛰고, 아무것도 모르면 NPC마다 정해 둔 기본 인사로 돌아간다.
// 같은 가게에 자주 들를수록 호칭·인사·말투가 한결 가까워진다(1 첫 만남 → 2 종종 들르는 손님 → 3 친숙한 단골). 몇 번째인지 같은 숫자는 말하지 않는다.
// 상점 NPC 다섯은 동물의 숲 상점 주인처럼 한국어를 부드러운 해요체로 말한다(2026-12-06 실기기 QA. 마을 이웃 다섯의 반말과 다르다). 단골이 돼도 존댓말은 그대로 두고 호칭·인사만 가까워진다.

export type ShopNpcId = "arthur" | "chloe" | "leo" | "celine" | "bruno";
export type ShopDayTime = "morning" | "afternoon" | "evening" | "night";

export type ShopWeather = "clear" | "cloudy" | "rain" | "snow";

export interface ShopLine {
  en: string;
  ko: string;
}

/** 대사에서 콕 집어 말할 아이템 이름: 영어 말에 넣는 이름과 한국어 말에 넣는 이름(화면 이름). */
export interface ShopItemName {
  en: string;
  ko: string;
}

/** 말을 고를 때 보는 앱 상태. 모르는 값은 null(불러오기 전·손님·실패)이다. */
export interface ShopChatterState {
  /** 폰의 지금 시(0~23) */
  hour: number | null;
  /** 지금 마을 날씨(맑음·흐림·비·눈). 모르면 null이라 날씨 말을 건너뛴다 */
  weather: ShopWeather | null;
  /** 지금 입은 칸 수(모자·상의·하의·신발·얼굴·등·소품) */
  wornCount: number | null;
  /** 지금 입은 옷의 이름들(영어 이름을 아는 것만, 부위 순서). 모르거나 하나도 없으면 null이라 이름을 집는 말을 건너뛴다 */
  wornItemNames: ShopItemName[] | null;
  /** 지금 외모(머리·눈·코·입·피부·머리색). null이면 모르는 것으로 보고 외모 말을 건너뛴다. 정하지 않은 사람은 부르는 쪽이 DEFAULT_APPEARANCE로 채워 넘긴다 */
  appearance: AppearanceValue | null;
  /** 방에 놓인 가구 수(고정 가구 포함) */
  furnitureCount: number | null;
  /** 방에 둔 가구의 이름들(종류마다 한 번, 영어 이름을 알고 치울 수 있는 것만). 모르거나 하나도 없으면 null */
  furnitureNames: ShopItemName[] | null;
}

/** 아무 상태도 모를 때 쓰는 빈 상태. */
export const UNKNOWN_SHOP_CHATTER: ShopChatterState = {
  hour: null, weather: null, wornCount: null, wornItemNames: null,
  appearance: null, furnitureCount: null, furnitureNames: null
};

/**
 * 앱이 아는 옷·가구의 영어 이름(id → 영어 말에 넣는 이름). 영어 이름을 모르는 아이템(서버 목록에만 새로 든 것 등)은 말에서 집지 않고 건너뛴다.
 * 이름에는 단수(bed)도 복수(goggles, navy shorts, brown sneakers, books)도 있다. 그래서 말 틀은 이름 뒤에 is/are/has/gives처럼
 * 수에 따라 달라지는 동사를 붙이지 않는 것만 쓴다(I love your {name}!, Seeing your {name} gives me…).
 */
const ITEM_NAMES_EN: Readonly<Record<string, string>> = {
  capOrange: "orange cap", capBlue: "blue cap", capGreen: "green cap",
  tshirtOrange: "orange T-shirt", tshirtWhite: "white T-shirt", tshirtYellow: "yellow T-shirt",
  shortsNavy: "navy shorts", shortsBrown: "brown shorts", shortsRed: "red shorts",
  shoesBrown: "brown sneakers", shoesRed: "red sneakers", shoesWhite: "white sneakers",
  goggles: "goggles", sunglassesBlack: "black sunglasses", backpackRed: "red backpack",
  mufflerRed: "red scarf", necklaceGold: "gold necklace",
  wardrobe: "wardrobe", rug: "rug", lamp: "desk lamp", bed: "bed", nightstand: "nightstand",
  floorLamp: "floor lamp", plant: "plant", smallPlant: "little plant", books: "books", frame: "picture frame"
};

/** 말에서 집을 수 있는 아이템 이름(영어 이름을 알아야 한다). 모르는 아이템이거나 한국어 이름이 비면 null. */
export function shopItemName(id: string, ko: string | null | undefined): ShopItemName | null {
  const en = Object.prototype.hasOwnProperty.call(ITEM_NAMES_EN, id) ? ITEM_NAMES_EN[id] : undefined;
  const name = ko?.trim();
  return en && name ? { en, ko: name } : null;
}

const NAMES: Record<ShopNpcId, string> = { arthur: "아서", chloe: "클로이", leo: "레오", celine: "셀린", bruno: "브루노" };

export function shopNpcName(npc: ShopNpcId): string {
  return NAMES[npc];
}

/** 구역(영역 이름)의 가게 NPC. 가게가 아니면 null. */
export function shopNpcOf(area: string): ShopNpcId | null {
  if (area === "shop") return "arthur";
  if (area === "clothing1") return "chloe";
  if (area === "hairSalon") return "leo";
  if (area === "makeupShop") return "celine";
  if (area === "interiorShop") return "bruno";
  return null;
}

/** 말풍선 글: 영어 한 줄, 줄바꿈, 한국어 한 줄. */
export function formatShopLine(line: ShopLine): string {
  return `${line.en}\n${line.ko}`;
}

export function shopDayTime(hour: number): ShopDayTime {
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 21) return "evening";
  return "night";
}

const line = (en: string, ko: string): ShopLine => ({ en, ko });

interface ShopSlot {
  key: string;
  variants: readonly ShopLine[];
  index: number;
}

function packedSlot(npc: ShopNpcId, key: string, fallback: ShopLine, index: number): ShopSlot {
  const pool = villageShopChatterPool(npc, key);
  return { key, variants: pool.length ? pool : [fallback], index };
}

/** 아무것도 모를 때의 기본 인사. */
const DEFAULT_LINES: Record<ShopNpcId, ShopLine> = {
  arthur: line("Welcome! Take your time and look around.", "어서 오세요! 천천히 둘러보세요."),
  chloe: line("Welcome! Feel free to try anything on.", "어서 오세요! 마음껏 입어 보세요."),
  leo: line("Welcome! Take a seat. What style today?", "어서 오세요! 앉으세요. 오늘은 어떤 스타일로 할까요?"),
  celine: line("Welcome! Let's find a look you love.", "어서 오세요! 마음에 드는 모습을 같이 찾아봐요."),
  bruno: line("Welcome, welcome! Tell me about your dream house.", "어서 오세요, 어서 오세요! 꿈꾸는 집 얘기 좀 들려주세요.")
};

/** 단골이 된 뒤의 인사(2단계·3단계). 1단계는 DEFAULT_LINES. */
const FAMILIAR_GREETINGS: Record<Exclude<ShopFamiliarityTier, 1>, Record<ShopNpcId, ShopLine>> = {
  2: {
    arthur: line("Oh, you're back! Come in, make yourself at home.", "오, 또 오셨네요! 들어오세요, 편하게 계세요."),
    chloe: line("Back again! I picked out a few things I thought you'd like.", "또 오셨네요! 손님 취향일 만한 걸 몇 개 골라 뒀어요."),
    leo: line("Hey, welcome back! Take a seat, I'll warm up the chair.", "어서 오세요, 또 오셨네요! 앉으세요, 의자 데워 놨어요."),
    celine: line("Welcome back! Come, let me show you a new shade.", "어서 오세요, 또 오셨네요! 새로 나온 색 보여 드릴게요."),
    bruno: line("Ha, you're back! Got new plans for your place?", "하하, 또 오셨네요! 집에 새로 해 보고 싶은 게 생겼어요?")
  },
  3: {
    arthur: line("There you are! Your favorite corner's all ready.", "오셨군요! 좋아하시는 자리 비워 뒀어요."),
    chloe: line("My favorite customer! Your fitting room is free.", "우리 단골손님 오셨네요! 피팅룸 비어 있어요."),
    leo: line("Look who's here! Your chair's waiting, as always.", "누가 오셨나 했더니 단골손님이네요! 의자가 늘 그대로 기다리고 있어요."),
    celine: line("Oh, there you are! I was hoping you'd stop by.", "아, 오셨네요! 들러 주시길 기다렸어요."),
    bruno: line("My favorite client! The drafting table's all yours.", "우리 단골손님이 오셨네요! 설계대는 마음껏 쓰세요.")
  }
};

const TIME_LINES: Record<ShopNpcId, Record<ShopDayTime, ShopLine>> = {
  arthur: {
    morning: line("Good morning! The sofas are extra fluffy today.", "좋은 아침이에요! 오늘은 소파가 유난히 폭신해요."),
    afternoon: line("Good afternoon! Perfect time to pick a new chair.", "좋은 오후예요! 새 의자 고르기 딱 좋은 때죠."),
    evening: line("Good evening! A lamp makes any room feel warm.", "좋은 저녁이에요! 조명 하나면 방이 따뜻해져요."),
    night: line("Working late? A cozy bed helps you rest well.", "늦게까지 일하시네요? 아늑한 침대가 푹 쉬게 해 줄 거예요.")
  },
  chloe: {
    morning: line("Good morning! Pick your outfit for the day.", "좋은 아침이에요! 오늘 입을 옷을 골라 보세요."),
    afternoon: line("Good afternoon! Sunny days need bright colors.", "좋은 오후예요! 맑은 날엔 밝은 색이 어울려요."),
    evening: line("Good evening! Dressing up for tonight?", "좋은 저녁이에요! 오늘 밤 멋 내고 나가시려고요?"),
    night: line("Still shopping at night? I love your energy!", "밤에도 쇼핑하시네요? 그 열정 마음에 들어요!")
  },
  leo: {
    morning: line("Fresh morning! Let's make your hair perfect.", "상쾌한 아침이에요! 머리를 완벽하게 만들어 봐요."),
    afternoon: line("Good afternoon! The light is great for new hair.", "좋은 오후예요! 새 머리 하기 좋은 빛이네요."),
    evening: line("Going out tonight? Let's style your hair!", "오늘 밤 외출하세요? 머리 멋지게 만져 드릴게요!"),
    night: line("A night visit? Good hair never sleeps.", "밤 손님이시네요? 멋진 머리는 잠들지 않죠.")
  },
  celine: {
    morning: line("Morning glow! A little color brightens your day.", "아침부터 화사하네요! 색 하나로 하루가 환해져요."),
    afternoon: line("Good afternoon! Soft colors look lovely now.", "좋은 오후예요! 지금은 부드러운 색이 예뻐요."),
    evening: line("Evening look? Bold lips are perfect tonight.", "저녁 화장이세요? 오늘 밤엔 진한 립이 딱이에요."),
    night: line("Late night glam? Let's make you sparkle.", "밤의 화려한 변신이요? 반짝이게 해 드릴게요.")
  },
  bruno: {
    morning: line("Morning! Fresh wood smells best at sunrise.", "좋은 아침이에요! 해 뜰 때 나무 냄새가 제일 좋아요."),
    afternoon: line("Good afternoon! Perfect light to pick wallpaper.", "좋은 오후예요! 벽지 고르기 딱 좋은 빛이에요."),
    evening: line("Evening already? Warm floors make cozy nights.", "벌써 저녁이네요? 따뜻한 바닥이면 밤이 아늑해져요."),
    night: line("A late visit? A good house keeps you safe and warm.", "밤 손님이시네요? 좋은 집은 든든하고 따뜻하죠.")
  }
};

/** 단골이 된 뒤의 시간대 인사(2단계·3단계). 1단계는 TIME_LINES. */
const FAMILIAR_TIME_LINES: Record<Exclude<ShopFamiliarityTier, 1>, Record<ShopNpcId, Record<ShopDayTime, ShopLine>>> = {
  2: {
    arthur: {
      morning: line("Morning again! Fresh coffee smell, fresh sofa ideas.", "또 아침에 오셨네요! 커피 향에 새 소파 구상도 상쾌해요."),
      afternoon: line("Afternoon! Good timing, I just rearranged the chairs.", "오후에 오셨네요! 마침 의자를 새로 놓았어요."),
      evening: line("Evening! Come see the lamp I just set up.", "저녁이네요! 방금 놓은 조명 좀 보세요."),
      night: line("Up late again? Sit a while, the beds are cozy.", "오늘도 늦으셨네요? 잠깐 앉아 계세요, 침대가 아늑해요.")
    },
    chloe: {
      morning: line("Morning! Ready for another outfit? I have ideas.", "아침이네요! 오늘도 새 옷 입어 볼까요? 아이디어 있어요."),
      afternoon: line("Afternoon! The new colors suit you, I think.", "오후예요! 새로 들어온 색이 손님한테 어울릴 것 같아요."),
      evening: line("Evening! Dressing up again? I'm curious!", "저녁이네요! 오늘도 멋 내시려고요? 궁금한데요!"),
      night: line("You again, at night! I like how you take your time.", "밤에 또 오셨네요! 차분히 고르시는 모습이 좋아요.")
    },
    leo: {
      morning: line("Morning! Your hair looks good in this light.", "아침이에요! 이 빛에 머리가 잘 받네요."),
      afternoon: line("Afternoon! Good timing, no one's waiting.", "오후예요! 마침 기다리는 손님도 없어요."),
      evening: line("Evening! Heading out? Let's do something fun.", "저녁이네요! 나가시려고요? 재밌게 해 봐요."),
      night: line("Back late! I'm never too tired for good hair.", "늦게 오셨네요! 멋진 머리라면 하나도 안 피곤해요.")
    },
    celine: {
      morning: line("Morning! Your face looks fresh today.", "아침이에요! 오늘 얼굴이 산뜻하네요."),
      afternoon: line("Afternoon! Soft colors suit you, don't they?", "오후예요! 부드러운 색이 잘 어울리죠?"),
      evening: line("Evening! Shall we try something a little bolder?", "저녁이네요! 오늘은 조금 대담하게 해 볼까요?"),
      night: line("Back so late! Let's make you sparkle again.", "밤늦게 또 오셨네요! 다시 반짝이게 해 드릴게요.")
    },
    bruno: {
      morning: line("Morning again! I sharpened my pencil for you.", "또 아침이네요! 설계 그려 드리려고 연필 깎아 뒀어요."),
      afternoon: line("Afternoon! Come see the new floor samples.", "오후에 오셨네요! 새로 들어온 바닥재 견본 좀 보세요."),
      evening: line("Evening! Let's sketch something cozy together.", "저녁이네요! 같이 아늑한 걸 그려 봐요."),
      night: line("Back late! I'm still at the drafting table too.", "늦게 오셨네요! 저도 아직 설계대 앞이에요.")
    }
  },
  3: {
    arthur: {
      morning: line("Morning, friend! I saved you the comfy chair.", "좋은 아침이에요, 친구! 편한 의자 남겨 놨어요."),
      afternoon: line("Hey, my favorite regular! The usual look-around?", "어서 오세요, 우리 단골! 늘 하던 구경이죠?"),
      evening: line("Evening, old friend! The lamp light suits you tonight.", "저녁이네요, 오랜 친구! 오늘 밤 조명이 참 잘 어울려요."),
      night: line("Late again! Sit down, I'll keep the shop warm for you.", "오늘도 늦으셨네요! 앉으세요, 가게 따뜻하게 해 둘게요.")
    },
    chloe: {
      morning: line("Good morning, you! I set aside something just for you.", "좋은 아침이에요! 손님을 위해 따로 챙겨 둔 게 있어요."),
      afternoon: line("Hey, my favorite! Come on, tell me what you're looking for.", "어머, 우리 단골손님 오셨네요! 뭐 찾으시는지 말씀해 주세요."),
      evening: line("Evening, dear friend! I already know what suits you tonight.", "저녁이네요, 친구! 오늘 밤 뭐가 어울릴지 벌써 알겠어요."),
      night: line("Late night again? You know you can always drop by.", "밤인데 또 오셨어요? 언제든 들르셔도 돼요.")
    },
    leo: {
      morning: line("Morning, buddy! Same as always, or something new?", "좋은 아침이에요, 친구! 늘 하던 걸로 할까요, 아니면 새로운 걸로 할까요?"),
      afternoon: line("Hey, my regular! I've got a few ideas for your hair.", "어서 오세요, 우리 단골! 손님 머리 아이디어가 몇 개 있어요."),
      evening: line("Evening, friend! You know I'll make you look great.", "저녁이네요, 친구! 근사하게 만들어 드릴게요."),
      night: line("Late again! Sit down, friend. The shop's yours tonight.", "또 늦으셨네요! 앉으세요, 친구. 오늘 밤은 손님 가게예요.")
    },
    celine: {
      morning: line("Morning, dear! I kept your favorite colors on the table.", "좋은 아침이에요! 좋아하시는 색은 따로 꺼내 뒀어요."),
      afternoon: line("Hi, my favorite regular! Sit, we have lots to try.", "어서 오세요, 우리 단골! 앉으세요, 해 볼 게 많아요."),
      evening: line("Evening, friend! I know exactly what'll glow on you.", "저녁이네요, 친구! 뭐가 빛날지 딱 알아요."),
      night: line("Late night, old friend? Come in, we'll sparkle together.", "밤이네요, 오랜 친구! 들어오세요, 같이 반짝여 봐요.")
    },
    bruno: {
      morning: line("Morning, partner! Your house plans are on my desk.", "좋은 아침이에요, 동업자님! 댁 설계도는 제 책상 위에 있어요."),
      afternoon: line("Hey, my best client! Coffee and blueprints?", "어서 오세요, 최고의 손님! 커피랑 설계도 어때요?"),
      evening: line("Evening, old friend! Your place deserves the best.", "저녁이네요, 오랜 친구! 댁에는 최고가 어울려요."),
      night: line("Late again, friend? Pull up a stool, let's dream big.", "오늘도 늦으셨네요? 의자 끌어와 앉으세요, 크게 꿈꿔 봐요.")
    }
  }
};

/** 시간대 인사: 1단계는 처음 보는 손님에게 하는 말, 2·3단계는 아는 손님에게 하는 말. */
function timeSlot(npc: ShopNpcId, time: ShopDayTime, tier: ShopFamiliarityTier, cycle: number): ShopSlot {
  // 서버 슬롯은 단계마다 따로다: time_*(1단계), familiar_2_time_*, familiar_3_time_*
  if (tier === 1) return packedSlot(npc, `time_${time}`, TIME_LINES[npc][time], cycle);
  return packedSlot(npc, `familiar_${tier}_time_${time}`, FAMILIAR_TIME_LINES[tier][npc][time], cycle);
}

/** 라룹이 외모가 처음 모습에서 바뀌었는지(고른 것 중 하나라도 기본과 다르면 true). 모르면 null. */
function changedBetween(appearance: AppearanceValue | null, keys: readonly (keyof typeof DEFAULT_APPEARANCE)[]): boolean | null {
  if (!appearance) return null;
  return keys.some((key) => {
    const value = appearance[key];
    return typeof value === "string" && value !== DEFAULT_APPEARANCE[key];
  });
}

/** 날씨마다 가게 특색에 맞춘 한마디(다섯 명 모두). 어느 단계의 손님에게든 어울리게 인사말투를 쓰지 않는다. */
const WEATHER_LINES: Record<ShopNpcId, Record<ShopWeather, ShopLine>> = {
  arthur: {
    rain: line("Rainy day! Nothing beats a cozy sofa and the sound of rain.", "비 오는 날이에요! 아늑한 소파에서 빗소리 듣는 게 최고죠."),
    snow: line("Snow outside! A warm lamp makes the whole room glow.", "밖에 눈이 와요! 따뜻한 조명 하나면 방이 환해져요."),
    cloudy: line("Cloudy today. A bright lamp can chase the gray away.", "오늘은 흐리네요. 밝은 조명이 우중충함을 날려 줄 거예요."),
    clear: line("Sunny day! Sunlight through a window makes any room lovely.", "맑은 날이에요! 창으로 들어온 햇살이 방을 예쁘게 해 줘요.")
  },
  chloe: {
    rain: line("Rainy day! Raincoats and boots are all the rage.", "비 오는 날이에요! 레인코트에 장화가 요즘 대세예요."),
    snow: line("Snow day! Scarves and warm layers look so cute.", "눈 오는 날이에요! 목도리랑 따뜻하게 겹쳐 입은 모습이 참 귀여워요."),
    cloudy: line("Cloudy days are perfect for soft, cozy colors.", "흐린 날엔 부드럽고 포근한 색이 딱이에요."),
    clear: line("Sunshine today! Bright colors will look wonderful on you.", "햇살 좋은 날이에요! 밝은 색이 잘 받을 거예요.")
  },
  leo: {
    rain: line("Rainy day! Don't worry, I'll keep your hair from frizzing.", "비 오는 날이에요! 머리 부스스해지지 않게 해 드릴게요."),
    snow: line("Snowy day! A warm chair and a fresh cut, come on in.", "눈 오는 날이에요! 따뜻한 의자에서 머리 해요, 어서 오세요."),
    cloudy: line("Gray sky today, but fresh hair makes any day brighter.", "하늘은 흐리지만 새 머리면 하루가 환해져요."),
    clear: line("Sunny day! Your hair will shine in this light.", "맑은 날이에요! 이 햇살에 머리가 반짝일 거예요.")
  },
  celine: {
    rain: line("Rainy day! Soft, dewy makeup looks lovely in the rain.", "비 오는 날이에요! 촉촉한 화장이 빗속에서 예뻐요."),
    snow: line("Snowflakes outside! Rosy cheeks suit a winter day.", "밖엔 눈송이가 내려요! 발그레한 볼이 겨울날에 잘 어울려요."),
    cloudy: line("Cloudy day? A touch of color will light up your face.", "흐린 날이네요? 색 하나면 얼굴이 환해져요."),
    clear: line("Bright and clear today! Fresh, light makeup is perfect.", "맑고 환한 날이에요! 산뜻하고 가벼운 화장이 딱이에요.")
  },
  bruno: {
    rain: line("Rainy day! A sturdy roof is a happy roof.", "비 오는 날이에요! 튼튼한 지붕이 최고죠."),
    snow: line("Snow outside! Thick walls keep the cold away.", "밖에 눈이 와요! 두꺼운 벽이면 추위도 못 들어와요."),
    cloudy: line("Cloudy today. Bright wallpaper can cheer up a room.", "오늘은 흐리네요. 밝은 벽지가 방을 환하게 해 줘요."),
    clear: line("Sunny day! Great weather for painting a front door.", "맑은 날이에요! 현관문 칠하기 좋은 날씨예요.")
  }
};

/**
 * 해가 진 뒤(저녁·밤)의 맑은 날씨 한마디. 기상청 맑음(CLEAR)은 저녁·밤에도 내려오므로 낮 햇살 말(WEATHER_LINES.clear)을 쓰지 않는다.
 * 저녁 17시부터 새벽까지 두루 어울리게 "오늘 밤"으로 말하고 해·햇살은 말하지 않는다.
 */
const CLEAR_NIGHT_LINES: Record<ShopNpcId, ShopLine> = {
  arthur: line("Clear sky tonight! A soft lamp makes your room so cozy.", "오늘 밤 하늘이 맑네요! 은은한 조명이 방을 아늑하게 해 줘요."),
  chloe: line("Clear sky tonight! Deep colors look lovely after dark.", "오늘 밤 하늘이 맑네요! 어두워진 뒤엔 깊은 색이 예뻐요."),
  leo: line("Clear sky tonight! A fresh style will turn heads.", "오늘 밤 하늘이 맑네요! 새 스타일이면 눈에 띌 거예요."),
  celine: line("A calm, clear night! Soft, glowy makeup is perfect.", "고요하고 맑은 밤이에요! 은은하게 빛나는 화장이 딱이에요."),
  bruno: line("Clear sky tonight! Imagine it through a big new window.", "오늘 밤 하늘이 맑네요! 커다란 새 창문으로 보면 어떨까요?")
};

/** 지금 날씨에 맞는 한마디. 맑음은 저녁·밤이면 밤하늘 말을 쓴다(시각을 모르면 호출하지 않는다). */
function weatherSlot(npc: ShopNpcId, weather: ShopWeather, hour: number | null, cycle: number): ShopSlot {
  if (weather === "clear" && hour !== null && Number.isFinite(hour)) {
    const time = shopDayTime(hour);
    if (time === "evening" || time === "night") return packedSlot(npc, "weather_clear_night", CLEAR_NIGHT_LINES[npc], cycle);
  }
  return packedSlot(npc, `weather_${weather}`, WEATHER_LINES[npc][weather], cycle);
}

/**
 * 실제 입은 옷(클로이·레오·셀린)과 방에 둔 가구(아서·브루노)의 이름을 집는 말.
 * 한국어에는 조사가 붙는 자리에 이름을 놓지 않아(받침에 따라 달라진다) 어떤 이름이 와도 자연스럽다.
 */
function namedLine(npc: ShopNpcId, item: ShopItemName, variant: number): ShopLine {
  const { en, ko } = item;
  if (npc === "arthur") {
    return variant === 0
      ? line(`Enjoying the ${en} in your room? Lovely spot, I bet!`, `방에 둔 ${ko}, 잘 쓰고 계세요? 자리가 참 좋을 것 같아요!`)
      : line(`Love the ${en} you chose! Great taste.`, `방에 놓은 ${ko} 정말 마음에 들어요! 취향이 좋으시네요.`);
  }
  if (npc === "chloe") {
    return variant === 0
      ? line(`I love your ${en}! Such a good pick.`, `${ko} 너무 예뻐요! 정말 잘 고르셨어요.`)
      : line(`Nice ${en}! You have an eye for style.`, `${ko} 센스 있어요! 보는 눈이 있으시네요.`);
  }
  if (npc === "bruno") {
    return variant === 0
      ? line(`Your ${en} would shine in a roomier home!`, `${ko}, 더 넓은 집에 두면 훨씬 빛날 거예요!`)
      : line(`Picture your ${en} with fresh wallpaper behind it!`, `${ko} 뒤에 새 벽지를 바르면 어떨지 그려 보세요!`);
  }
  if (npc === "leo") {
    return variant === 0
      ? line(`Want a new hairstyle to match your ${en}?`, `${ko}에 맞춰 머리를 새로 해 볼까요?`)
      : line(`Seeing your ${en} gives me great styling ideas!`, `${ko} 보니까 머리 손질 아이디어가 막 떠올라요!`);
  }
  return variant === 0
    ? line(`Your ${en} would suit a soft makeup look!`, `${ko}에는 부드러운 화장이 잘 어울릴 것 같아요!`)
    : line(`Let's match your makeup to your ${en}!`, `${ko}에 어울리는 화장 색을 골라 봐요!`);
}

/**
 * 이 NPC만의 말: 가구점은 방 가구, 옷집은 입은 옷, 미용실은 머리, 메이크업 숍은 얼굴, 인테리어 공방은 방 가구(집을 넓힐 만큼 찼는지). 알 수 없으면 null.
 * 아서·클로이는 실제 아이템 이름을 알면 이름을 집는 말을 한다(칸 수·가구 수 말은 이름을 모를 때의 말).
 * 레오·셀린은 머리·얼굴 말이 본업이라 이름을 집는 말과 번갈아 한다.
 * cycle은 말 순서(이 NPC만의 말 → 이웃 안부 → …)를 몇 바퀴 돌았는지다. 바퀴마다 집는 아이템과 말투가 바뀐다.
 */
function personalSlot(npc: ShopNpcId, state: ShopChatterState, cycle: number): ShopSlot | null {
  const furniture = npc === "arthur" || npc === "bruno";
  const names = (furniture ? state.furnitureNames : state.wornItemNames) ?? [];
  const named = [0, 1].flatMap(variant => names.map(item => namedLine(npc, item, variant)));
  const base = basePersonalLine(npc, state);
  if (!named.length) return base && { key: "personal", variants: [base], index: 0 };
  if (!base || npc === "arthur" || npc === "chloe") {
    return { key: "personal", variants: named, index: cycle % named.length };
  }
  return { key: "personal", variants: [base, ...named],
    index: cycle % 2 === 0 ? 0 : 1 + Math.floor(cycle / 2) % named.length };
}

function basePersonalLine(npc: ShopNpcId, state: ShopChatterState): ShopLine | null {
  if (npc === "arthur") {
    const count = state.furnitureCount;
    if (count === null) return null;
    if (count <= 7) return line("Your room is neat and simple. Maybe one more chair?", "방이 깔끔하고 단출하네요. 의자 하나 더 어때요?");
    if (count <= 14) return line("Your room is getting cozy! I love what you've done.", "방이 점점 아늑해지네요! 꾸민 솜씨가 마음에 들어요.");
    return line("Wow, your room is full of style! A real decorator!", "와, 방이 멋으로 가득해요! 진짜 인테리어 달인이시네요!");
  }
  if (npc === "chloe") {
    const worn = state.wornCount;
    if (worn === null) return null;
    if (worn === 0) return line("You're not wearing anything fancy yet. Try something on?", "아직 특별한 옷을 안 입으셨네요. 한번 입어 보실래요?");
    if (worn <= 2) return line("That outfit suits you! Add a hat to finish it.", "그 옷 잘 어울려요! 모자를 더하면 딱이겠어요.");
    return line("Ooh, a full outfit! You look like a model.", "우와, 풀 착장이네요! 모델 같아요.");
  }
  if (npc === "bruno") {
    const count = state.furnitureCount;
    if (count === null) return null;
    if (count <= 7) return line("Your room has space to grow. Imagine a bigger home!", "방에 아직 여유가 있네요. 더 넓은 집도 상상해 보세요!");
    if (count <= 14) return line("Your room is filling up nicely! More space soon?", "방이 멋지게 채워지고 있네요! 곧 공간이 더 필요하겠어요.");
    return line("So much lovely furniture! Maybe it's time to build bigger.", "멋진 가구가 정말 많네요! 이제 집을 넓힐 때가 된 것 같아요.");
  }
  if (npc === "leo") {
    const changed = changedBetween(state.appearance, ["hair", "hairColor"]);
    if (changed === null) return null;
    return changed
      ? line("Nice hair! That style really suits you.", "머리 멋져요! 그 스타일 정말 잘 어울려요.")
      : line("Your hair is classic. Want to try a new style?", "머리가 클래식하네요. 새 스타일 해 보실래요?");
  }
  const changed = changedBetween(state.appearance, ["eyes", "nose", "mouth", "skin"]);
  if (changed === null) return null;
  return changed
    ? line("Your look is lovely! So unique and fresh.", "모습이 정말 예뻐요! 개성 있고 산뜻해요.")
    : line("A natural face! Want to try a new look?", "자연스러운 얼굴이네요! 새 모습 해 보실래요?");
}

/** 이웃 간 소소한 안부(티키타카). */
function neighborLines(npc: ShopNpcId): ShopLine[] {
  const pool: Record<ShopNpcId, ShopLine[]> = {
    arthur: [
      line("Oliver dropped by earlier. His postcards are the best!", "아까 올리버가 다녀갔어요. 엽서 솜씨가 최고예요!"),
      line("Chloe says new coats arrived. Peek next door!", "클로이네에 새 코트가 들어왔대요. 옆 가게도 들러 보세요!"),
      line("Hazel grew a mushroom as big as a table. Wow!", "헤이즐이 탁자만 한 버섯을 키웠대요. 우와, 대단하죠!")
    ],
    chloe: [
      line("Arthur's new chairs are so comfy. Try one!", "아서네 새 의자가 정말 편해요. 앉아 보세요!"),
      line("Leo says hi! He's got a brand-new hair dryer.", "레오가 안부 전해 달래요! 새 드라이어가 생겼대요."),
      line("Celine and I swap color tips every day.", "셀린이랑 저는 매일 색 조합 팁을 나눠요.")
    ],
    leo: [
      line("Celine's makeup and my haircuts go perfectly together.", "셀린의 화장과 제 머리 손질은 찰떡궁합이에요."),
      line("Oliver always shouts 'Good morning!' with the mail.", "올리버는 우편 돌 때마다 큰 소리로 아침 인사를 해요."),
      line("Chloe's new hats make styling so fun!", "클로이네 새 모자 덕에 머리 손질이 더 재밌어요!")
    ],
    celine: [
      line("Leo and I make a great team: hair first, then makeup!", "레오랑 저는 최고의 팀이에요. 머리 먼저, 그다음 화장이죠!"),
      line("Hazel gave me a flower for the shop. So sweet!", "헤이즐이 가게에 꽃을 선물해 줬어요. 너무 다정하죠!"),
      line("Arthur says my shop smells like spring.", "아서가 제 가게에서 봄 냄새가 난대요.")
    ],
    bruno: [
      line("Arthur and I argue about chairs. Friendly, of course!", "아서랑 의자 얘기로 티격태격해요. 물론 사이좋게요!"),
      line("I fixed Oliver's mailbox last week. Good as new!", "지난주에 올리버 우체통을 고쳐 줬어요. 새것 같아요!"),
      line("Milo's bakery oven? I built the brick base myself.", "마일로네 빵 오븐요? 벽돌 받침은 제가 직접 쌓았죠.")
    ]
  };
  const packed = villageShopChatterPool(npc, "neighbor");
  return packed.length > 0 ? packed.map((item) => line(item.en, item.ko)) : pool[npc];
}

/**
 * 이번에 할 말. turn은 지금까지 한 말의 수(0부터, 가게에 들어오거나 가까이 갈 때마다 하나씩 는다).
 * tier는 이 가게를 얼마나 자주 들렀는지(1 첫 만남 · 2 종종 들르는 손님 · 3 친숙한 단골). 모르면 1이다.
 * 이 NPC만의 말 → 날씨 → 이웃 안부 → 시간대 순서로 돌고(2단계부터는 반가운 인사가 맨 앞에 선다. 첫 마디 우선순위는 그대로다), 알 수 없는 말은 건너뛴다. 아무것도 없으면 기본 인사다.
 * 날씨를 모르면 날씨 자리 자체가 없어서 순서가 예전과 같다.
 */
function normalSlot(npc: ShopNpcId, state: ShopChatterState | null | undefined, turn: number, tier: ShopFamiliarityTier): ShopSlot {
  const known = state ?? UNKNOWN_SHOP_CHATTER;
  const neighbors = () => {
    const variants = neighborLines(npc);
    return { key: "neighbor", variants, index: Math.floor(turn / 4) % variants.length };
  };
  const greeting = (index: number) => tier === 1 ? packedSlot(npc, "default", DEFAULT_LINES[npc], index)
    : packedSlot(npc, `familiar_${tier}`, FAMILIAR_GREETINGS[tier][npc], index);
  const hasHour = known.hour !== null && Number.isFinite(known.hour);
  const weather = known.weather === "clear" && !hasHour ? null : known.weather;
  if (Object.values({ ...known, weather }).every(value => value === null)) {
    return turn % 2 === 0 ? greeting(Math.floor(turn / 2)) : neighbors();
  }
  const slots: (() => ShopSlot | null)[] = [];
  const cycle = Math.floor(turn / (3 + Number(tier > 1) + Number(weather !== null)));
  if (tier > 1) slots.push(() => greeting(cycle));
  slots.push(() => personalSlot(npc, known, cycle));
  if (weather !== null) slots.push(() => weatherSlot(npc, weather, known.hour, cycle));
  slots.push(neighbors, () => hasHour ? timeSlot(npc, shopDayTime(known.hour!), tier, cycle) : null);
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[(turn + i) % slots.length]();
    if (slot) return slot;
  }
  return greeting(cycle);
}

/** 지정한 순번의 카탈로그 대사. 실제 표시는 ShopChatterRotation이 슬롯별 이력에서 고른다. */
export function shopChatterLine(npc: ShopNpcId, state: ShopChatterState | null | undefined, turn = 0, tier: ShopFamiliarityTier = 1): ShopLine {
  const slot = normalSlot(npc, state, Math.max(0, Math.floor(turn)), tier);
  return slot.variants[slot.index % slot.variants.length];
}

// 이웃이 서운하거나 냉랭할 때(relationshipTone) 상점·시설 주인의 응대: 단골·시간대·날씨 인사와 애칭, 반가운 감탄을 거두고
// 일에 필요한 말만 정중하고 차갑게 한다(2026-12-09 사용자 확정: 거래·서비스는 항상 이용할 수 있다). 해요체를 지키고, 기분 숫자·단계·경고는 말하지 않는다.
const RESERVED_SHOP_LINES: Record<ShopNpcId, ShopLine[]> = {
  arthur: [
    line("I can help with the furniture and the bill.", "가구 고르시는 것과 계산은 도와드릴게요."),
    line("Please look at what you need.", "필요하신 것을 살펴보세요.")
  ],
  chloe: [
    line("Please take a look. I'll ring you up.", "살펴보세요. 계산은 도와드릴게요."),
    line("The prices are on the tags.", "가격은 태그에 적혀 있어요.")
  ],
  leo: [
    line("Tell me the style you'd like.", "원하시는 스타일을 말씀해 주세요."),
    line("I'll do your hair as asked.", "요청하신 대로 손질해 드릴게요.")
  ],
  celine: [
    line("Please choose the color you'd like.", "원하시는 색을 골라 주세요."),
    line("I'll do the makeup as you ask.", "요청하신 대로 해 드릴게요.")
  ],
  bruno: [
    line("Please choose the plan you need.", "원하시는 도면을 골라 주세요."),
    line("The details are written on the plan.", "자세한 내용은 도면에 적혀 있어요.")
  ]
};

const DISTANT_SHOP_LINES: Record<ShopNpcId, ShopLine[]> = {
  arthur: [
    line("I'll help you at the counter.", "계산은 여기서 도와드릴게요."),
    line("Choose what you need, please.", "필요하신 것을 골라 주세요.")
  ],
  chloe: [
    line("The counter is here.", "계산은 이쪽에서 해요."),
    line("Please choose, and I'll tell you the price.", "고르시면 가격을 알려 드릴게요.")
  ],
  leo: [
    line("I'll take care of your hair.", "머리 손질은 해 드릴게요."),
    line("Please tell me what to change.", "바꿀 곳만 말씀해 주세요.")
  ],
  celine: [
    line("I'll do it as you ask.", "요청하신 대로 해 드릴게요."),
    line("Please pick what you need.", "필요하신 것을 골라 주세요.")
  ],
  bruno: [
    line("Tell me which plan you need.", "필요한 도면만 말씀해 주세요."),
    line("I'll explain the work as written.", "시공은 적힌 대로 안내해 드릴게요.")
  ]
};

/**
 * 서운하거나 냉랭한 이웃의 가게 응대 한마디. 거래·서비스 버튼은 이 말과 상관없이 늘 함께 나온다.
 * turn은 지금까지 한 말의 수(0부터)라 같은 가게에서 두 마디를 번갈아 한다.
 */
export function shopMoodLine(npc: ShopNpcId, tone: NpcRelationshipTone, turn = 0): ShopLine {
  const pool = moodPool(npc, tone);
  return pool[Math.floor(Math.max(turn, 0)) % pool.length];
}

function moodPool(npc: ShopNpcId, tone: NpcRelationshipTone) {
  return tone === "distant" ? DISTANT_SHOP_LINES[npc] : RESERVED_SHOP_LINES[npc];
}

/** 화면에서 대화를 열 때만 진행한다. 다른 주인·NPC·톤의 대화는 슬롯 순번에도 영향을 주지 않는다. */
export class ShopChatterRotation {
  private groups = new Map<string, { turn: number; slots: Map<string, StoryletHistory> }>();

  prepare(owner: string | null, npc: ShopNpcId, tone: NpcRelationshipTone | null, tier: ShopFamiliarityTier,
    state: ShopChatterState | null) {
    const key = JSON.stringify([owner, npc, tone]);
    const group = this.groups.get(key) ?? { turn: 0, slots: new Map<string, StoryletHistory>() };
    this.groups.set(key, group);
    const slot = tone ? { key: tone, variants: moodPool(npc, tone) } : normalSlot(npc, state, group.turn, tier);
    const history = group.slots.get(slot.key) ?? new StoryletHistory();
    group.slots.set(slot.key, history);
    // 서버 팩의 대사에는 ID가 없다. 배열이 재정렬돼도 같은 한·영 문장은 같은 후보로 본다.
    const candidates = slot.variants.map(payload => ({ id: JSON.stringify([payload.en, payload.ko]), payload }));
    const selected = history.preview({}, candidates, candidates[0], `${npc}|${slot.key}`);
    const turn = group.turn;
    return { line: selected.payload, recordShown() {
      if (group.turn !== turn) return;
      history.record(selected.id);
      group.turn++;
    } };
  }
}
