import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Image, PanResponder, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import ShopBounce from "./shop-bounce";
import LobbySheet from "@/components/home/lobby-sheet";
import { catalogItem, useItemCatalog } from "@/lib/item-catalog-store";
import { useItemFiles } from "@/lib/item-files";
import { wearableIcon } from "@/lib/lobby3d/wearable-icons";
import { CLOTHING_OUTFITS, CLOTHING_PRODUCTS, clothingCart, clothingCartBlock, clothingDisplayed, subscribeClothingCart, subscribeClothingDisplay, type ClothingProduct } from "@/lib/lobby3d/clothing-stock";
import { BODY_WEARABLES, isWearableDrawable, wearableLabel, wearableSlotOf, type WearLook } from "@/lib/lobby3d/wear";
import type { WardrobeSlot } from "@/lib/types";
import { fontFamilyFor } from "@/theme/fonts";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import { HUD_LINE_WIDTH, shopHud } from "./shop-hud-style";
import { fullBalanceText } from "@/lib/lobby-top-row";

// 옷집 피팅 창(아래에서 올라오는 판). 피팅룸에 들어가 커튼이 닫히면 연다. 두 층 피팅룸이 같은 목록을 쓴다.
// 목록: 양 층에서 지금 진열 중인 상품 + 가진 옷(같은 옷이면 한 번), 부위별 아이콘 칸. 그릴 줄 모르는 옷은 뺀다.
// 위쪽에 부위 탭(모자·상의…)이 있고 '전체'는 없다. 늘 한 부위가 골라져 있어 그 부위의 옷만 4열 작은 칸으로 보인다.
// 칸은 옷 아이콘(서버 아이템 목록의 그림. 아직 받지 못했거나 없으면 이름 첫 글자), 한 줄 이름, 표시(가진 옷·판매 준비 중·가격).
// 칸을 누르면 그 부위에 입고, 입은 칸을 다시 누르면 벗는다.
// 착장은 로비 화면이 임시로 들고 있다. 나갈 때 담을 상품과 합계를 아래 버튼 줄에 보이고, 가운데 옷 목록만 스크롤한다.
// 창은 화면 아래쪽만 덮고 바깥 판을 어둡게 하지 않는다(위쪽에 라룹이가 입은 모습이 보인다).


const SLOT_ORDER: readonly { slot: WardrobeSlot; label: string }[] = [
  { slot: "hat", label: "모자" },
  { slot: "top", label: "상의" },
  { slot: "bottom", label: "하의" },
  { slot: "shoes", label: "신발" },
  { slot: "face", label: "얼굴장식" },
  { slot: "back", label: "등장식" },
  { slot: "accessory", label: "액세서리" }
];

const SHEET_HEIGHT = "52%";
const COLUMNS = 4;
const TILE_GAP = 6;
const LIST_PADDING = 12;
const TILE_PADDING = 4;
const TILE_BORDER = 2;
/** 칸 폭 대비 아이콘 상자 높이(좁은 폭에서도 한 화면에 두세 줄이 보이도록 거의 정사각). */
const ART_RATIO = 0.8;

type TagKind = "owned" | "price" | "pending";

/** 표시 글의 종류(모양을 가른다). */
function tagKind(tag: string | null): TagKind {
  if (tag === "가진 옷") return "owned";
  if (tag === "판매 준비 중") return "pending";
  return "price";
}

/** 피팅 목록 한 줄: 착장에 쓰는 아이템 ID(서버 아이템 목록의 id), 이름, 부위, 표시 글. */
export interface FittingItem {
  id: string;
  name: string;
  slot: WardrobeSlot;
  tag: string | null;
}

/** 진열 상품의 착장 아이템 ID: 등록된 옷은 카탈로그 ID, 미등록은 상품 ID(서버 목록에 같은 id로 있다). */
export function fittingItemId(product: ClothingProduct): string {
  return product.catalogId ?? product.id;
}

/** 가진 옷인지(옷장에 있거나 처음부터 가진 옷). */
export function ownsWearable(id: string, owned: ReadonlySet<string>): boolean {
  return owned.has(id) || BODY_WEARABLES.has(id);
}

/** 피팅 목록: 진열 중인 상품(stock.json 순서) 다음에 가진 옷. 같은 옷은 한 번, 그릴 줄 모르는 옷은 뺀다. */
export function fittingItems(displayed: Readonly<Record<string, boolean>>, owned: ReadonlySet<string>): FittingItem[] {
  const items: FittingItem[] = [];
  const seen = new Set<string>();
  const tagOf = (id: string, registered: boolean) => {
    if (ownsWearable(id, owned)) return "가진 옷";
    if (!registered) return "판매 준비 중";
    const price = catalogItem(id)?.price;
    return typeof price === "number" ? fullBalanceText(price) : null;
  };
  for (const product of CLOTHING_PRODUCTS) {
    if (!displayed[product.id]) continue;
    const id = fittingItemId(product);
    if (seen.has(id) || !isWearableDrawable(id)) continue;
    seen.add(id);
    items.push({ id, name: product.name, slot: wearableSlotOf(id) ?? product.slot, tag: tagOf(id, product.catalogId !== null) });
  }
  for (const id of owned) {
    if (seen.has(id) || !isWearableDrawable(id)) continue;
    const slot = wearableSlotOf(id);
    if (!slot) continue;
    seen.add(id);
    items.push({ id, name: wearableLabel(id), slot, tag: "가진 옷" });
  }
  return items;
}

/** 세트의 구성품 착장(부위 → 아이템 ID). 진열 해제된 구성품은 뺀다. 피팅룸에는 세트 버튼이 없지만 로비 화면이 아직 가져다 쓴다. */
export function outfitPieces(outfitId: string, displayed: Readonly<Record<string, boolean>>): Partial<WearLook> {
  const outfit = CLOTHING_OUTFITS.find((o) => o.id === outfitId);
  const pieces: Partial<WearLook> = {};
  if (!outfit) return pieces;
  for (const itemId of outfit.itemIds) {
    const product = CLOTHING_PRODUCTS.find((p) => p.id === itemId);
    if (!product || !displayed[product.id]) continue;
    const id = fittingItemId(product);
    pieces[wearableSlotOf(id) ?? product.slot] = id;
  }
  return pieces;
}

interface ClothingFittingSheetProps {
  visible: boolean;
  /** 지금 임시 착장. */
  look: WearLook;
  baseLook: WearLook;
  equippedLook: WearLook;
  reduceMotion: boolean;
  owned: ReadonlySet<string>;
  /** 그 부위에 입는다(null이면 벗는다). */
  onWear: (slot: WardrobeSlot, id: string | null) => void;
  /** 옛 세트 버튼용(피팅룸에서 세트 버튼을 없애 더는 부르지 않는다). */
  onOutfit?: (outfitId: string) => void;
  onCancel: () => void;
  onFinish: (productIds: string[]) => void;
  /** 바깥 화면(라룹이)을 옆으로 끌 때: 돌릴 각도(라디안). 화면 폭만큼 끌면 한 바퀴. */
  onRotate?: (delta: number) => void;
  /** 돌려 보라는 안내를 보일지(처음 들어가 아직 돌리지 않았을 때). */
  showRotateHint?: boolean;
}

export default function ClothingFittingSheet({ visible, look, baseLook, equippedLook, reduceMotion, owned, onWear, onCancel, onFinish, onRotate, showRotateHint = false }: ClothingFittingSheetProps) {
  // 회전판: 바깥 화면을 옆으로 끈 거리만큼 라룹이를 돌린다(누르기만 해서는 닫히지 않는다)
  const { width } = useWindowDimensions();
  const [tried, setTried] = useState<Partial<WearLook> | null>(null);
  const [chosenSlot, setChosenSlot] = useState<WardrobeSlot | null>(null);
  const rotateRef = useRef(onRotate);
  rotateRef.current = onRotate;
  const widthRef = useRef(width);
  widthRef.current = width;
  const lastX = useRef(0);
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => {
          lastX.current = event.nativeEvent.pageX;
        },
        onPanResponderMove: (event) => {
          // 손가락이 지난번보다 옆으로 간 만큼 돌린다
          const x = event.nativeEvent.pageX;
          const step = x - lastX.current;
          lastX.current = x;
          if (step !== 0) rotateRef.current?.((step / Math.max(1, widthRef.current)) * Math.PI * 2);
        }
      }),
    []
  );
  useItemCatalog();
  // 아이콘 그림을 받으면 다시 그린다
  useItemFiles();
  const displayed = useSyncExternalStore(subscribeClothingDisplay, clothingDisplayed, clothingDisplayed);
  const items = fittingItems(displayed, owned);
  // 부위 탭: 입을 수 있는 옷이 있는 부위만. 직접 고른 탭이 없으면 입고 있는(시착 중인) 부위, 그것도 없으면 첫 부위
  const tabs = SLOT_ORDER.filter(({ slot }) => items.some((item) => item.slot === slot));
  const wornTab = tabs.find(({ slot }) => look[slot] && items.some((item) => item.slot === slot && item.id === look[slot]));
  const activeSlot = (tabs.find(({ slot }) => slot === chosenSlot) ?? wornTab ?? tabs[0])?.slot ?? null;
  const rows = activeSlot ? items.filter((item) => item.slot === activeSlot) : [];
  useSyncExternalStore(subscribeClothingCart, clothingCart, clothingCart);
  const toAdd: string[] = [];
  let total = 0;
  for (const { slot } of SLOT_ORDER) {
    const id = look[slot];
    if (!id || id === baseLook[slot] || ownsWearable(id, owned)) continue;
    const product = CLOTHING_PRODUCTS.find((p) => p.catalogId === id);
    const price = catalogItem(id)?.price;
    if (product && price != null && clothingCartBlock(product, price, false) === null && !toAdd.includes(product.id)) {
      toAdd.push(product.id);
      total += price;
    }
  }
  // 4열 칸: 판 폭에서 판 선·목록 안쪽 여백·칸 사이 간격을 뺀 만큼을 넷으로 나눈다
  const tileWidth = Math.max(64, Math.floor((width - HUD_LINE_WIDTH * 2 - LIST_PADDING * 2 - TILE_GAP * (COLUMNS - 1)) / COLUMNS));
  const artHeight = Math.round((tileWidth - (TILE_PADDING + TILE_BORDER) * 2) * ART_RATIO);
  const footer = (
    <View style={styles.footer}>
      <Text style={styles.summary}>
        {toAdd.length ? `입어 본 새 옷 ${toAdd.length}벌 · 합계 ${fullBalanceText(total)}` : "새로 담을 옷이 없어요"}
      </Text>
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" style={shopHud.secondary} onPress={onCancel}>
          <Text style={shopHud.secondaryText}>취소</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={[shopHud.primary, styles.grow]} onPress={() => onFinish(toAdd)}>
          <Text style={shopHud.primaryText}>{toAdd.length ? `${toAdd.length}벌 담고 나가기` : "피팅 마치기"}</Text>
        </Pressable>
      </View>
    </View>
  );
  // 판은 높이가 고정이고 머리 줄·아래 버튼 줄은 늘 보인다. 스크롤은 가운데 옷 목록 하나뿐이다
  return (
    <LobbySheet visible={visible} title="피팅룸" onClose={onCancel} maxHeight={SHEET_HEIGHT} dimBackdrop={false} backdropHandlers={responder.panHandlers} hud footer={footer}>
      {showRotateHint ? <Text style={styles.hint}>옆으로 밀어 돌려 보세요</Text> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist" style={styles.tabScroll} contentContainerStyle={styles.tabs}>
        {tabs.map(({ slot, label }) => {
          const on = slot === activeSlot;
          return (
            <Pressable
              key={slot}
              accessibilityRole="tab"
              accessibilityLabel={label}
              accessibilityState={{ selected: on }}
              style={[styles.tab, on && styles.tabOn]}
              onPress={() => setChosenSlot(slot)}
            >
              <Text style={[styles.tabText, on && styles.tabTextOn]}>{label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
        <View style={styles.grid}>
          {rows.map((item) => {
            const slot = item.slot;
            const worn = look[slot] === item.id;
            const wearLabel = worn ? (equippedLook[slot] === item.id ? "착용 중" : "시착 중") : null;
            const icon = wearableIcon(item.id);
            const kind = tagKind(item.tag);
            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={item.tag ? `${item.name}, ${item.tag}` : item.name}
                accessibilityValue={wearLabel ? { text: wearLabel } : undefined}
                accessibilityState={{ selected: worn }}
                style={[styles.tile, { width: tileWidth }, worn && styles.tileWorn]}
                onPress={() => {
                  setTried(worn ? null : { [slot]: item.id });
                  onWear(slot, worn ? null : item.id);
                }}
              >
                <View style={[styles.tileBox, { height: artHeight }]}>
                  <ShopBounce event={worn && tried?.[slot] === item.id ? tried : null} reduceMotion={reduceMotion} style={styles.tileArt}>
                    {icon ? <Image source={icon} style={[styles.tileImage, { height: artHeight }]} resizeMode="contain" /> : <Text style={styles.tileInitial}>{item.name.slice(0, 1)}</Text>}
                  </ShopBounce>
                  {wearLabel ? (
                    <View style={styles.wornBadge}>
                      <Text style={styles.wornBadgeText}>{wearLabel}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.tileName} numberOfLines={1}>
                  {item.name}
                </Text>
                {item.tag ? (
                  <Text style={[styles.tagText, kind === "owned" && styles.tagTextOwned, kind === "pending" && styles.tagTextPending]} numberOfLines={1}>
                    {item.tag}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </LobbySheet>
  );
}

const styles = StyleSheet.create({
  hint: {
    ...type.caption,
    paddingHorizontal: 16,
    color: colors.inkMute
  },
  tabScroll: {
    flexGrow: 0,
    flexShrink: 0
  },
  // 기록 탭·옷장 탭과 같은 잉크 채움 알약: 고른 탭은 잉크 바탕에 크림 글자
  tabs: {
    gap: space.sm,
    paddingHorizontal: LIST_PADDING,
    paddingVertical: 6
  },
  tab: {
    minHeight: minTouch,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.panel
  },
  tabOn: { backgroundColor: colors.ink },
  tabText: { ...type.label, fontFamily: fontFamilyFor("700"), color: colors.inkSoft },
  tabTextOn: { color: colors.panel },
  list: {
    flex: 1
  },
  listContent: {
    paddingHorizontal: LIST_PADDING,
    paddingTop: 4,
    paddingBottom: 12
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: TILE_GAP
  },
  tile: {
    alignItems: "stretch",
    padding: TILE_PADDING,
    borderRadius: 12,
    borderWidth: TILE_BORDER,
    borderColor: colors.sunken,
    backgroundColor: colors.paper
  },
  // 입은 옷: 미션이 아니라 주황 대신 굵은 진갈색 선과 연한 바탕(The One Orange Rule)
  tileWorn: {
    borderColor: colors.line,
    backgroundColor: colors.panel
  },
  tileBox: {
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.paper
  },
  tileArt: { width: "100%", alignItems: "center" },
  tileImage: {
    width: "100%"
  },
  tileInitial: {
    fontSize: 24,
    fontFamily: fontFamilyFor("700"),
    color: colors.inkMute
  },
  wornBadge: {
    position: "absolute",
    top: 0,
    left: 0,
    paddingHorizontal: 6,
    minHeight: 18,
    justifyContent: "center",
    borderRadius: 999,
    backgroundColor: colors.ink
  },
  wornBadgeText: {
    fontSize: 10,
    lineHeight: 14,
    color: colors.panel,
    fontFamily: fontFamilyFor("700")
  },
  tileName: {
    marginTop: 4,
    fontSize: 12,
    lineHeight: 16,
    color: colors.ink,
    fontFamily: fontFamilyFor("600")
  },
  // 표시 글: 칩 없이 작은 글자 한 줄(가진 옷은 굵은 진갈색, 가격은 보통, 판매 준비 중은 흐린 글자)
  tagText: {
    fontSize: 11,
    lineHeight: 14,
    color: colors.inkSoft,
    fontFamily: fontFamilyFor("500")
  },
  tagTextOwned: {
    color: colors.ink,
    fontFamily: fontFamilyFor("700")
  },
  tagTextPending: {
    color: colors.inkMute
  },
  footer: {
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 4
  },
  summary: { ...type.label, color: colors.ink },
  actions: { flexDirection: "row", gap: 10 },
  grow: {
    flex: 1
  }
});
