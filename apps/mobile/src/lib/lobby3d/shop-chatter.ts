import { StoryletHistory } from "../storylet-selector";
import { DEFAULT_APPEARANCE, type AppearanceValue } from "./appearance";
import type { ShopFamiliarityTier } from "./shop-familiarity";
import { villageShopChatterPool } from "../village-dialogue-pack";
import type { NpcRelationshipTone } from "../types";
import { itemNameEn } from "../item-names-en";

// 마을 상점 NPC 다섯(가구점 아서, 옷집 클로이, 미용실 레오, 메이크업 숍 셀린, 인테리어 공방 브루노)이 가게에 들어오거나 가까이 갈 때 하는 영어+한국어 한마디.
// 눈에 보이는 것(마을 날씨, 입은 옷과 방 가구의 이름, 외모, 입은 칸 수·가구 수)과 폰 시각만 읽는다. 서버 요청도 LLM 호출도 없고 그리기에도 부담이 없다.
// NPC는 플레이어와 지내며 서서히 알아 가는 이웃이다: 학습 통계·연속 일수·오늘 쓰기 완료 여부 같은 앱 기록은 알지도 말하지도 않는다(2026-12-05 사용자 결정).
// 상태를 모르면(null) 그 말은 건너뛰고, 아무것도 모르면 NPC마다 정해 둔 기본 인사로 돌아간다.
// 같은 가게에 자주 들를수록 호칭·인사·말투가 한결 가까워진다(1 첫 만남 → 2 종종 들르는 손님 → 3 친숙한 단골). 몇 번째인지 같은 숫자는 말하지 않는다.
// 단골이 되어도 각자의 존댓말을 유지하고 호칭과 인사로 친밀감을 드러낸다.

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

/** 말에서 집을 수 있는 아이템 이름(영어 이름을 알아야 한다). 모르는 아이템이거나 한국어 이름이 비면 null. */
export function shopItemName(id: string, ko: string | null | undefined): ShopItemName | null {
  // 영어 이름은 아이템 목록 id마다 한 곳(item-names-en)에서 읽는다
  const en = itemNameEn(id);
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
  arthur: line("Welcome! Please take a moment to admire the joinery.", "어서 오세요. 찬찬히 만듦새를 살펴보시지요."),
  chloe: line("Welcome! What's your go-to look these days?", "어서 오세요! 요즘 최애 룩은 뭐예요?"),
  leo: line("Welcome! How's the hair behaving today?", "어서 와요! 오늘은 머리가 말 잘 듣나요?"),
  celine: line("Welcome! Which shade catches your eye?", "어서 오세요. 어느 빛깔에 눈길이 가시나요?"),
  bruno: line("Welcome. What needs work?", "어서 오세요. 어디를 손보실 건가요?")
};

/** 단골이 된 뒤의 인사(2단계·3단계). 1단계는 DEFAULT_LINES. */
const FAMILIAR_GREETINGS: Record<Exclude<ShopFamiliarityTier, 1>, Record<ShopNpcId, ShopLine>> = {
  2: {
    arthur: line("A pleasure to welcome you back to the workshop.", "다시 공방을 찾아 주셨군요."),
    chloe: line("Back for more style talk? Love that!", "또 코디 얘기 하러 오셨어요? 너무 좋아요!"),
    leo: line("Hey there, back for a trim or a chat?", "오, 또 오셨네요. 손질할까요, 수다 떨까요?"),
    celine: line("How lovely to see you among the colours again.", "여러 빛깔 사이에서 다시 뵈니 참 반갑네요."),
    bruno: line("Back again. Any changes to the plan?", "또 오셨네요. 도면 바꾸실 데 있나요?")
  },
  3: {
    arthur: line("Ah, a fellow admirer of fine woodwork.", "아, 목공의 멋을 알아보시는 단골손님이시군요."),
    chloe: line("My favorite trendsetter is back!", "우리 숍의 패션 리더가 오셨네요!"),
    leo: line("Look who's here! The salon feels livelier already!", "단골손님 오셨네요! 벌써 미용실이 활기찬데요!"),
    celine: line("Ah, your familiar smile is a delight.", "아, 낯익은 미소가 참 반갑네요."),
    bruno: line("I know that step. Good to see you.", "익숙한 발소리네요. 반갑네요.")
  }
};

const TIME_LINES: Record<ShopNpcId, Record<ShopDayTime, ShopLine>> = {
  arthur: {
    morning: line("Good morning. A fine hour to study the grain.", "좋은 아침이에요. 나뭇결을 살피기 좋은 시간이군요."),
    afternoon: line("Afternoon light brings out the depth of oak.", "오후 빛에 참나무의 깊은 색이 살아나는군요."),
    evening: line("Good evening. A well-placed lamp adds warmth.", "편안한 저녁이네요. 등불은 자리를 잘 잡아야 아늑하지요."),
    night: line("A solid bed frame makes for a quiet night.", "침대 틀이 견고해야 밤이 고요하지요.")
  },
  chloe: {
    morning: line("Morning! What's today's statement piece?", "좋은 아침이에요! 오늘 포인트 아이템은 뭐예요?"),
    afternoon: line("Afternoon pick? I'm loving soft layers!", "오후엔 뭘 입을까요? 부드러운 레이어드가 끌려요!"),
    evening: line("Evening look? A bold belt pulls it together!", "저녁 코디세요? 굵은 벨트로 마무리하면 딱이에요!"),
    night: line("Late-night shopping is such a vibe!", "밤에 즐기는 쇼핑, 분위기 최고죠!")
  },
  leo: {
    morning: line("Morning! Bedhead or effortless style?", "좋은 아침이에요! 자다 뜬 머리도 스타일 같죠?"),
    afternoon: line("Afternoon already? My scissors are flying today!", "벌써 오후예요? 오늘 가위가 날아다니네요!"),
    evening: line("Evening plans? A quick comb works like a charm!", "저녁 약속 있으세요? 빗질 한 번이면 거뜬해요!"),
    night: line("Hey there, even a night owl can look sharp!", "어서 와요, 밤샘에도 스타일은 살아야죠!")
  },
  celine: {
    morning: line("Morning light is rather flattering, isn't it?", "아침빛이 얼굴을 참 곱게 밝혀 주지요?"),
    afternoon: line("How lovely pastels look in the afternoon.", "오후에 보는 파스텔은 참 곱네요."),
    evening: line("A touch of rose suits the evening beautifully.", "저녁에는 장밋빛 한 점이 참 근사하지요."),
    night: line("A hint of pearl is exquisite at night.", "밤에는 진줏빛 한 줄기가 은은하게 빛나지요.")
  },
  bruno: {
    morning: line("Morning. Fresh wood smells good.", "아침이네요. 새 나무 향이 좋네요."),
    afternoon: line("Afternoon light. Good for picking wallpaper.", "오후 빛이네요. 벽지 고르기 딱 좋네요."),
    evening: line("Evening already. Warm floors do the trick.", "벌써 저녁이네요. 바닥이 따뜻하면 그만이죠."),
    night: line("Late night. Solid walls keep it quiet.", "늦은 밤이네요. 벽이 튼튼해야 조용하죠.")
  }
};

/** 단골이 된 뒤의 시간대 인사(2단계·3단계). 1단계는 TIME_LINES. */
const FAMILIAR_TIME_LINES: Record<Exclude<ShopFamiliarityTier, 1>, Record<ShopNpcId, Record<ShopDayTime, ShopLine>>> = {
  2: {
    arthur: {
      morning: line("Good morning again. The oak has polished up nicely.", "아침에 또 뵙네요. 참나무에 윤이 잘 올랐군요."),
      afternoon: line("A timely afternoon visit. The chairs are in order.", "오후에 때맞춰 오셨군요. 의자를 가지런히 놓았지요."),
      evening: line("Good evening again. Notice the glow of the maple.", "저녁에 또 뵙네요. 단풍나무의 윤기를 눈여겨보시지요."),
      night: line("A late visit. The workshop is quiet at this hour.", "늦은 시각에 오셨군요. 이때쯤이면 공방이 고요하지요.")
    },
    chloe: {
      morning: line("Morning again! What's today's color combo?", "아침에 또 뵙네요! 오늘 컬러 조합은 뭐예요?"),
      afternoon: line("Back this afternoon! Denim still has my vote!", "오후에 또 오셨네요! 전 여전히 데님에 한 표예요!"),
      evening: line("Evening again! What's the vibe tonight?", "저녁에 또 오셨네요! 오늘 밤은 어떤 느낌이에요?"),
      night: line("Back after dark! Love a slow browse, don't you?", "밤에 또 오셨네요! 느긋한 쇼핑이 좋죠?")
    },
    leo: {
      morning: line("Morning again! Your hair looks sharp in this light!", "아침에 또 뵙네요! 이 빛에 머리 느낌 좋은데요!"),
      afternoon: line("Hey, good afternoon! How's that hair holding up?", "오, 반가운 오후네요! 머리는 잘 유지되나요?"),
      evening: line("Back this evening? A little volume goes a long way!", "저녁에 또 오셨네요? 볼륨 살짝만 줘도 확 달라져요!"),
      night: line("Late visit, huh? Good hair never sleeps!", "늦게 오셨네요? 스타일은 잠들지 않죠!")
    },
    celine: {
      morning: line("How lovely to see you in the morning light again.", "아침빛 속에서 다시 뵈니 곱디고우세요."),
      afternoon: line("This afternoon light is rather becoming on you.", "오후의 부드러운 빛이 참 잘 어울리시네요."),
      evening: line("Back this evening, I see. A bolder lip, perhaps?", "저녁에 또 오셨네요. 입술에 짙은 빛은 어떠세요?"),
      night: line("A late visit. Pearl would suit you beautifully.", "늦게 오셨네요. 진줏빛이 참 잘 어울리시겠어요.")
    },
    bruno: {
      morning: line("Morning again. Sharp pencil, clean lines.", "아침에 또 뵙네요. 연필을 깎아야 선이 깔끔하죠."),
      afternoon: line("Back this afternoon. Floor samples are here.", "오후에 또 오셨네요. 바닥 견본은 여기예요."),
      evening: line("Evening again. Short hallways save space.", "저녁에 또 뵙네요. 복도는 짧아야 공간이 남죠."),
      night: line("Back late. Still at the drawing board.", "늦게 오셨네요. 아직 도면 보는 중이에요.")
    }
  },
  3: {
    arthur: {
      morning: line("Good morning, my fellow admirer of fine furniture.", "좋은 아침이에요, 가구의 멋을 아시는 분이 오셨군요."),
      afternoon: line("An afternoon chat with you is always a pleasure.", "오후에 나누는 손님과의 담소는 늘 즐겁지요."),
      evening: line("A splendid evening for our customary chat.", "늘 나누던 담소에 꼭 맞는 저녁이군요."),
      night: line("Your company lends warmth to a quiet night.", "손님이 계시니 고요한 밤에도 온기가 도는군요.")
    },
    chloe: {
      morning: line("Morning, style twin! What's the look today?", "단골손님, 좋은 아침이에요! 오늘 룩은 뭐예요?"),
      afternoon: line("My afternoon style fix! Love seeing you here!", "오후의 패션 활력소가 오셨네요! 너무 반가워요!"),
      evening: line("Evening, trendsetter! Any bold picks tonight?", "패션 리더님, 저녁에 뵙네요! 오늘은 과감하게 가시나요?"),
      night: line("Late-night style chat with you? Obsessed!", "손님이랑 밤에 코디 수다 떠는 거요? 완전 제 취향이에요!")
    },
    leo: {
      morning: line("Morning, my regular! The usual or a fresh twist?", "단골손님, 좋은 아침이에요! 평소대로 갈까요, 변화를 줄까요?"),
      afternoon: line("Hey, my afternoon just got a whole lot livelier!", "오, 단골손님 덕에 오후가 확 살아나네요!"),
      evening: line("Evening, friend! Hair behaving itself tonight?", "단골손님, 저녁에 뵙네요! 머리는 말 잘 듣나요?"),
      night: line("My favorite night owl! Still looking sharp!", "반가운 올빼미 손님이네요! 이 밤에도 멋진데요!")
    },
    celine: {
      morning: line("Your smile outshines the morning light, dear.", "단골손님 미소가 아침빛보다 환하네요."),
      afternoon: line("Our little afternoon chats are such a delight.", "오후에 나누는 우리만의 담소가 참 즐겁네요."),
      evening: line("How I enjoy our quiet evenings among the colours.", "함께 색을 음미하는 저녁이 참 좋네요."),
      night: line("A familiar face at this hour, how lovely.", "깊은 밤에 낯익은 얼굴을 뵈니 참 반갑네요.")
    },
    bruno: {
      morning: line("Morning, partner. Same plan?", "단골손님, 좋은 아침이에요. 같은 도면인가요?"),
      afternoon: line("Afternoon, partner. Good time to check the plans.", "단골손님, 오후에 오셨네요. 도면 보기 딱 좋네요."),
      evening: line("Evening, partner. You know this place well.", "단골손님, 저녁이네요. 여긴 이제 훤히 아시죠."),
      night: line("Late again, partner. Still thinking layouts?", "단골손님, 또 늦게 오셨네요. 아직 배치 고민하세요?")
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
    rain: line("Rainy days bring out the scent of cedar.", "비 오는 날은 삼나무 향이 한결 깊군요."),
    snow: line("Snow outside lends a fine glow to pale oak.", "바깥의 눈빛이 밝은 참나무에 고운 윤기를 더하네요."),
    cloudy: line("Cloudy skies soften the sheen of varnish.", "흐린 날은 칠의 광택이 한결 부드럽지요."),
    clear: line("Sunlight reveals the finest details in the grain.", "햇살에 나뭇결의 세밀한 무늬까지 드러나는군요.")
  },
  chloe: {
    rain: line("Rainy day? Boots and denim are such a chic combo!", "비 오나요? 장화에 데님이 완전 찰떡이에요!"),
    snow: line("Snow calls for layers and a statement scarf!", "눈 오는 날엔 겹쳐 입고 스카프로 포인트를 줘요!"),
    cloudy: line("Gray skies make bright colors pop!", "흐린 날엔 쨍한 컬러가 더 돋보이죠!"),
    clear: line("Love a bold print in the sunshine!", "햇살 아래 과감한 프린트, 완전 제 취향이에요!")
  },
  leo: {
    rain: line("Rain and curls? A little gel works like a charm!", "비 오는 날 곱슬머리요? 젤 살짝이면 거뜬해요!"),
    snow: line("Snowy day! Hat hair is part of the fun!", "눈 오네요! 모자에 눌린 머리도 나름 멋인데요!"),
    cloudy: line("Gray sky, sharp hair, good balance!", "하늘은 흐려도 머리는 깔끔해야 균형이 맞죠!"),
    clear: line("Sunshine gives your hair a free highlight!", "햇살 덕에 공짜로 머리에 하이라이트가 생겼네요!")
  },
  celine: {
    rain: line("How lovely a dewy finish looks in the rain.", "빗속에선 촉촉한 윤기가 참 아름답지요."),
    snow: line("Snowlight and a rose blush, such a delicate pairing.", "눈빛과 장밋빛 볼의 조화가 참 섬세하네요."),
    cloudy: line("Overcast light is rather flattering to soft hues.", "흐린 날에는 부드러운 색이 한결 곱게 보이지요."),
    clear: line("Bright and clear, perfect for a sheer wash of colour.", "맑은 날엔 색을 투명하게 얹으면 참 곱지요.")
  },
  bruno: {
    rain: line("Rain again. A sound roof does the trick.", "비가 오네요. 지붕이 튼튼하면 그만이죠."),
    snow: line("Snow outside. Thick walls keep heat in.", "눈이 오네요. 벽이 두꺼워야 열이 덜 새죠."),
    cloudy: line("Cloudy out. Pale walls help.", "흐리네요. 밝은 벽이 도움 돼요."),
    clear: line("Sunny out. Good for drying paint.", "맑네요. 칠 말리기 딱 좋네요.")
  }
};

/**
 * 해가 진 뒤(저녁·밤)의 맑은 날씨 한마디. 기상청 맑음(CLEAR)은 저녁·밤에도 내려오므로 낮 햇살 말(WEATHER_LINES.clear)을 쓰지 않는다.
 * 저녁 17시부터 새벽까지 두루 어울리게 "오늘 밤"으로 말하고 해·햇살은 말하지 않는다.
 */
const CLEAR_NIGHT_LINES: Record<ShopNpcId, ShopLine> = {
  arthur: line("A clear sky and lamplight suit a fine oak desk.", "맑은 밤과 등불이 참나무 책상에 퍽 잘 어울리네요."),
  chloe: line("Clear night, dark denim, so chic!", "맑은 밤엔 진한 데님이 참 시크하죠!"),
  leo: line("Clear sky tonight, looking sharp up there too!", "맑은 밤하늘까지 말끔하게 단장했네요!"),
  celine: line("A clear night calls for the faintest shimmer.", "맑은 밤에는 은은한 펄이 잘 어울리지요."),
  bruno: line("Clear sky tonight. Big windows pay off.", "맑은 밤이네요. 큰 창이 제값 하죠.")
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
      ? line(`A fine choice for your room, the ${en}.`, `방에 두신 ${ko}, 참으로 잘 고르셨군요.`)
      : line(`I admire your choice of ${en}.`, `${ko}, 안목이 참으로 훌륭하시군요.`);
  }
  if (npc === "chloe") {
    return variant === 0
      ? line(`Love your ${en}! So chic!`, `${ko}, 완전 찰떡이에요! 시크해요!`)
      : line(`Now that's a statement, your ${en}!`, `${ko}, 딱 포인트네요!`);
  }
  if (npc === "bruno") {
    return variant === 0
      ? line(`Room to spare around your ${en}?`, `${ko}, 주변에 여유는 있나요?`)
      : line(`A solid spot for your ${en}.`, `${ko}, 자리 잘 잡았네요.`);
  }
  if (npc === "leo") {
    return variant === 0
      ? line(`Sharp look with your ${en}!`, `${ko} 덕에 인상이 한층 깔끔한데요!`)
      : line(`Nice touch with the ${en}!`, `${ko}, 오 느낌 좋은데요!`);
  }
  return variant === 0
    ? line(`Soft tones would complement your ${en}.`, `${ko}, 부드러운 색과 참 잘 어울리겠네요.`)
    : line(`A hint of rose with your ${en}, perhaps?`, `${ko}에 은은한 장밋빛은 어떠세요?`);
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
    if (count <= 7) return line("Your room is simple and finely arranged.", "방이 단출하니 참으로 정갈하군요.");
    if (count <= 14) return line("Your room is quite cozy, if I may say so.", "감히 말씀드리자면 방이 퍽 아늑하군요.");
    return line("Indeed, your room is full of style.", "과연 방 안에 멋이 가득하군요.");
  }
  if (npc === "chloe") {
    const worn = state.wornCount;
    if (worn === null) return null;
    if (worn === 0) return line("You're not wearing any extras. Love a clean look!", "장식 없이 깔끔한 룩이네요. 완전 좋아요!");
    if (worn <= 2) return line("That outfit suits you! A hat would pull it together!", "그 룩 찰떡이에요! 모자까지 쓰면 딱이겠어요!");
    return line("A full outfit! Obsessed with that combo!", "풀 착장이네요! 그 조합에 푹 빠졌어요!");
  }
  if (npc === "bruno") {
    const count = state.furnitureCount;
    if (count === null) return null;
    if (count <= 7) return line("Room to spare. Good.", "공간이 넉넉하네요. 딱 좋네요.");
    if (count <= 14) return line("Room's filling up. Keep the path clear.", "방이 차네요. 통로는 비워 두세요.");
    return line("Plenty of furniture. More space would help.", "가구가 많네요. 넓으면 편하죠.");
  }
  if (npc === "leo") {
    const changed = changedBetween(state.appearance, ["hair", "hairColor"]);
    if (changed === null) return null;
    return changed
      ? line("Nice hair! Looking sharp today!", "머리 멋지네요! 오늘 아주 깔끔한데요!")
      : line("Classic cut! Up for a new style?", "기본이 제일 편하죠! 새 스타일은 어떠세요?");
  }
  const changed = changedBetween(state.appearance, ["eyes", "nose", "mouth", "skin"]);
  if (changed === null) return null;
  return changed
    ? line("How lovely, your features stand out so softly.", "이목구비가 은은하니 아름답네요.")
    : line("May I ask if a new look appeals to you?", "실례지만, 새로운 분위기도 마음에 두셨나요?");
}

/** 이웃 간 소소한 안부(티키타카). */
function neighborLines(npc: ShopNpcId): ShopLine[] {
  const pool: Record<ShopNpcId, ShopLine[]> = {
    arthur: [
      line("Oliver has quite a remarkable hand for lettering.", "올리버의 글씨는 참으로 빼어나지요."),
      line("Chloe has a fine eye for fabrics.", "클로이는 옷감을 보는 안목이 훌륭하지요."),
      line("Hazel tends her ferns with admirable care.", "헤이즐이 고사리를 돌보는 정성은 각별하지요.")
    ],
    chloe: [
      line("Love the clean lines of Arthur's chairs!", "아서네 의자, 깔끔한 선이 완전 제 취향이에요!"),
      line("Leo's cuts and a bold collar? So chic!", "레오의 커트에 과감한 옷깃이요? 시크하죠!"),
      line("Obsessed with Celine's color combos!", "셀린의 컬러 조합에 푹 빠졌어요!")
    ],
    leo: [
      line("Celine's blush and a bob work like a charm!", "셀린의 볼 화장에 단발이면 딱이죠!"),
      line("Oliver's hair has that windswept look down!", "올리버는 바람에 날린 머리도 자연스럽던데요!"),
      line("Chloe's hats make bad hair days a breeze!", "클로이네 모자면 머리가 말 안 듣는 날도 거뜬해요!")
    ],
    celine: [
      line("Leo has such a delicate touch with curls.", "레오는 곱슬머리 손질이 참 섬세하지요."),
      line("How exquisite the lilacs in Hazel's garden are.", "헤이즐네 라일락은 빛깔이 참 곱지요."),
      line("Arthur has an eye for subtle shifts in tone.", "아서는 미묘한 색의 차이도 알아보시더군요.")
    ],
    bruno: [
      line("Arthur makes solid chairs. Built to last.", "아서 의자는 튼튼해요. 오래가죠."),
      line("Oliver's mailbox is solid again.", "올리버 우체통이 다시 튼튼해졌네요."),
      line("Milo's oven has a brick base. Solid.", "마일로네 오븐 받침은 벽돌이에요. 튼튼하죠.")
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
