import { Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore, type MutableRefObject } from "react";
import { useFrame } from "@react-three/fiber/native";
import * as THREE from "three";
import type { LobbySim } from "@/lib/lobby3d/engine";
import type { VillageBuildingId, VillageData } from "@/lib/lobby3d/village";
import type { SuggestionBoardCue } from "@/lib/lobby3d/suggestion-board";
import type { Daylight } from "@/lib/lobby3d/daylight";
import type { ClothingFloor } from "@/lib/lobby3d/clothing-shop";
import { shopDisplay, subscribeShopDisplay } from "@/lib/lobby3d/shop";
import { prefetchShopFiles, shopProductFiles } from "@/lib/lobby3d/shop-files";
import { useItemCatalog } from "@/lib/item-catalog-store";
import { useItemFiles } from "@/lib/item-files";
import type { CharacterHandle, ToonKit } from "../lobby3d-character";
import type { DaylightState } from "../lobby3d-daylight";
import type * as VillageModule from "../lobby3d-village";
import type * as ShopModule from "../lobby3d-shop";
import type * as ResidentModule from "../lobby3d-resident-interior";
import type * as ClothingModule from "../lobby3d-clothing-shop";
import type * as RoamersModule from "../village-roamers";
import type { NpcCue } from "../lobby3d-npc";
import type { NpcReaction } from "@/lib/npc-dialogue";
import type { NpcRelationshipTone } from "@/lib/types";
import type { VillageOutdoorPreview } from "./types";
import { framesSettled, warmUpScenes, warmUpStandIns } from "./warmup";

/**
 * 방이 안정되고 입력이 멈춘 뒤에 마을 모듈을 읽는다. 별도 타이머 없이 방의 기존 프레임 구독을 따른다.
 */
export function RoomVillagePrewarm(props: {
  data: VillageData; preparation: VillageModule.VillagePreparation; season: Daylight["season"]; idle: () => boolean;
}) {
  const [started, setStarted] = useState(false);
  const quietSince = useRef<number | null>(null);
  // 다시 그리기 전에 프레임이 또 와도 setState를 한 번만 부른다
  const requested = useRef(false);
  useFrame(() => {
    if (started || requested.current) return;
    if (!props.idle()) {
      quietSince.current = null;
      return;
    }
    const now = performance.now();
    quietSince.current ??= now;
    if (now - quietSince.current >= 750) {
      requested.current = true;
      setStarted(true);
    }
  });
  if (!started) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const village = require("../lobby3d-village") as typeof VillageModule;
  return (
    <village.VillageModelErrorBoundary>
      <Suspense fallback={null}><village.VillageIdleAssets {...props} /></Suspense>
    </village.VillageModelErrorBoundary>
  );
}

export function VillageLayer({
  villageData,
  preparation,
  sim,
  daylight,
  pickTargets,
  weatherStandIns,
  awayHouses,
  residentDoors,
  suggestionBoard,
  homeExterior,
  outdoorPreview,
  outdoorPreviewLive,
  onReady,
  onFailed
}: {
  villageData: VillageData;
  /** 내 집 외관 스타일(지붕·외벽·문). 바꾸면 색만 바뀐다. */
  homeExterior?: VillageModule.VillageModelProps["homeExterior"];
  /** 산책으로 비어 있는 이웃 집(밤에도 창 불빛을 켜지 않는다). */
  awayHouses?: ReadonlySet<VillageBuildingId>;
  residentDoors?: VillageModule.VillageModelProps["residentDoors"];
  /** 시청 건의 게시판 3D 단서 상태. */
  suggestionBoard?: SuggestionBoardCue;
  preparation?: VillageModule.VillagePreparation;
  sim: LobbySim;
  daylight: DaylightState;
  pickTargets: MutableRefObject<THREE.Object3D[]>;
  /** 마을 날씨의 숨은 셰이더 대역(마을에서 처음 시작할 때도 준비 표시가 가린 동안 함께 만든다) */
  weatherStandIns?: MutableRefObject<(() => THREE.Object3D[]) | null>;
  outdoorPreview?: VillageOutdoorPreview | null;
  outdoorPreviewLive?: MutableRefObject<VillageOutdoorPreview | null>;
  onReady?: () => void;
  onFailed?: () => void;
}) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const village = require("../lobby3d-village") as typeof VillageModule;
  const root = useMemo(() => new THREE.Group(), []);
  return (
    <primitive object={root}>
      <Suspense fallback={null}>
        <village.VillageNature preparation={preparation} villageData={villageData} daylight={daylight} sim={sim} outdoorPreview={outdoorPreview} outdoorPreviewLive={outdoorPreviewLive} />
        <village.VillageModelErrorBoundary onFailed={onFailed}>
          <village.VillageModel preparation={preparation} villageData={villageData} sim={sim} daylight={daylight} pickTargets={pickTargets} residentDoors={residentDoors} awayHouses={awayHouses} suggestionBoard={suggestionBoard} homeExterior={homeExterior} />
          <VillageWarmUp root={root} preparation={preparation} standIns={weatherStandIns} onReady={onReady ?? noop} />
        </village.VillageModelErrorBoundary>
      </Suspense>
    </primitive>
  );
}

const noop = () => undefined;

/** 마을을 산책하는 이웃(지금 산책 중인 이웃의 모델만 읽는다). 모델을 읽지 못하면 이웃만 빠지고 마을은 그대로다. */
export function RoamersLayer(props: RoamersModule.VillageRoamersProps) {
  const ids = useSyncExternalStore(props.roaming.subscribe, props.roaming.getOutdoorIds);
  if (ids.length === 0) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const roamers = require("../village-roamers") as typeof RoamersModule;
  return <>{ids.map(id => {
    const resident = props.roaming.roamer(id);
    return resident && (
      <roamers.VillageRoamersErrorBoundary key={id} url={roamers.ROAMER_MODELS[id]}>
        <Suspense fallback={null}>
          <roamers.VillageRoamers {...props} resident={resident} />
        </Suspense>
      </roamers.VillageRoamersErrorBoundary>
    );
  })}</>;
}

export function ResidentLayer({ onReady, onFailed, ...props }: ResidentModule.ResidentInteriorProps & { onReady?: () => void; onFailed?: () => void }) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const model = require("../lobby3d-resident-interior") as typeof ResidentModule;
  return (
    <model.ResidentInteriorErrorBoundary area={props.area} onFailed={onFailed}>
      <Suspense fallback={null}>
        <model.ResidentInteriorModel {...props} />
        <VillageWarmUp onReady={onReady ?? noop} />
      </Suspense>
    </model.ResidentInteriorErrorBoundary>
  );
}

/**
 * 마을 가구점 실내(실내 모델·아서·진열 상품과 실내 빛). 가구점 모듈은 가구점에 처음 들어올 때 불러온다.
 * 실내·아서(앱 자산)을 읽어 장면에 들어오면 마을과 같이 셰이더·그림을 미리 준비하고 알린다(VillageWarmUp). 읽지 못하면 onFailed.
 * 진열 상품 셋의 모델은 서버에서 받는다(shop-files). 기다리지 않고, 받아 둔 상품만 그 슬롯에 붙이며 받는 대로 나타난다
 * (목록에 없거나 받지 못한 상품의 슬롯은 빈다).
 */
export function ShopLayer({
  daylight,
  kit,
  outline,
  pickTargets,
  lookAt,
  npcCue,
  reaction,
  relationshipTone,
  onReady,
  onFailed
}: {
  daylight: DaylightState;
  kit: ToonKit;
  outline: number;
  pickTargets: MutableRefObject<THREE.Object3D[]>;
  lookAt: MutableRefObject<CharacterHandle | null>;
  npcCue: NpcCue;
  /** 대화창이 보낸 아서의 반응(Talk·Surprised). */
  reaction?: NpcReaction;
  /** 아서 관계 톤. */
  relationshipTone?: NpcRelationshipTone | null;
  onReady?: () => void;
  onFailed?: () => void;
}) {
  // 목록·받은 파일·진열이 바뀌면 다시 본다(받은 상품이 생기면 그 슬롯에 붙는다. 서버 진열에 새 상품이 오면 그 파일도 받는다)
  const catalog = useItemCatalog();
  useItemFiles();
  const display = useSyncExternalStore(subscribeShopDisplay, shopDisplay, shopDisplay);
  const products = shopProductFiles();
  // 진열이나 아이템 목록이 바뀌면(목록이 진열보다 늦게 와 파일 주소가 생김) 아직 없는 파일을 받는다
  useEffect(() => {
    prefetchShopFiles();
  }, [display, catalog]);
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const shop = require("../lobby3d-shop") as typeof ShopModule;
  return (
    <shop.ShopModelErrorBoundary onFailed={onFailed}>
      <Suspense fallback={null}>
        <shop.ShopModel products={products} daylight={daylight} kit={kit} outline={outline} pickTargets={pickTargets} lookAt={lookAt} npcCue={npcCue} reaction={reaction} relationshipTone={relationshipTone} />
        <VillageWarmUp onReady={onReady ?? noop} />
      </Suspense>
    </shop.ShopModelErrorBoundary>
  );
}

/** 옷집 지금 층(층을 옮기면 key가 바뀌어 새로 붙는다. 1층이면 계산대 뒤 클로이까지 함께 읽는다). 다 뜨면 가구점처럼 미리 준비한 뒤 알린다. */
export function ClothingLayer({
  floor,
  daylight,
  pickTargets,
  builtRef,
  selected,
  curtainClosed,
  fittingCut,
  kit,
  outline,
  lookAt,
  npcCue,
  reaction,
  relationshipTone,
  onReady,
  onFailed
}: {
  floor: ClothingFloor;
  daylight: DaylightState;
  pickTargets: MutableRefObject<THREE.Object3D[]>;
  builtRef: MutableRefObject<ClothingModule.BuiltClothingFloor | null>;
  selected: string | null;
  curtainClosed: boolean;
  fittingCut: boolean;
  kit: ToonKit;
  outline: number;
  lookAt: MutableRefObject<CharacterHandle | null>;
  npcCue: NpcCue;
  /** 대화창이 보낸 클로이의 반응(Talk·Surprised). */
  reaction?: NpcReaction;
  /** 클로이 관계 톤. */
  relationshipTone?: NpcRelationshipTone | null;
  onReady?: () => void;
  onFailed?: () => void;
}) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const clothing = require("../lobby3d-clothing-shop") as typeof ClothingModule;
  return (
    <clothing.ClothingFloorErrorBoundary floor={floor} onFailed={onFailed}>
      <Suspense fallback={null}>
        <clothing.ClothingFloorModel
          floor={floor}
          daylight={daylight}
          pickTargets={pickTargets}
          selected={selected}
          builtRef={builtRef}
          curtainClosed={curtainClosed}
          fittingCut={fittingCut}
          kit={kit}
          outline={outline}
          lookAt={lookAt}
          npcCue={npcCue}
          reaction={reaction}
          relationshipTone={relationshipTone}
        />
        <VillageWarmUp onReady={onReady ?? noop} />
      </Suspense>
    </clothing.ClothingFloorErrorBoundary>
  );
}

/**
 * 마을 모델을 다 읽고(같은 Suspense) 장면에 들어오면, 화면이 검게 가려진 동안 마을의 셰이더를 미리 만들고 그림을 모두 그래픽 메모리에 올린 뒤
 * (화면 밖 가게·유리·분수까지. 처음 그릴 때 하면 그 프레임들이 끊긴다), 프레임이 고르게 그려지면(방과 같은 기준) 알린다.
 * 준비를 시작하고 ROOM_SHOW_LIMIT_S가 지나면 고르지 않아도 알린다. 미리 준비에 실패해도 알린다(그때는 처음 그릴 때 준비된다).
 */
export function VillageWarmUp({ onReady, root, preparation, standIns }: {
  onReady: () => void; root?: THREE.Group; preparation?: VillageModule.VillagePreparation;
  standIns?: MutableRefObject<(() => THREE.Object3D[]) | null>;
}) {
  const state = useRef({ warmed: false, told: false, since: 0, smooth: 0, frames: 0 });
  // 형제 레이어가 마운트 후 재질과 위치 행렬을 적용한 다음 프레임부터 준비한다.
  const committed = useRef(false);
  useEffect(() => {
    committed.current = true;
    return () => { committed.current = false; };
  }, []);
  useFrame((frame, delta) => {
    const s = state.current;
    if (!committed.current || s.told) return;
    if (!s.warmed) {
      s.warmed = true;
      const timing = __DEV__ ? preparation?.timing : undefined;
      const start = timing ? performance.now() : 0;
      try {
        if (root) warmUpScenes(frame.gl, frame.camera, [root], frame.scene);
        else warmUpScenes(frame.gl, frame.camera, [frame.scene]);
        // 이미 만든 날씨 재질은 건너뛴다(방에서 먼저 만들었으면 아무것도 하지 않는다)
        warmUpStandIns(frame.gl, frame.camera, standIns?.current?.() ?? [], frame.scene);
      } catch (error) {
        console.warn("[lobby3d] 마을 셰이더·그림을 미리 준비하지 못했습니다", error);
      } finally {
        if (timing) timing.warmUpMs += performance.now() - start;
      }
      return;
    }
    if (!framesSettled(s, delta)) return;
    s.told = true;
    onReady();
  });
  return null;
}

/** 같은 Suspense 안의 부분과 함께 장면에 들어오면(모델을 다 읽으면) 알린다. */
export function Settled({ onSettled }: { onSettled: () => void }) {
  useEffect(() => {
    onSettled();
  }, [onSettled]);
  return null;
}
