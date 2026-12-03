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
import { colors, minTouch, type } from "@/theme/loop-card";
import { HUD_LINE_WIDTH, shopHud } from "./shop-hud-style";
import { fullBalanceText } from "@/lib/lobby-top-row";

// 옷집 피팅 창(아래에서 올라오는 판). 피팅룸에 들어가 커튼이 닫히면 연다. 두 층 피팅룸이 같은 목록을 쓴다.
// 목록: 양 층에서 지금 진열 중인 상품 + 가진 옷(같은 옷이면 한 번), 부위별 아이콘 칸. 그릴 줄 모르는 옷은 뺀다.
// 칸은 옷 아이콘(서버 아이템 목록의 그림. 아직 받지 못했거나 없으면 이름 첫 글자), 짧은 이름, 표시(가진 옷·판매 준비 중·가격).
// 줄을 누르면 그 부위에 입고, 입은 줄을 다시 누르면 벗는다. 세트는 구성품을 각 부위에 입힌다(진열 해제된 구성품은 건너뛴다).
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
const COLUMNS = 3;
const TILE_GAP = 8;
const LIST_PADDING = 12;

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

/** 세트의 구성품 착장(부위 → 아이템 ID). 진열 해제된 구성품은 뺀다. */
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
  /** 세트를 입는다. */
  onOutfit: (outfitId: string) => void;
  onCancel: () => void;
  onFinish: (productIds: string[]) => void;
  /** 바깥 화면(라룹이)을 옆으로 끌 때: 돌릴 각도(라디안). 화면 폭만큼 끌면 한 바퀴. */
  onRotate?: (delta: number) => void;
  /** 돌려 보라는 안내를 보일지(처음 들어가 아직 돌리지 않았을 때). */
  showRotateHint?: boolean;
}

export default function ClothingFittingSheet({ visible, look, baseLook, equippedLook, reduceMotion, owned, onWear, onOutfit, onCancel, onFinish, onRotate, showRotateHint = false }: ClothingFittingSheetProps) {
  // 회전판: 바깥 화면을 옆으로 끈 거리만큼 라룹이를 돌린다(누르기만 해서는 닫히지 않는다)
  const { width } = useWindowDimensions();
  const [tried, setTried] = useState<Partial<WearLook> | null>(null);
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
  // 3열 칸: 판 폭에서 판 선·목록 안쪽 여백·칸 사이 간격을 뺀 만큼을 셋으로 나눈다
  const tileWidth = Math.max(88, Math.floor((width - HUD_LINE_WIDTH * 2 - LIST_PADDING * 2 - TILE_GAP * (COLUMNS - 1)) / COLUMNS));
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
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.outfitScroll} contentContainerStyle={styles.outfits}>
        {CLOTHING_OUTFITS.map((outfit) => (
          <Pressable key={outfit.id} accessibilityRole="button" style={styles.outfit} onPress={() => { setTried(outfitPieces(outfit.id, displayed)); onOutfit(outfit.id); }}>
            <Text style={styles.outfitText}>{outfit.name}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
        {SLOT_ORDER.map(({ slot, label }) => {
          const rows = items.filter((item) => item.slot === slot);
          if (rows.length === 0) return null;
          return (
            <View key={slot}>
              <View style={styles.slotHeader}>
                <Text accessibilityRole="header" style={styles.slotLabel}>
                  {label}
                </Text>
                <Text style={styles.slotCount}>{rows.length}</Text>
              </View>
              <View style={styles.grid}>
                {rows.map((item) => {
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
                      <View style={styles.tileBox}>
                        <ShopBounce event={worn && tried?.[slot] === item.id ? tried : null} reduceMotion={reduceMotion} style={styles.tileArt}>
                          {icon ? <Image source={icon} style={styles.tileImage} resizeMode="contain" /> : <Text style={styles.tileInitial}>{item.name.slice(0, 1)}</Text>}
                        </ShopBounce>
                        {wearLabel ? (
                          <View style={styles.wornBadge}>
                            <Text style={styles.wornBadgeText}>{wearLabel}</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={styles.tileName} numberOfLines={2}>
                        {item.name}
                      </Text>
                      {item.tag ? (
                        <View style={[styles.tag, kind === "owned" && styles.tagOwned, kind === "price" && styles.tagPrice]}>
                          <Text style={[styles.tagText, kind === "pending" && styles.tagTextPending]} numberOfLines={1}>
                            {item.tag}
                          </Text>
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            </View>
          );
        })}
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
  outfitScroll: {
    flexGrow: 0,
    flexShrink: 0
  },
  outfits: {
    gap: 8,
    paddingHorizontal: LIST_PADDING,
    paddingVertical: 6
  },
  outfit: {
    minHeight: minTouch,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.panel
  },
  outfitText: {
    ...type.label,
    color: colors.ink
  },
  list: {
    flex: 1
  },
  listContent: {
    paddingHorizontal: LIST_PADDING,
    paddingBottom: 12
  },
  slotHeader: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 6,
    marginTop: 12,
    marginBottom: 6
  },
  slotLabel: {
    ...type.label,
    fontFamily: fontFamilyFor("700"),
    color: colors.ink
  },
  slotCount: {
    ...type.caption,
    color: colors.inkMute
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: TILE_GAP
  },
  tile: {
    alignItems: "stretch",
    padding: 6,
    borderRadius: 14,
    borderWidth: 2.5,
    borderColor: colors.sunken,
    backgroundColor: colors.paper
  },
  // 입은 옷: 미션이 아니라 주황 대신 굵은 진갈색 선과 연한 바탕(The One Orange Rule)
  tileWorn: {
    borderColor: colors.line,
    backgroundColor: colors.panel
  },
  tileBox: {
    height: 92,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.paper
  },
  tileArt: { width: "100%", alignItems: "center" },
  tileImage: {
    width: "100%",
    height: 88
  },
  tileInitial: {
    fontSize: 26,
    fontFamily: fontFamilyFor("700"),
    color: colors.inkMute
  },
  wornBadge: {
    position: "absolute",
    top: 2,
    left: 2,
    paddingHorizontal: 8,
    minHeight: 20,
    justifyContent: "center",
    borderRadius: 999,
    backgroundColor: colors.line
  },
  wornBadgeText: {
    fontSize: 11,
    lineHeight: 15,
    color: colors.paper,
    fontFamily: fontFamilyFor("700")
  },
  tileName: {
    marginTop: 6,
    minHeight: 36,
    fontSize: 14,
    lineHeight: 18,
    color: colors.ink,
    fontFamily: fontFamilyFor("600")
  },
  // 표시 글: 누르는 것이 아니라 테두리 없는 작은 면(가진 옷은 가라앉은 면, 가격은 흰 면 + 진갈색 글자, 판매 준비 중은 흐린 글자)
  tag: {
    alignSelf: "flex-start",
    marginTop: 4,
    paddingHorizontal: 8,
    minHeight: 22,
    justifyContent: "center",
    borderRadius: 8
  },
  tagOwned: {
    backgroundColor: colors.sunken
  },
  tagPrice: {
    backgroundColor: colors.panel
  },
  tagText: {
    fontSize: 12,
    lineHeight: 16,
    color: colors.ink,
    fontFamily: fontFamilyFor("700")
  },
  tagTextPending: {
    color: colors.inkMute,
    fontFamily: fontFamilyFor("500")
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
