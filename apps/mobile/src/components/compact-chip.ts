import { StyleSheet } from "react-native";
import { fontFamilyFor } from "@/theme/fonts";
import { colors, minTouch, radius, space } from "@/theme/loop-card";

/**
 * 보조 액션용 얇은 알약 칩('번역 보기'·'표현 힌트'·'라룹이 찬스')이 함께 쓰는 높이·모양.
 * 칩은 30만 차지해 말풍선·답장 쓰기의 빈 간격을 줄이고, 위아래 hitSlop으로 눌림 영역 48을 지킨다.
 */
export const COMPACT_CHIP_HEIGHT = 30;

const VERTICAL_SLOP = (minTouch - COMPACT_CHIP_HEIGHT) / 2;
export const compactChipHitSlop = { top: VERTICAL_SLOP, bottom: VERTICAL_SLOP, left: space.xs, right: space.xs };

export const compactChipStyles = StyleSheet.create({
  // 테두리 있는 칩(번역 보기·표현 힌트): 크림 바탕에 1px 빈 도장 갈색 선(진갈색 2px 알약보다 한 단계 가볍다)
  chip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: space.xs,
    minHeight: COMPACT_CHIP_HEIGHT,
    maxWidth: "100%",
    paddingHorizontal: space.sm + 2,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.panel
  },
  // 펼친 상태: 가라앉은 바탕과 진갈색 1px 선으로 모양까지 달라진다
  chipOn: { backgroundColor: colors.sunken, borderColor: colors.line },
  pressed: { opacity: 0.7 },
  text: { fontSize: 13, lineHeight: 18, fontFamily: fontFamilyFor("600"), color: colors.ink, flexShrink: 1 },
  mark: { fontSize: 12, lineHeight: 18, fontFamily: fontFamilyFor("600"), color: colors.inkSoft }
});
