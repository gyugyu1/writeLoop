import type { HouseLook } from "@/lib/house-upgrade";
import type { MutableRefObject } from "react";
import type { LobbySim, FloorPoint, LobbyArea, PlaceId, PointerHit } from "@/lib/lobby3d/engine";
import type { PetSim } from "@/lib/lobby3d/pet";
import type { VillageBuildingId, VillageData } from "@/lib/lobby3d/village";
import type { SuggestionBoardCue } from "@/lib/lobby3d/suggestion-board";
import type { VillageRoaming } from "@/lib/lobby3d/village-roaming";
import type { ClothingFloor } from "@/lib/lobby3d/clothing-shop";
import type { WearLook, WearState } from "@/lib/lobby3d/wear";
import type { LobbyLayout } from "@/lib/lobby3d/lobby-layout";
import type { EditMark, EditWallMark, EditZone } from "@/lib/lobby3d/lobby-edit";
import type { Daylight } from "@/lib/lobby3d/daylight";
import type { GiftHandoffRequest } from "@/lib/lobby3d/gift-handoff";
import type { NpcReaction } from "@/lib/npc-dialogue";
import type { NeighborId } from "@/lib/lobby3d/neighbor-house";
import type { OutdoorPropId } from "@/lib/lobby3d/outdoor-prop-catalog";
import type * as VillageModule from "../lobby3d-village";

export interface ToonSettings {
  /** 명암 단계. 2면 거의 평평한 색면, 3이면 웹 시험본과 같다. */
  steps: 2 | 3;
  /** 외곽선 굵기 배율(1 = 웹 시험본). */
  outline: number;
}

export interface LobbyProjection {
  /** 말풍선 꼬리가 닿을 화면 좌표(라이트루프 머리 위). */
  bubble: { x: number; y: number };
  /** 장소 이름표 화면 좌표(지금 구역의 장소만). */
  labels: Partial<Record<PlaceId, { x: number; y: number }>>;
  fps: number;
}

export type LobbyPointerPhase = "down" | "move" | "up" | "cancel";

/** 편집 모드(꾸미기)에서 그릴 것. */
export interface LobbyCanvasEdit {
  /** 편집 중인 배치. 가구를 이 배치대로 옮겨 그린다(방을 다시 만들지 않는다). */
  layout: LobbyLayout;
  /** 바닥에 칠할 칸. */
  marks: EditMark[];
  /** 벽에 칠할 자리(고른 벽 가구). */
  wallMarks: EditWallMark[];
  /** 고른 가구에 딸린 장소의 구역과 서는 자리. 바닥에는 서는 자리만 노랑 점으로 보인다. */
  zone: EditZone | null;
  /** 가구를 끄는 중인지. 끄는 동안은 창밖 장면·창문 빛을 끌기 전 배치로 둔다. */
  dragging: boolean;
  /** 고른 가구. 골라진 줄 알게 띄우고 천천히 출렁이게 한다(바닥 가구는 위로, 벽 가구는 벽에서 앞으로). 그림자는 제자리다. */
  lifted: string | null;
  /** 카메라가 따라갈 점. 없으면 지금 자리에 둔다. */
  focus: FloorPoint | null;
  /** 돌리기 버튼(화면 아래)을 보일 가구. 없으면 숨긴다. */
  handle: string | null;
}

/** 마을 야외 꾸미기에서 지금 고른 소품 1개의 실시간 3D 미리보기 상태. */
export interface VillageOutdoorPreview {
  part: OutdoorPropId;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  valid: boolean;
}

export interface Lobby3dCanvasProps {
  /** 내 집 모습(완공 단계·장착 스타일). 방 벽지·바닥재와 마을 집 외관에 칠한다. 없으면 Lv.1 기본 모습. */
  house?: HouseLook;
  villageData?: VillageData;
  villageLayoutKey?: string;
  villagePreparation?: VillageModule.VillagePreparation;
  roomIdle?: () => boolean;
  sim: LobbySim;
  /** 플레이어를 따라다니는 라룹이 펫(화면이 매 프레임 진행한다). 없으면 펫을 그리지 않는다. */
  pet?: PetSim | null;
  /** 펫을 보일지(개발 화면 시험판에서 끄고 초당 프레임을 견준다). 기본은 보인다. 꾸미기·피팅 중에는 늘 숨는다. */
  petShown?: boolean;
  /** 화면 가로에 보이는 바닥 폭(칸). */
  viewWidth: number;
  toon: ToonSettings;
  /** 매 프레임. 화면이 여기서 sim을 한 단계 진행한다. */
  onFrame: (dt: number, nowMs: number) => void;
  onPointer: (phase: LobbyPointerPhase, hit: PointerHit | null, x: number, y: number) => void;
  onProject: (projection: LobbyProjection) => void;
  /**
   * 매 프레임 말풍선 꼬리가 닿을 화면 좌표와 장소 이름표 화면 좌표. 화면이 다시 그리지 않고 옮겨,
   * 말풍선·이름표가 라이트루프와 카메라를 바로 따라간다.
   */
  onOverlayFrame?: (
    bubble: { x: number; y: number },
    labels: Partial<Record<PlaceId, { x: number; y: number }>>,
    /** 옷집에서 선택한 상품의 이름표 자리(없으면 null). */
    productLabel?: { x: number; y: number } | null,
    /** 라룹이 펫 말풍선 꼬리가 닿을 화면 좌표(펫이 없거나 숨었으면 null). */
    petBubble?: { x: number; y: number } | null
  ) => void;
  /** 화면이 다른 화면 아래에 깔려 있을 때처럼 그리기를 멈출 때. */
  paused?: boolean;
  /** 대화·피팅 시트 너머로 보이는 장면은 정지 중의 속도로 그린다. */
  idleBehindSheet?: boolean;
  /** 지금 시각의 햇빛·하루의 때·계절(daylightAt). 바뀌면 방 색감·창문 빛·천장 조명·창밖이 부드럽게 따라간다. */
  daylight: Daylight;
  /**
   * 개발 화면에서 고른 시각·날씨·연출을 한 줄로 적은 것. 바뀌면 daylight가 크게 바뀐 것으로 보고 활성 속도로 넘어간다.
   * 이것과 하루의 때·날씨가 그대로인 1분 정기 갱신은 정지 속도(30FPS)로 넘어간다.
   */
  daylightSelection?: string;
  /** 개발 화면: 바뀔 때마다(0 빼고) 마을 하늘에 별똥별을 바로 하나 띄운다. */
  meteorRequest?: number;
  /** 가구 배치를 바꿀 때마다(applyLobbyLayout) 바뀌는 수. 바뀌면 가구·이름표·창문 빛을 지금 배치로 다시 만든다. */
  layoutKey?: number;
  /** 편집 모드. 있으면 라이트루프와 발밑 그림자를 숨기고, 가구를 편집 중인 배치대로 그리고, 칠할 칸을 바닥에 보인다. */
  edit?: LobbyCanvasEdit | null;
  /**
   * 편집 모드를 매 프레임 직접 읽는 곳. 있으면 edit 대신 이것을 읽는다.
   * 가구를 끄는 동안에는 3D 그리기와 누르기 처리가 자바스크립트 일꾼을 차지해 화면 다시 그리기가 밀리므로,
   * 다시 그리기를 기다리지 않고 가구·칸 칠·카메라가 바로 따라가게 한다.
   */
  editLive?: MutableRefObject<LobbyCanvasEdit | null>;
  /** 마을 야외 꾸미기 편집 중인지(땅 누르기 전용 판정·라룹이 이동 공존). */
  outdoorEditing?: boolean;
  /** 마을 야외 꾸미기에서 고른 소품 1개의 실시간 3D 미리보기. */
  outdoorPreview?: VillageOutdoorPreview | null;
  /** 마을 야외 꾸미기 미리보기를 매 프레임 직접 읽는 곳(끌기 동안 지연 없이 따라간다). */
  outdoorPreviewLive?: MutableRefObject<VillageOutdoorPreview | null>;
  /** 새 GL 장면에서 캐릭터와 현재 구역이 준비되어 처음 보일 때 한 번 알린다. */
  onRoomShown?: () => void;
  /** 이번 방문의 방과 카메라가 안정된 프레임을 그리면 알린다. */
  onRoomReady?: () => void;
  loadOutdoorTrees?: boolean;
  /**
   * 3D 장면을 새로 짓기 시작할 때마다(장면 부분이 들어올 때). 처음 한 번과, GL 화면이 버려졌다 다시 생겨 장면 전체를 새로 지을 때다
   * (Android는 다른 화면이 위에 쌓이면 아래 화면을 떼어 GL 화면을 버리고, 돌아오면 새 GL 화면에 장면을 처음부터 짓는다).
   * 새로 지은 장면이 그려지면 onRoomShown을 다시 알린다.
   */
  onSceneStart?: () => void;
  /** 바뀌면(0 빼고) 그때부터 방이 부드럽게 그려지는지 다시 세어 onRoomSettled로 알린다(꾸미기 '완료' 뒤 로딩 표시). */
  settleKey?: number;
  /** settleKey가 바뀐 뒤 연달아 ROOM_SMOOTH_FRAMES 프레임이 ROOM_SMOOTH_FRAME_S 안에 그려지거나 ROOM_SETTLE_LIMIT_S가 지나면 한 번. */
  onRoomSettled?: () => void;
  /** 지금 구역(방·마을·가구점). 마을·가구점이면 방(껍데기·가구·방 조명)을 숨기고 그 구역을 그린다. 기본은 방. */
  area?: LobbyArea;
  /** 마을 모델이 장면에 들어왔을 때(마을로 바뀔 때마다). 화면이 어두운 전환을 끝내는 때다. */
  onVillageReady?: () => void;
  /** 마을 모델을 불러오지 못했을 때. */
  onVillageFailed?: () => void;
  /** 가구점 실내 모델(실내·아서·진열 상품)이 장면에 들어왔을 때(가구점에 들어올 때마다). */
  onShopReady?: () => void;
  npcReaction?: NpcReaction;
  /**
   * 선물 건네기 3D 효과 요청(gift-handoff). id가 바뀔 때마다 지금 대화 중인 이웃과 플레이어 사이에서 그 방향으로 리본 선물 상자가 한 번 건너간다.
   * 대화 중이 아니면(혼잣말·라룹이 펫 대화 포함) 무시한다.
   */
  giftHandoff?: GiftHandoffRequest | null;
  onNeighborGreeted?: (id: NeighborId) => void;
  /** 마을을 산책하는 이웃(행동 규칙은 화면이 진행한다). 있으면 마을에서 그 이웃들만 읽어 그린다. */
  roaming?: VillageRoaming | null;
  /** 산책으로 비어 있는 이웃 집. 밤에도 창 불빛을 켜지 않는다. */
  awayHouses?: ReadonlySet<VillageBuildingId>;
  /** 시청 건의 게시판 3D 단서 상태(새 쪽지·누른 시각). 화면이 값만 바꾸고 마을 그리기가 매 프레임 읽는다. */
  suggestionBoard?: SuggestionBoardCue;
  /** 가구점 모델을 불러오지 못했을 때. */
  onShopFailed?: () => void;
  /** 옷집 지금 층의 실내 모델이 장면에 들어왔을 때(옷집에 들어올 때·층을 옮길 때마다). */
  onClothingReady?: () => void;
  /** 옷집 층 모델을 불러오지 못했을 때. */
  onClothingFailed?: () => void;
  /** 옷집에서 선택한 진열 상품(그 진열대 명패를 보이고, 이름표 자리를 onOverlayFrame으로 알린다). */
  clothingSelected?: string | null;
  /** 커튼이 닫힌 옷집 피팅룸의 층(피팅 중). null이면 열려 있다. */
  clothingCurtainClosed?: ClothingFloor | null;
  /** 피팅 중 카메라가 비출 라룹이 자리(피팅룸 안). 있으면 카메라가 그 앞에서 전신을 크게 비추고 그 피팅룸 앞면을 잘라 낸다. */
  clothingFittingFocus?: { x: number; z: number } | null;
  /** 라룹이가 입은 착용 아이템(캐릭터 꾸미기 기술 시험, 개발 화면). */
  wear?: WearState;
  /** 부위 일곱마다 입은 아이템 종류(⑤). 없으면 wear의 넷을 기본 아이템으로 그린다. */
  look?: WearLook | null;
}
