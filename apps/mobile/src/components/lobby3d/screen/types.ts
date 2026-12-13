import type { HouseLook } from "@/lib/house-upgrade";
import { type HangingSignItem } from "@/components/lobby-hud/hanging-sign-row";
import { type StreakStatusInput } from "@/lib/streak-hero";
import { type LobbyCanvasEdit, type LobbyProjection } from "@/components/lobby3d/lobby3d-canvas";
import { type ActionType, type MarkId, type PlaceId } from "@/lib/lobby3d/engine";
import { type VillageData } from "@/lib/lobby3d/village";
import { type PetButtonKind } from "@/lib/lobby3d/pet";
import type { LearningStatus } from "@/lib/lobby3d/lobby-greeting";
import type { MirrorShop } from "@/components/appearance/mirror-sheet";
import { type WearLook, type WearState } from "@/lib/lobby3d/wear";
import type { FurnitureShop } from "@/lib/types";
import type { FurnitureInteractionEvent } from "@/lib/lobby3d/furniture-interactions";
import { type LobbyLayout, type StoredItem } from "@/lib/lobby3d/lobby-layout";
import { type NeighborId } from "@/lib/lobby3d/neighbor-house";
import type { DialogueNpcId, NpcReaction } from "@/lib/npc-dialogue";
import type { NpcVisitContext } from "@/lib/npc-visit-context";
import type { GiftHandoffRequest } from "@/lib/lobby3d/gift-handoff";

/** 편집 모드에서 그릴 것과 '완료'를 누를 수 있는지, '치우기' 버튼을 띄울지, 보관함에 든 가구(치운 순서). */
export interface EditView extends LobbyCanvasEdit {
  canFinish: boolean;
  storable: string | null;
  stored: StoredItem[];
}

/** 로비 할 일. records는 아래 팻말에는 없고 책장 장소(학습 기록 책장)의 말풍선 버튼이 쓴다. */
export type LobbyMenuId = "question" | "diary" | "thought" | "records";

export type SignMenuId = Exclude<LobbyMenuId, "records">;

/** 내정보 메뉴 한 줄(홈이 정한다: 작문 기록·내 계정(손님이면 로그인)·의견 보내기·이용 안내). */
export interface LobbyProfileMenuItem {
  key: string;
  label: string;
  icon: HangingSignItem<string>["icon"];
  onPress: () => void;
}

export interface ViewState {
  bubbleText: string;
  bubbleButton: string | null;
  place: PlaceId | null;
  idleBubble: boolean;
  /** 가구점 아서의 말풍선 글(없으면 빈 글). */
  npcText: string;
  /** 라룹이 펫의 말풍선 글(없으면 빈 글)과 버튼. */
  petText: string;
  petButton: { label: string; kind: PetButtonKind } | null;
}

/** 값 하나를 갖고, 바뀌면 구독한 부분만 다시 그리게 알리는 작은 저장소(화면 상태로 두면 화면 전체가 다시 그려진다). */
export interface Store<T> {
  get(): T;
  set(next: T): void;
  subscribe(listener: () => void): () => void;
}

export interface CameraDistance {
  viewWidth: number;
  /** 꾸미기에 들어갈 때 방이 가로로 다 보이게 잠시 물러난 거리. */
  editViewWidth: number | null;
}

export interface Lobby3dScreenProps {
  /**
   * 내 집 모습(완공 단계·장착 스타일, 인테리어 공방). 단계에 맞춰 방 크기·가구 상한이 바뀌고(8×11 ~ 11×15, 40 ~ 110개),
   * 벽지·바닥재가 방에, 외관(지붕·외벽·문)이 마을 집에 칠해진다. 없으면 방은 지금 방 그대로, 집은 Lv.1 기본 모습이다(개발 화면).
   */
  house?: HouseLook;
  /**
   * 인테리어 공방 창을 연다(브루노나 상담대를 눌러 대화창의 '집 꾸미기'를 누를 때). 홈은 창이 열린 동안 paused·inputBlocked를 켜야
   * 대화 카메라가 창이 닫힐 때까지 붙들린다(거울 창과 같다). onClosed는 창이 닫힐 때 부르고, 증축·구매·장착으로 무언가 바꿨으면 changed가 true다
   * (브루노가 놀라며 반긴다). 없으면 곧 열린다는 안내만 띄운다.
   */
  onOpenInteriorShop?: (onClosed: (changed: boolean) => void) => void;
  villageData?: VillageData;
  villageLayoutKey?: string;
  villageLayoutReady?: boolean;
  /** 시험판(동작 버튼·속도·명암·외곽선 조절). 기본은 켬(개발 화면). */
  devPanel?: boolean;
  /** 초당 프레임·동작 표시. 기본은 시험판과 같다(홈은 개발 빌드에서만 켠다). */
  showFps?: boolean;
  /** 맨 윗줄 연속 칩의 오늘 작문 상태(연속 일수·오늘 썼는지·서울 날짜). 기본은 시험판의 고정 값(1일, 오늘 씀). */
  streak?: StreakStatusInput | null;
  /** 연속 칩을 눌렀을 때(홈: 작문 기록). */
  onStreakPress?: () => void;
  /** 오른쪽 세로줄 '내정보' 메뉴의 줄. 없으면 '내정보' 버튼이 없다(개발 화면). */
  profileMenu?: readonly LobbyProfileMenuItem[];
  /** 아래 할 일 팻말을 눌렀을 때. 없으면 시험판처럼 짧은 안내만 띄운다. */
  onMenu?: (id: LobbyMenuId) => void;
  /** 장소에 도착해 말풍선 버튼을 눌렀을 때. true를 돌려주면 처리한 것이고, 아니면 장소 안내(enterMessage)를 띄운다. */
  onEnterMark?: (mark: MarkId) => boolean;
  /** 로비 인사 말풍선에 붙일 버튼(예: 이어 쓰기). 인사를 거두면 보이지 않는다. */
  idleButton?: { label: string; onPress: () => void } | null;
  /** 로비에 들어올 때의 인사. key가 바뀔 때마다 라이트루프가 이 말과 동작으로 인사한다(lobby-greeting). */
  greeting?: { line: string; action: ActionType; key: number } | null;
  /** 홈: 학습 상태. 라룹이 펫을 누르면 이 상태로 할 말(쓰기 권유·연속 칭찬·영어 팁)을 고른다. 없으면 모르는 상태의 말(쓰기 권유)이다. */
  petStatus?: LearningStatus | null;
  petDialogue?: import("@/lib/laroop-dialogue").PetDialogueData;
  petQuiet?: boolean;
  postcardDate?: string;
  /** 시트를 연 동안처럼 로비 누르기를 막을 때. */
  inputBlocked?: boolean;
  /** 장소 이름표·말풍선의 화면 좌표(로비 안내가 장소를 짚을 때 쓴다). */
  onProjection?: (projection: LobbyProjection) => void;
  /** 아래 여백. 기본은 기기 아래 안전 영역(홈은 내비게이션 바가 맡아 0). */
  bottomInset?: number;
  /** 다른 화면 아래에 깔려 있는 동안 3D 그리기를 멈춘다(그 화면이 무거워지지 않게). */
  paused?: boolean;
  /** 가구 배치. 바뀌면 방에 적용하고 다시 그린다. 없으면 지금 배치(activeLobbyLayout) 그대로다(개발 화면). 편집 모드 동안은 나올 때 적용한다. */
  layout?: LobbyLayout;
  /** 처음 지을 배치가 정해졌는지(홈이 기억해 둔 배치를 읽는 동안 false). false인 동안은 3D 방을 짓지 않고 기다린다. 없으면 true다. */
  layoutReady?: boolean;
  /** 편집 모드('꾸미기')의 저장. 있으면 방에서 오른쪽 '꾸미기' 버튼(방 꾸미기)이 보인다. 저장한 배치를 돌려주고, 실패하면 던진다. */
  onSaveLayout?: (layout: LobbyLayout) => Promise<LobbyLayout>;
  /** 편집 모드에 들어가고 나올 때(홈이 아래 탭바를 숨긴다). */
  onEditingChange?: (editing: boolean) => void;
  /** 라룹 홈쇼핑을 연다. 있고 꾸미기를 쓸 수 있으면 '꾸미기' 메뉴에 '홈쇼핑'이 보인다. */
  onOpenShop?: () => void;
  /** 룹 잔액. 숫자면 '꾸미기' 메뉴의 '홈쇼핑' 아래에 "N룹 있어요"가 보이고, 옷집 계산 창이 쓴다. null이면 모른다(불러오는 중·실패). */
  shopBalance?: number | null;
  /**
   * 홈쇼핑 '바로 놓기': key가 바뀌면 꾸미기를 열고 그 가구(보관함의 itemId)를 꺼낸 채로 시작한다.
   * 홈이 주문 뒤 배치(layout)를 먼저 넘긴 다음 렌더에서 함께 바꾼다.
   */
  placeRequest?: { key: number; itemId: string; type: string } | null;
  /** 홈: 라룹이가 입은 것(서버에 저장된 입은 아이템). 개발 화면(시험판)은 이 값 대신 '착용 시험' 버튼을 쓴다. */
  wear?: WearState;
  /** 홈: 부위 일곱마다 입은 아이템 종류(⑤). 없으면 wear의 넷을 기본 아이템으로 그린다. */
  look?: WearLook | null;
  /** 옷장의 '들어가기'(홈이 꾸미기 화면을 연다). 없으면(개발 화면) 아무것도 열지 않는다. */
  onEnterCloset?: () => void;
  /** 실내 점원 또는 거울 앞에서 홈의 거울 창을 열고, 외모 저장 성공을 점원에게 알린다. */
  onOpenMirror?: (shop: MirrorShop, onApplied: () => void) => void;
  /** 주민에게 다가가 인사를 마치면 호출한다. 대화 중에는 sequence를 늘려 표정을 재생한다. */
  onOpenNpcMission?: (npcId: DialogueNpcId, visit?: NpcVisitContext) => void;
  /** 홈이 열어 둔 이웃 미션 창의 이웃(없으면 null). 그 이웃 집 안이면 대화 카메라로 두 사람을 비추고 위 줄·아이콘·팻말·말풍선을 숨긴다. */
  missionNpc?: DialogueNpcId | null;
  npcReaction?: NpcReaction;
  /**
   * 선물 건네기 3D 효과(동물의 숲처럼 리본 선물 상자가 건너간다). id가 바뀔 때마다(새 이벤트) 지금 대화 중인 이웃(마을 산책·벤치 이웃,
   * 이웃 집 안 이웃)과 플레이어 사이에서 direction 방향으로 한 번 재생하고, 받는 사람 앞에서 톡 튀며 반짝 소리가 난다.
   * 대화 중이 아니면 무시한다. 없으면 재생하지 않는다.
   */
  giftHandoff?: GiftHandoffRequest | null;
  /**
   * 지금 마을을 산책하는 이웃(홈이 서울 날짜·시간대 스케줄로 정한다, village-roaming-schedule). 그 이웃들은 마을을 돌아다니고 집은 비어 있다
   * (문 앞에서 "지금 마을을 산책하고 있어!"만 띄우고 들어가지 못한다). 주지 않으면 아무도 산책하지 않는다(모두 집에 있다).
   */
  roamingNeighbors?: readonly NeighborId[];
  /** 오늘의 엽서 창 열기(홈의 우체통 버튼과 마을 올리버 집 앞 우체통이 함께 쓴다). 없으면(개발 화면·손님) 버튼도 우체통도 동작하지 않는다. */
  onOpenPostcard?: () => void;
  /** 오늘 엽서를 아직 열지 않았는지(우체통 버튼의 새 엽서 점) */
  postcardUnopened?: boolean;
  weeklyLetterUnopened?: boolean;
  /**
   * 마을 시청 건의 게시판 시트 열기. 게시판(또는 위에 떠 있는 표시)을 누르면 게시판 앞으로 걸어가 도착할 때(이미 가까우면 바로),
   * 게시판 앞 말풍선의 '게시판 보기'를 누를 때 부른다. 없으면 준비 중 안내만 띄운다.
   */
  onOpenSuggestionBoard?: () => void;
  /** 건의 게시판에 새 쪽지(읽지 않은 활동)가 있는지. true면 게시판 위 표시에 따뜻한 알림 점이 뜬다. */
  suggestionBoardHasActivity?: boolean;
  /** 로그인했는지. 손님이면 옷장 말풍선이 로그인 안내만 하고 버튼이 없다. 주지 않으면 로그인한 것으로 본다(개발 화면). */
  signedIn?: boolean;
  /** 홈: 가진 옷(옷장의 아이템 종류). 옷집이 가진 옷을 가린다. 주지 않거나 null이면 가진 옷이 없는 것으로 본다(개발 화면 시험판은 늘 없음). */
  ownedItems?: readonly string[] | null;
  /** 홈: 옷집 피팅룸 '끝내기'에서 가진 옷으로 바꾼 착장을 옷장에 저장한다(실패하면 거부). 개발 화면은 주지 않는다(시험 착장만 바꾼다). */
  onSaveLook?: (look: WearLook) => Promise<void>;
  /** 홈: 옷집 계산대 구매(장바구니를 한 번에 서버에 주문하고 잔액·옷장을 맞춘다). 실패하면 서버 안내 글로 거부. 개발 화면은 주지 않는다. */
  onClothingOrder?: (items: { type: string; price: number }[]) => Promise<void>;
  /** 홈: 가구점 진열을 서버에서 받는다(마을에 나갈 때·가구점에 들어갈 때). 개발 화면은 주지 않는다(처음 진열을 가격 없이 보인다). */
  onFurnitureShopLoad?: () => Promise<FurnitureShop>;
  /**
   * 홈: 가구점 계산대 구매(장바구니를 한 번에 서버에 주문하고 잔액·배치를 맞춘다). 주문 뒤 진열(읽지 못했으면 null)을 돌려준다.
   * 실패하면 서버 안내 글로 거부. 개발 화면은 주지 않는다.
   */
  onFurnitureOrder?: (items: { type: string; price: number }[]) => Promise<FurnitureShop | null>;
  /**
   * 내 방 가구 상호작용(눕기·책상에 앉기·조명 켜기/끄기·물주기, 일기 책상 '들어가기')을 할 때마다 부른다. 하루 1회 버프 API를 부르는 곳이다.
   * 조명은 끌 때도 lightOn: false로 부른다(버프는 켤 때만). 주지 않으면 3D 연출만 한다.
   */
  onFurnitureInteract?: (event: FurnitureInteractionEvent) => void | Promise<string | null | undefined | void>;
  /**
   * 방에서 Android 뒤로 키를 누르면 종료 확인 창을 띄운다(홈: 앱 스택의 첫 화면이라 뒤로 갈 곳이 없어 기기가 앱을 닫는다).
   * 주지 않으면(개발 화면처럼 스택 위에 쌓인 화면) 방에서는 뒤로 키를 가로채지 않아 내비게이션이 뒤로 간다.
   */
  confirmExitOnBack?: boolean;
}

/** 오른쪽 세로줄 둥근 버튼이 여는 메뉴. */
/** 오른쪽 둥근 버튼 줄의 자리(소지품은 메뉴 판 없이 마을에서 바로 소지품을 연다). */
export type HudMenuId = "profile" | "decorate" | "pocket" | "options";

