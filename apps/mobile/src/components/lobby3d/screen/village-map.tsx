import { memo, useLayoutEffect, useMemo, type RefObject } from "react";
import { Animated, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import SheetModal from "@/components/sheet-modal";
import RoundIconButton, { SheetCloseButton, sheetHeaderRow } from "@/components/loop-card/round-icon-button";
import { fadeSlide, useOverlayTransition } from "@/components/lobby-hud/use-overlay-transition";
import type { LobbySim } from "@/lib/lobby3d/engine";
import type { VillageBuildingId, VillageData } from "@/lib/lobby3d/village";
import { buildVillageMap, projectVillagePoint } from "@/lib/lobby3d/village-map";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import { HudEdge, useActivityHudHidden, useHudWalking } from "./activity-hud";

type MapData = ReturnType<typeof buildVillageMap>;
type FrameRef = RefObject<(() => void) | null>;
type Props = {
  data: VillageData;
  sim: LobbySim;
  frame: FrameRef;
  iconTop: number;
  open: boolean;
  reduceMotion: boolean;
  onOpen: () => void;
  onClose: () => void;
  onWalk: (id: VillageBuildingId) => void;
};

function PlayerMarker({ map, sim, size, frame, small }: {
  map: MapData; sim: LobbySim; size: number; frame: FrameRef; small: boolean;
}) {
  const marker = useMemo(() => {
    const value = () => new Animated.Value(0, { useNativeDriver: true });
    return { x: value(), y: value(), angle: value(), goalX: value(), goalY: value() };
  }, []);
  useLayoutEffect(() => {
    let x = NaN, z = NaN, heading = NaN;
    let goalX: number | undefined = NaN, goalZ: number | undefined = NaN;
    const update = () => {
      if (sim.x !== x || sim.z !== z) {
        const pos = projectVillagePoint(map.view, sim, size);
        marker.x.setValue(pos.left);
        marker.y.setValue(pos.top);
        x = sim.x;
        z = sim.z;
      }
      if (heading !== sim.heading) {
        heading = sim.heading;
        marker.angle.setValue(-heading); // heading zero points towards +z (down on this map).
      }
      const goal = sim.walkDestination;
      if (goalX !== goal?.x || goalZ !== goal?.z) {
        const pos = goal ? projectVillagePoint(map.view, goal, size) : { left: -20, top: -20 };
        marker.goalX.setValue(pos.left);
        marker.goalY.setValue(pos.top);
        goalX = goal?.x;
        goalZ = goal?.z;
      }
    };
    frame.current = update;
    update();
    return () => { frame.current = null; };
  }, [frame, map, marker, sim, size]);
  const diameter = small ? 8 : 14;
  const rotate = marker.angle.interpolate({ inputRange: [-Math.PI, Math.PI], outputRange: ["-180deg", "180deg"] });
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>
    <Animated.View style={[styles.goal, { transform: [{ translateX: marker.goalX }, { translateY: marker.goalY }] }]} />
    <Animated.View testID="village-map-player" style={[styles.dot, {
      width: diameter, height: diameter, left: -diameter / 2, top: -diameter / 2,
      transform: [{ translateX: marker.x }, { translateY: marker.y }, { rotate }]
    }]}><View style={styles.direction} /></Animated.View>
  </View>;
}

const MapDrawing = memo(function MapDrawing({ map, size, sim, frame, onWalk }: {
  map: MapData; size: number; sim: LobbySim; frame: FrameRef; onWalk?: Props["onWalk"];
}) {
  return <View style={[styles.water, { width: size, height: size }]}>
    {map.terrain.map(({ surface, ...rect }, i) => <View key={i} style={[styles.shape, rect, styles[surface]]} />)}
    {map.roads.map((rect, i) => <View key={i} style={[styles.road, rect]} />)}
    {map.bridges.map(({ axis, ...rect }, i) => <View key={i} testID={`village-map-bridge-${i}`} style={[styles.bridge, rect, axis === "x" ? styles.bridgeX : styles.bridgeZ]} />)}
    {map.pier && <View testID="village-map-pier" style={[styles.pier, map.pier]} />}
    <View testID="village-map-plaza" style={[styles.plaza, map.plaza]} />
    <View style={[styles.fountain, map.fountain]} />
    {onWalk && <BuildingLabels map={map} size={size} />}
    {map.buildings.map(({ id, label, left, top, width, height }, i) => {
      const footprint = { left, top, width, height };
      if (!onWalk) return <View key={id} style={[styles.house, footprint]} />;
      const horizontal = Math.max(0, Math.ceil((minTouch - width) / 2));
      const vertical = Math.max(0, Math.ceil((minTouch - height) / 2));
      return <Pressable key={id} accessible={false} onPress={() => onWalk(id)} testID={`map-pin-${id}`}
        hitSlop={{ left: horizontal, right: horizontal, top: vertical, bottom: vertical }}
        style={[styles.house, footprint, styles.pin]} accessibilityLabel={label}>
        <View style={styles.roof} />
        <Text allowFontScaling={false} style={styles.number}>{i + 1}</Text>
      </Pressable>;
    })}
    <PlayerMarker map={map} size={size} frame={frame} sim={sim} small={!onWalk} />
  </View>;
});

// Put names in the sea on either side. Sort each column north-to-south so nearby
// buildings keep separate labels even in the smallest viewport.
function BuildingLabels({ map, size }: { map: MapData; size: number }) {
  const ordered = [...map.buildings].sort((a, b) => a.left + a.width / 2 - (b.left + b.width / 2));
  const split = Math.ceil(ordered.length / 2);
  const labelWidth = size * 0.22;
  return [ordered.slice(0, split), ordered.slice(split)].map((column, side) =>
    column.sort((a, b) => a.top - b.top).map((building, row) => {
      const y = (row + 1) * size / (column.length + 1);
      const left = side === 0 ? 3 : size - labelWidth - 3;
      const startX = side === 0 ? left + labelWidth : left;
      const dx = building.left + building.width / 2 - startX;
      const dy = building.top + building.height / 2 - y;
      const length = Math.hypot(dx, dy);
      return <View key={building.id} testID={`map-label-${building.id}`} pointerEvents="none" style={StyleSheet.absoluteFill}>
        <View style={[styles.leader, { width: length, left: startX + (dx - length) / 2,
          top: y + dy / 2, transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }] }]} />
        <View style={[styles.mapLabel, { left, top: y - 18, width: labelWidth }]}>
          <Text maxFontSizeMultiplier={1.15} style={styles.mapLabelText}>{building.label}</Text>
        </View>
      </View>;
    })
  );
}

const MINI_SIZE = 106;

export function VillageMapHud({ data, sim, frame, iconTop, open, reduceMotion, onOpen, onClose, onWalk }: Props) {
  const walking = useHudWalking();
  const hidden = useActivityHudHidden();
  const insets = useSafeAreaInsets();
  const mini = useMemo(() => buildVillageMap(data, MINI_SIZE, 64), [data]);
  // Keep the fade in both accessibility modes. Only the slide is optional.
  const motion = useOverlayTransition(walking ? true : null, false);
  return <>
    <HudEdge edge="top" style={[styles.iconSlot, { top: iconTop }]}>
      <RoundIconButton icon={{ ios: "map.fill", android: "map", web: "map" }} accessibilityLabel="마을 지도 열기" onPress={onOpen} />
    </HudEdge>
    {!open && motion.shown && (walking || !hidden) && <Animated.View pointerEvents="none" testID="village-minimap"
      accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
      style={[styles.mini, { top: insets.top + space.sm, right: Math.max(space.md, insets.right) },
        reduceMotion ? { opacity: motion.progress } : fadeSlide(motion.progress, -12)]}>
      <MapDrawing map={mini} size={MINI_SIZE} sim={sim} frame={frame} />
    </Animated.View>}
    {open && <SheetModal testID="village-map-modal" transparent statusBarTranslucent navigationBarTranslucent animationType="fade" visible onRequestClose={onClose}>
      <MapSheetBody data={data} sim={sim} frame={frame} onWalk={onWalk} onClose={onClose} />
    </SheetModal>}
  </>;
}

function MapSheetBody({ data, sim, frame, onWalk, onClose }: Pick<Props, "data" | "sim" | "frame" | "onWalk" | "onClose">) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const size = Math.min(width - 2 * (space.lg + lineWidth), 480);
  const map = useMemo(() => buildVillageMap(data, size, 144), [data, size]);
  return <View style={[styles.scrim, { paddingTop: insets.top + space.lg }]}>
    <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onClose} />
    <View accessibilityViewIsModal style={[styles.sheet, { maxHeight: height - insets.top - space.lg, paddingBottom: insets.bottom + space.md }]}>
      <View style={styles.header}><SheetCloseButton onPress={onClose} /><Text style={styles.title}>마을 지도</Text></View>
      <ScrollView contentContainerStyle={styles.content}>
        <MapDrawing map={map} size={size} sim={sim} frame={frame} onWalk={onWalk} />
        <View style={styles.key}><View style={styles.keyDot} /><Text style={styles.hint}>내 위치 · 건물을 누르면 문 앞으로 걸어가요</Text></View>
        <View style={styles.destinations}>
          {map.buildings.map(({ id, label }, i) => <Pressable key={id} accessibilityRole="button" accessibilityLabel={label}
            onPress={() => onWalk(id)} style={({ pressed }) => [styles.destination, pressed && styles.pressed]}>
            <Text style={styles.index}>{i + 1}</Text><Text style={styles.label}>{label}</Text>
          </Pressable>)}
        </View>
      </ScrollView>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  iconSlot: { position: "absolute", left: space.md },
  mini: { position: "absolute", borderWidth: lineWidth, borderColor: colors.line, backgroundColor: colors.panel, padding: 3, borderRadius: 15 },
  scrim: { flex: 1, justifyContent: "flex-end", backgroundColor: colors.scrim },
  sheet: { backgroundColor: colors.panel, borderWidth: lineWidth, borderColor: colors.line, borderTopLeftRadius: radius.panel, borderTopRightRadius: radius.panel, paddingHorizontal: space.lg },
  header: { ...sheetHeaderRow, paddingVertical: space.md },
  title: { ...type.guide, color: colors.ink },
  content: { alignItems: "center", gap: space.sm },
  water: { backgroundColor: "#94CBD2", overflow: "hidden", borderRadius: 10 },
  shape: { position: "absolute" },
  grass: { backgroundColor: "#9ABE81" },
  sand: { backgroundColor: "#EFD9A7" },
  // 강·연못(바다 바탕보다 진한 푸른 물)과 해안 바위
  river: { backgroundColor: "#5DAFD8" },
  rock: { backgroundColor: "#7E7A73" },
  // 나무 다리(건너는 쪽 양옆에 난간 선)와 남쪽 나무 부두
  bridge: { position: "absolute", backgroundColor: "#B07A45", borderColor: "#6E4526" },
  bridgeX: { borderTopWidth: 1, borderBottomWidth: 1 },
  bridgeZ: { borderLeftWidth: 1, borderRightWidth: 1 },
  pier: { position: "absolute", backgroundColor: "#B98450", borderWidth: 1, borderColor: "#6E4526" },
  road: { position: "absolute", backgroundColor: "#DABB90" },
  plaza: { position: "absolute", backgroundColor: "#D2AD88", borderWidth: 1, borderColor: "#8D7A6B" },
  fountain: { position: "absolute", borderRadius: 999, backgroundColor: "#78ACBC", borderWidth: 1, borderColor: colors.stampEmpty },
  house: { position: "absolute", borderRadius: 2, backgroundColor: "#85503B" },
  pin: { alignItems: "center", justifyContent: "center", overflow: "visible" },
  roof: { position: "absolute", top: -2, left: -1, right: -1, height: 4, borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: colors.line },
  leader: { position: "absolute", height: StyleSheet.hairlineWidth, backgroundColor: colors.inkSoft },
  mapLabel: { position: "absolute", minHeight: 36, justifyContent: "center" },
  mapLabelText: { ...type.caption, fontSize: 12, lineHeight: 15, color: colors.ink, backgroundColor: colors.panel, borderRadius: 5, textAlign: "center", padding: 2, overflow: "hidden" },
  number: { ...type.caption, fontSize: 11, lineHeight: 13, includeFontPadding: false, color: colors.panel },
  dot: { position: "absolute", borderRadius: 999, borderWidth: 1, borderColor: colors.panel, backgroundColor: colors.accent, alignItems: "center" },
  direction: { position: "absolute", bottom: -3, width: 4, height: 4, transform: [{ rotate: "45deg" }], backgroundColor: colors.accent },
  goal: { position: "absolute", left: -3, top: -3, width: 6, height: 6, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.panel, borderRadius: 3 },
  key: { flexDirection: "row", alignItems: "center", gap: space.sm, alignSelf: "flex-start" },
  keyDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent },
  hint: { ...type.caption, color: colors.inkSoft, flexShrink: 1 },
  destinations: { width: "100%", flexDirection: "row", flexWrap: "wrap", gap: space.xs },
  destination: { flexGrow: 1, flexBasis: "47%", minHeight: minTouch, flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.sm, paddingVertical: space.xs, borderRadius: 10, backgroundColor: colors.ground },
  pressed: { backgroundColor: colors.sunken },
  index: { ...type.title, color: colors.inkSoft },
  label: { ...type.label, color: colors.ink, flexShrink: 1 }
});
