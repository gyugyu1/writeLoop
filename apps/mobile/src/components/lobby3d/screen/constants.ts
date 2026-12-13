import { IRIS_LOADER_DELAY_MS, travelLoadingTextOf } from "@/components/lobby3d/map-iris-transition";
import { type HangingSignItem } from "@/components/lobby-hud/hanging-sign-row";
import { HUD_ROUND_WIDTH } from "@/components/lobby-hud/hud-round-button";
import { type StreakStatusInput } from "@/lib/streak-hero";
import { type ToonSettings } from "@/components/lobby3d/lobby3d-canvas";
import { ROOM_MARK_IDS, SHOP_MARK_IDS, VILLAGE_MARK_IDS, type ActionType, type LobbyArea, type PlaceId, type PointerHit } from "@/lib/lobby3d/engine";
import { CLOTHING_PLACE_IDS, type ClothingFloor } from "@/lib/lobby3d/clothing-shop";
import { type DayPhase } from "@/lib/lobby3d/daylight";
import { type WeatherCondition } from "@/lib/lobby3d/weather";
import { type GroundMood } from "@/lib/lobby3d/village-surface";
import { RESIDENT_INTERIORS } from "@/lib/lobby3d/resident-interiors";
import { type SignMenuId } from "./types";

export const ACCENT = "#E36A00";
export const LINE = "#3D1B0F";
export const VILLAGE_GUIDE_KEY = "writeloop.village-guide.v1";
export const VILLAGE_GUIDE = "가고 싶은 곳을 누르면 그곳으로 걸어가요.";
export const TOAST_MS = 1800;
/** 꾸미기 '완료' 뒤 로딩 표시를 늦어도 이만큼 뒤에는 내린다. */
export const RETURN_SETTLE_LIMIT_MS = 1500;
export const SCENE_RETRY_DELAY_MS = 15000;

export const ACTION_LABELS: Record<ActionType, string> = {
  wave: "손 흔들기",
  jump: "신나게 점프",
  hop: "깡충깡충",
  point: "가리키기",
  spin: "한 바퀴",
  look: "두리번",
  poke: "눌렀을 때 반응"
};
export const TEST_ACTIONS: ActionType[] = ["wave", "jump", "hop", "point", "spin", "look"];
/** 방·마을·가구점·옷집의 장소 모두(이름표·말풍선 자리를 미리 만들어 둔다). */
export const ALL_PLACE_IDS: readonly PlaceId[] = [...ROOM_MARK_IDS, ...VILLAGE_MARK_IDS, ...SHOP_MARK_IDS, ...CLOTHING_PLACE_IDS[1], ...CLOTHING_PLACE_IDS[2],
  ...Object.values(RESIDENT_INTERIORS).flatMap((h) => h.placeIds)];

export const VILLAGE_LOADING = travelLoadingTextOf("village");
/** 가구점에서 산 뒤 아서의 말. */
export const SHOPKEEPER_THANKS = "고마워! 예쁘게 꾸며 보렴.";
/** 마을·가구점 모델을 이만큼 넘게 기다릴 때만 "…중"을 보인다(이미 읽었으면 바로 떠서 보이지 않는다. 조리개가 닫힌 뒤 0.2초라 누른 뒤 약 0.44초). */
export const VILLAGE_LOADING_DELAY_MS = IRIS_LOADER_DELAY_MS;
export const VILLAGE_FAILED = "마을을 불러오지 못했어요. 잠시 뒤 다시 나가 주세요";
export const SHOP_FAILED = "가구점을 불러오지 못했어요";
export const CLOTHING_FAILED = "옷집에 들어가지 못했어요";
/** 옷집 층을 옮기지 못했을 때(가려던 층마다). */
export const CLOTHING_FLOOR_FAILED: Record<ClothingFloor, string> = { 1: "1층으로 가지 못했어요", 2: "2층으로 가지 못했어요" };

/** 진열대 앞 상호작용 칸이 뜨는 거리: 진열 상품의 서는 자리에서 이만큼 안(m). */
export const INTERACT_RADIUS = 0.9;

/** 옷집 상품 이름표의 폭(px). */
export const PRODUCT_LABEL_WIDTH = 180;
/** 이름표 자리가 화면 가장자리에서 이만큼(픽셀) 넘게 벗어나면 네이티브 값을 바꾸지 않는다(이름표 위 말풍선이 화면에 걸칠 여유 포함). */
export const OVERLAY_OFFSCREEN_MARGIN = 240;

/** 시험판의 구역 버튼. */
/** 가구점은 마을 이름표 "가구점"과 헷갈리지 않게 "가구점 실내"로 쓴다. */
export const AREA_LABELS: Record<LobbyArea, string> = { room: "방", village: "마을", shop: "가구점 실내", clothing1: "옷집 실내", clothing2: "옷집 실내 2층", oliverHouse: "올리버 집 실내", hazelHouse: "헤이즐 집 실내", miloHouse: "마일로 집 실내", lunaHouse: "루나 집 실내", kyleHouse: "카일 집 실내", hairSalon: "미용실 실내", makeupShop: "메이크업 숍 실내", interiorShop: "인테리어 공방 실내" };
/** 시험판 구역 버튼(옷집은 1층으로 들어간다. 마을 이름표 "옷집"과 헷갈리지 않게 "옷집 실내"로 쓴다). */
export const DEV_AREAS: readonly LobbyArea[] = ["room", "village", "shop", "clothing1", "oliverHouse", "hazelHouse", "miloHouse", "lunaHouse", "kyleHouse", "hairSalon", "makeupShop", "interiorShop"];

/** 편집 모드('꾸미기')의 안내와 짧은 알림. */
export const EDIT_GUIDE = "가구를 눌러 고르고, 끌어서 옮겨요";
export const EDIT_RED_FIRST = "빨간 가구부터 옮겨 주세요";
export const EDIT_RED_FINISH = "빨간 가구를 놓을 수 있는 자리로 옮기거나 돌려 주세요";
export const EDIT_SAVE_FAILED = "배치를 저장하지 못했어요. 다시 눌러 주세요";
export const EDIT_CANNOT_PLACE = "여기에는 놓을 수 없어요. 원래 자리로 돌려놓았어요";
export const EDIT_CANNOT_MOVE_HERE = "여기에는 둘 수 없어요";
export const EDIT_FIXED = "창문은 옮길 수 없어요";
export const EDIT_NO_ROOM = "놓을 자리가 없어요. 가구를 옮기거나 치운 뒤 다시 꺼내 주세요";
export const STORAGE_EMPTY = "보관함이 비었어요";

/** 마을 소지품(꺼내 놓기·돌리기·줍기) 짧은 알림. */
export const OUTDOOR_POCKET_INVALID = "여기는 놓을 수 없어요";
export const OUTDOOR_POCKET_EMPTY = "소지품에 남은 게 없어요";
export const OUTDOOR_POCKET_LIMIT = "마을에는 소품을 80개까지 놓을 수 있어요";
export const OUTDOOR_POCKET_STACKED = "위에 놓인 소품부터 주워 주세요";
export const OUTDOOR_POCKET_ROTATE_BLOCKED = "여기서는 돌릴 수 없어요";
export const OUTDOOR_POCKET_SAVE_FAILED = "저장하지 못해 이전 배치로 되돌렸어요";
export const OUTDOOR_POCKET_SYNCING = "마을 정보를 불러오는 중이에요. 잠시 뒤 다시 해 주세요";
export const OUTDOOR_POCKET_SHOP_HINT = "브루노 공방이나 홈쇼핑에서 야외 소품을 구할 수 있어요";

/** 보관함 줄 머리의 돌리기·치우기 아이콘 버튼 크기. */
export const TRAY_ACTION_SIZE = 44;

/** 아래 할 일 팻말 셋(같은 크기). 질문에 답하기만 주황 팻말이다. */
export const MENU: readonly HangingSignItem<SignMenuId>[] = [
  { id: "question", label: "질문에 답하기", primary: true, icon: { ios: "questionmark.bubble", android: "contact_support", web: "contact_support" } },
  { id: "diary", label: "영어일기", icon: { ios: "book.closed", android: "menu_book", web: "menu_book" } },
  { id: "thought", label: "지금 생각나는 대로", icon: { ios: "cloud", android: "cloud", web: "cloud" } }
];

export const HUD_ICONS = {
  profile: { ios: "person.fill", android: "person", web: "person" },
  decorate: { ios: "house.fill", android: "home", web: "home" },
  options: { ios: "gearshape.fill", android: "settings", web: "settings" },
  mailbox: { ios: "envelope.fill", android: "mail", web: "mail" },
  brush: { ios: "paintbrush.fill", android: "brush", web: "brush" },
  bag: { ios: "bag.fill", android: "shopping_bag", web: "shopping_bag" },
  camera: { ios: "camera.fill", android: "photo_camera", web: "photo_camera" },
  music: { ios: "music.note", android: "music_note", web: "music_note" },
  sfx: { ios: "speaker.wave.2.fill", android: "volume_up", web: "volume_up" }
} as const satisfies Record<string, HangingSignItem<string>["icon"]>;
/** 둥근 버튼 줄: 화면 오른쪽 여백, 버튼 사이 간격, 메뉴 판 폭. */
export const HUD_COLUMN_RIGHT = 12;
export const HUD_COLUMN_GAP = 12;
export const HUD_MENU_WIDTH = 228;
/** 메뉴 판 오른쪽 끝: 둥근 버튼 줄 왼쪽에서 꼬리만큼 띄운다. */
export const HUD_MENU_RIGHT = HUD_COLUMN_RIGHT + HUD_ROUND_WIDTH + 6 + 12;
/** 연속 칩 아래 둥근 버튼 줄까지 띄우는 높이(칩 아래 말풍선 자리). */
export const HUD_BELOW_HERO = 14;
/** 연속 칩 바로 밑 왼쪽 작은 룹 알약: 칩 아래와의 간격, 알약 왼쪽 안쪽 여백(칩 얼굴 왼쪽 선에 가깝게), 알약 높이 */
export const BALANCE_BELOW_HERO = 2;
export const BALANCE_LEFT = 4;
export const BALANCE_PILL_HEIGHT = 26;
/** 작은 알약이 차지하는 칩 밑 세로 자리(알약 아래 6pt 여유 포함). 장바구니 칩·알림이 그 아래로 내려선다 */
export const BALANCE_STRIP = BALANCE_BELOW_HERO + BALANCE_PILL_HEIGHT + 6;

/** 홈의 카툰 명암(3단)과 외곽선(1배). 시험판에서만 바꿀 수 있다. */
export const HOME_TOON: ToonSettings = { steps: 3, outline: 1 };

export const EMPTY_HIT: PointerHit = { point: null, mark: null, onCharacter: false };

/** 시각(0~24시)을 "7:15"처럼 쓴다. */
/** 시험판 하루의 때(8단계) 단추 이름 */
export const DAY_PHASE_LABEL: Record<DayPhase, string> = {
  predawn: "깊은새벽",
  dawn: "여명",
  morning: "아침",
  day: "한낮",
  golden_hour: "골든아워",
  sunset: "석양",
  dusk: "어스름",
  night: "밤"
};

/** 시험판 날씨 단추 이름 */
export const WEATHER_LABEL: Record<WeatherCondition, string> = {
  CLEAR: "맑음",
  PARTLY_CLOUDY: "구름 많음",
  OVERCAST: "흐림",
  FOG: "안개",
  RAIN: "비",
  THUNDERSTORM: "폭우·천둥",
  SNOW: "눈"
};

/** 시험판 기온 단추(°C): 영하 설경, 영상 초겨울, 봄·가을, 여름을 바로 견준다. */
export const DEV_TEMPERATURES = [-3, 6, 18, 28] as const;

/** 시험판에 보이는 마을 바닥 상태 이름 */
export const SURFACE_LABEL: Record<GroundMood, string> = {
  spring: "봄",
  summer: "여름",
  autumn: "가을",
  snow: "설경",
  bareWinter: "초겨울(눈 없음)"
};

/** 개발 화면(시험판)의 연속 칩: 1일, 오늘 씀. */
export const DEV_STREAK: StreakStatusInput = { completed: true, streakDays: 1 };

/** 방에서 Android 뒤로 키를 누르면 뜨는 종료 확인 시트의 글. */
export const EXIT_CONFIRM_TITLE = "WriteLoop을 닫을까요?";
export const EXIT_CONFIRM_MESSAGE = "라룹이는 방에서 기다리고 있을게요.";

/** 말풍선 폭. 방 전체가 보이는 먼 카메라에서 장소를 덜 가리게 줄였다(2026-11-07). */
export const BUBBLE_WIDTH = 196;
