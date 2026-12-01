import { SymbolView } from "expo-symbols";
import { HUD_MAX_FONT_SCALE } from "./hud-text";
import { memo, useEffect, useMemo, useRef, type ComponentProps } from "react";
import { Animated, Easing, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { type } from "@/theme/loop-card";
import { LOBBY_HUD_ART, WOOD } from "./hud-art";

// 로비 아래 할 일 줄(시안 v8): 화면 아래를 가로지르는 나무 들보에 못이 박혀 있고, 버튼마다 그 못에 밧줄로 걸린 나무 팻말이다.
// 팻말은 못(밧줄 꼭짓점)을 축으로 천천히 흔들리고(팻말마다 박자가 조금 다르다), 누르면 살짝 눌린다.
// 팻말 그림(hud-art.ts)이 있으면 그림으로, 없으면 같은 크기·같은 축의 임시 모양으로 그린다.

type SymbolName = ComponentProps<typeof SymbolView>["name"];

export interface HangingSignItem<Id extends string> {
  id: Id;
  label: string;
  icon: SymbolName;
  /** 주 버튼(주황 팻말) */
  primary?: boolean;
}

/** 팻말 그림 크기(pt)와 밧줄 꼭짓점. 판은 아래 116×74다. */
export const SIGN_WIDTH = 116;
export const SIGN_HEIGHT = 124;
const SIGN_APEX = { x: 58, y: 3 };
const PLATE_TOP = 46;
const PLATE_HEIGHT = 74;
const BEAM_HEIGHT = 20;
const NAIL_SIZE = 14;
/** 못 그림은 14×18pt이고 머리 가운데가 (7,7)이다. */
const NAIL_ART_HEIGHT = 18;
/** 들보 위에서 못 머리 가운데까지(pt). 밧줄 꼭짓점이 여기에 걸린다(Codex 미리보기와 같다). */
const NAIL_CENTER_Y = 12;
/** 들보 조각 폭과 양 끝 마감 폭(pt). */
const BEAM_TILE_WIDTH = 120;
const BEAM_CAP_WIDTH = 12;
const SIDE_MARGIN = 12;
const MIN_GAP = 6;
/** 흔들림 폭(도)과 팻말마다의 한 번 왕복 시간·시작 위상. */
const SWAY_DEG = 2.2;
const SWAY = [
  { ms: 4000, phase: 0 },
  { ms: 4400, phase: 0.32 },
  { ms: 3800, phase: 0.68 }
] as const;
/** 팻말 글자 크기(pt, 화면 비율을 곱하기 전). 판 안쪽 폭은 108pt다.
 * 빈칸을 빼고 8자 넘는 이름('지금 생각나는 대로', Bold 14.5pt에서 약 104pt)은 한 단계 줄여(13pt, 약 93pt) 판 안에 여유 있게 한 줄로 둔다. */
const LABEL_SIZE = 14.5;
const LONG_LABEL_SIZE = 13;
const LONG_LABEL_LENGTH = 8;

export function signLabelSize(label: string) {
  return label.replace(/\s/g, "").length >= LONG_LABEL_LENGTH ? LONG_LABEL_SIZE : LABEL_SIZE;
}
/** 흔들림 곡선을 이 만큼 나눠 사인 모양을 따라가게 한다. */
const SWAY_SAMPLES = 16;

/** 화면 폭에 맞춘 팻말 줄의 자리. 좁은 화면에서는 팻말을 같은 비율로 줄인다. */
export function hangingSignLayout(width: number, count: number) {
  const scale = Math.min(1, (width - SIDE_MARGIN * 2 - MIN_GAP * (count - 1)) / (SIGN_WIDTH * count));
  const signWidth = SIGN_WIDTH * scale;
  const gap = count > 1 ? (width - SIDE_MARGIN * 2 - signWidth * count) / (count - 1) : 0;
  const signTop = NAIL_CENTER_Y - SIGN_APEX.y * scale;
  return {
    scale,
    signWidth,
    signHeight: SIGN_HEIGHT * scale,
    lefts: Array.from({ length: count }, (_, i) => SIDE_MARGIN + i * (signWidth + gap)),
    signTop,
    height: signTop + SIGN_HEIGHT * scale
  };
}

function swayRotation(progress: Animated.Value, phase: number) {
  const inputRange: number[] = [];
  const outputRange: string[] = [];
  for (let i = 0; i <= SWAY_SAMPLES; i += 1) {
    const t = i / SWAY_SAMPLES;
    inputRange.push(t);
    outputRange.push(`${(SWAY_DEG * Math.sin(2 * Math.PI * (t + phase))).toFixed(3)}deg`);
  }
  return progress.interpolate({ inputRange, outputRange });
}

/** 밧줄 한 가닥(임시 모양): 두 점을 잇는 가는 막대. */
function Rope({ from, to, scale }: { from: { x: number; y: number }; to: { x: number; y: number }; scale: number }) {
  const dx = (to.x - from.x) * scale;
  const dy = (to.y - from.y) * scale;
  const length = Math.hypot(dx, dy);
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const thickness = 3.2 * scale;
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        left: (from.x * scale + to.x * scale) / 2 - length / 2,
        top: (from.y * scale + to.y * scale) / 2 - thickness / 2,
        width: length,
        height: thickness,
        borderRadius: thickness / 2,
        backgroundColor: WOOD.rope,
        transform: [{ rotate: `${angle}deg` }]
      }}
    />
  );
}

function SignArt({ primary, pressed, scale }: { primary: boolean; pressed: boolean; scale: number }) {
  const art = primary ? (pressed ? LOBBY_HUD_ART.signOrangePressed : LOBBY_HUD_ART.signOrange) : pressed ? LOBBY_HUD_ART.signWoodPressed : LOBBY_HUD_ART.signWood;
  const width = SIGN_WIDTH * scale;
  const height = SIGN_HEIGHT * scale;
  if (art) return <Image source={art} style={{ position: "absolute", left: 0, top: 0, width, height }} resizeMode="stretch" />;
  const plateTop = PLATE_TOP * scale;
  const eyeY = PLATE_TOP + 8;
  return (
    <>
      <Rope from={SIGN_APEX} to={{ x: 15, y: eyeY }} scale={scale} />
      <Rope from={SIGN_APEX} to={{ x: 101, y: eyeY }} scale={scale} />
      <View
        style={[
          styles.plate,
          { top: plateTop, width, height: PLATE_HEIGHT * scale, borderRadius: 10 * scale },
          primary ? styles.plateOrange : styles.plateWood,
          pressed && (primary ? styles.plateOrangePressed : styles.plateWoodPressed)
        ]}
      >
        <View style={[styles.plateFoot, primary && styles.plateFootOrange]} />
      </View>
      <View style={[styles.eye, { left: 10 * scale, top: (eyeY - 4.5) * scale }]} />
      <View style={[styles.eye, { left: (SIGN_WIDTH - 19) * scale, top: (eyeY - 4.5) * scale }]} />
    </>
  );
}

interface HangingSignRowProps<Id extends string> {
  items: readonly HangingSignItem<Id>[];
  width: number;
  /** 흔들림을 돌릴지(로비가 보이고 앱이 앞에 있고 동작 줄이기가 꺼져 있을 때) */
  swaying: boolean;
  onPress: (item: HangingSignItem<Id>) => void;
  /** 지금 장소에 맞는 팻말의 강조 테두리 투명도(로비가 네이티브 쪽에서 바로 바꾼다) */
  litOpacity?: Partial<Record<Id, Animated.Value>>;
  /** 화면 읽기의 선택 상태(지금 장소에 맞는 팻말) */
  litId?: Id | null;
}

function SwayingSign<Id extends string>({
  item,
  index,
  left,
  layout,
  swaying,
  onPress,
  lit,
  selected
}: {
  item: HangingSignItem<Id>;
  index: number;
  left: number;
  layout: ReturnType<typeof hangingSignLayout>;
  swaying: boolean;
  onPress: (item: HangingSignItem<Id>) => void;
  lit?: Animated.Value;
  selected: boolean;
}) {
  const sway = SWAY[index % SWAY.length];
  const progress = useRef(new Animated.Value(0)).current;
  const rotate = useMemo(() => swayRotation(progress, sway.phase), [progress, sway.phase]);
  useEffect(() => {
    progress.setValue(0);
    if (!swaying) return undefined;
    const loop = Animated.loop(Animated.timing(progress, { toValue: 1, duration: sway.ms, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [swaying, progress, sway.ms]);
  const { scale, signWidth, signHeight } = layout;
  // 밧줄 꼭짓점을 축으로 돌린다: 가운데에서 꼭짓점까지 옮기고, 돌리고, 되돌린다
  const pivotY = SIGN_APEX.y * scale - signHeight / 2;
  const plateTop = PLATE_TOP * scale;
  const plateHeight = PLATE_HEIGHT * scale;
  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.sign,
        { left, top: layout.signTop, width: signWidth, height: signHeight },
        swaying ? { transform: [{ translateY: pivotY }, { rotate }, { translateY: -pivotY }] } : null
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={item.label}
        accessibilityState={{ selected }}
        onPress={() => onPress(item)}
        hitSlop={{ top: 4, bottom: 8, left: 2, right: 2 }}
        style={{ position: "absolute", left: 0, top: plateTop, width: signWidth, height: plateHeight }}
      >
        {({ pressed }) => (
          <View pointerEvents="none" style={{ position: "absolute", left: 0, top: -plateTop, width: signWidth, height: signHeight }}>
            <View style={pressed ? styles.pressedShift : null}>
              <View style={{ width: signWidth, height: signHeight }}>
                <SignArt primary={Boolean(item.primary)} pressed={pressed} scale={scale} />
                {lit ? (
                  <Animated.View
                    style={[styles.litRing, { top: plateTop - 4, width: signWidth + 8, height: plateHeight + 8, borderRadius: 14 * scale, opacity: lit }]}
                  />
                ) : null}
                <View style={[styles.plateContent, { top: plateTop, width: signWidth, height: plateHeight }]}>
                  <SymbolView name={item.icon} size={22 * scale} weight="bold" tintColor={item.primary ? WOOD.labelOnWood : WOOD.iconOnWood} />
                  <Text maxFontSizeMultiplier={HUD_MAX_FONT_SCALE}
                    style={[styles.label, { fontSize: signLabelSize(item.label) * scale, lineHeight: 19 * scale }, item.primary ? styles.labelPrimary : styles.labelWood]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}
                  >
                    {item.label}
                  </Text>
                </View>
              </View>
            </View>
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

function HangingSignRow<Id extends string>({ items, width, swaying, onPress, litOpacity, litId = null }: HangingSignRowProps<Id>) {
  const layout = useMemo(() => hangingSignLayout(width, items.length), [width, items.length]);
  const beamTile = LOBBY_HUD_ART.beamTile;
  return (
    <View pointerEvents="box-none" style={{ width, height: layout.height }} testID="lobby-hanging-signs">
      {beamTile ? (
        <View pointerEvents="none" style={[styles.beamBox, { left: 0, width }]}>
          {Array.from({ length: Math.ceil(Math.max(0, width - BEAM_CAP_WIDTH * 2) / BEAM_TILE_WIDTH) }, (_, i) => (
            <Image key={i} source={beamTile} style={[styles.beamTile, { left: BEAM_CAP_WIDTH + i * BEAM_TILE_WIDTH }]} />
          ))}
          {LOBBY_HUD_ART.beamCapLeft ? <Image source={LOBBY_HUD_ART.beamCapLeft} style={[styles.beamCap, { left: 0 }]} /> : null}
          {LOBBY_HUD_ART.beamCapRight ? <Image source={LOBBY_HUD_ART.beamCapRight} style={[styles.beamCap, { left: width - BEAM_CAP_WIDTH }]} /> : null}
        </View>
      ) : (
        <View pointerEvents="none" style={[styles.beamBox, styles.beam, { width: width + 12 }]}>
          <View style={styles.beamGrain} />
        </View>
      )}
      {items.map((item, index) => {
        const nailLeft = layout.lefts[index] + SIGN_APEX.x * layout.scale - NAIL_SIZE / 2;
        return LOBBY_HUD_ART.nail ? (
          <Image key={`nail-${item.id}`} source={LOBBY_HUD_ART.nail} style={[styles.nail, styles.nailArt, { left: nailLeft }]} />
        ) : (
          <View key={`nail-${item.id}`} pointerEvents="none" style={[styles.nail, { left: nailLeft }]}>
            <View style={styles.nailShine} />
          </View>
        );
      })}
      {items.map((item, index) => (
        <SwayingSign
          key={item.id}
          item={item}
          index={index}
          left={layout.lefts[index]}
          layout={layout}
          swaying={swaying}
          onPress={onPress}
          lit={litOpacity?.[item.id]}
          selected={litId === item.id}
        />
      ))}
    </View>
  );
}

export default memo(HangingSignRow) as typeof HangingSignRow;

const styles = StyleSheet.create({
  beamBox: { position: "absolute", left: -6, top: 0, height: BEAM_HEIGHT, overflow: "hidden" },
  beam: {
    borderWidth: 2.5,
    borderColor: WOOD.line,
    borderRadius: 6,
    backgroundColor: WOOD.mid,
    shadowColor: "#000000",
    shadowOpacity: 0.5,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 5 },
    elevation: 5
  },
  beamGrain: { position: "absolute", left: 0, right: 0, top: 3, height: 3, backgroundColor: "rgba(255, 235, 200, 0.3)" },
  nail: {
    position: "absolute",
    top: NAIL_CENTER_Y - NAIL_SIZE / 2,
    width: NAIL_SIZE,
    height: NAIL_SIZE,
    borderRadius: NAIL_SIZE / 2,
    borderWidth: 1.5,
    borderColor: "#2A1A0E",
    backgroundColor: "#7E6650",
    zIndex: 2,
    elevation: 6
  },
  nailArt: { height: NAIL_ART_HEIGHT, borderWidth: 0, borderRadius: 0, backgroundColor: "transparent" },
  beamTile: { position: "absolute", top: 0, width: BEAM_TILE_WIDTH, height: BEAM_HEIGHT },
  beamCap: { position: "absolute", top: 0, width: BEAM_CAP_WIDTH, height: BEAM_HEIGHT },
  nailShine: { position: "absolute", left: 2.5, top: 2, width: 4, height: 4, borderRadius: 2, backgroundColor: "#F4E6CF" },
  sign: { position: "absolute", zIndex: 1, elevation: 5 },
  plate: {
    position: "absolute",
    left: 0,
    borderWidth: 2.5,
    borderColor: WOOD.line,
    overflow: "hidden",
    shadowColor: "#000000",
    shadowOpacity: 0.5,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6
  },
  plateWood: { backgroundColor: WOOD.mid },
  plateOrange: { backgroundColor: WOOD.orange },
  plateWoodPressed: { backgroundColor: WOOD.dark },
  plateOrangePressed: { backgroundColor: WOOD.orangeDark },
  plateFoot: { position: "absolute", left: 0, right: 0, bottom: 0, height: 5, backgroundColor: "rgba(60, 25, 5, 0.3)" },
  plateFootOrange: { backgroundColor: "rgba(120, 35, 0, 0.3)" },
  eye: { position: "absolute", width: 9, height: 9, borderRadius: 4.5, borderWidth: 1.5, borderColor: "#2A1A0E", backgroundColor: WOOD.metal },
  plateContent: { position: "absolute", left: 0, alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 4 },
  label: { ...type.button, textAlign: "center" },
  labelWood: {
    color: WOOD.labelOnWood,
    textShadowColor: "rgba(60, 25, 5, 0.95)",
    textShadowOffset: { width: 0, height: -1 },
    textShadowRadius: 1
  },
  labelPrimary: {
    color: WOOD.labelOnWood,
    textShadowColor: "rgba(90, 25, 0, 0.9)",
    textShadowOffset: { width: 0, height: -1 },
    textShadowRadius: 1
  },
  pressedShift: { transform: [{ translateY: 2 }, { scale: 0.97 }] },
  litRing: { position: "absolute", left: -4, borderWidth: 3, borderColor: WOOD.glow }
});
