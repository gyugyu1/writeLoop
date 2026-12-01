import { StyleSheet } from "react-native";
import { colors, type } from "@/theme/loop-card";

// 가게(옷집·가구점) 3D 위에 뜨는 2D 창·버튼의 모양. 로비 HUD 메뉴 판과 같은 크림 판·진갈색 선·알약 버튼이다(DESIGN.md "Lobby HUD").
// 주황은 그 창에서 지금 할 일 하나(주 버튼)에만 쓴다(The One Orange Rule). 막힌 주 버튼은 `disabled` 바탕에 `stamp-empty` 선이다.

/** HUD 판의 선 두께(HUD 메뉴 판과 같다). */
export const HUD_LINE_WIDTH = 2.5;

export const shopHud = StyleSheet.create({
  /** 3D 위에 떠 있는 판(HUD 메뉴 판과 같은 크림·선·짙은 그림자). */
  panel: {
    borderRadius: 18,
    borderWidth: HUD_LINE_WIDTH,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    shadowColor: "#000000",
    shadowOpacity: 0.45,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12
  },
  /** 주 버튼(주황 알약). */
  primary: {
    minHeight: 48,
    paddingHorizontal: 20,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accent
  },
  primaryOff: {
    borderColor: colors.stampEmpty,
    backgroundColor: colors.disabled
  },
  primaryText: { ...type.buttonLarge, color: colors.onAccent },
  primaryTextOff: { color: colors.inkMute },
  /** 보조 버튼(크림 알약). */
  secondary: {
    minHeight: 48,
    paddingHorizontal: 20,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.panel
  },
  secondaryOff: {
    borderColor: colors.stampEmpty
  },
  secondaryText: { ...type.button, color: colors.ink },
  secondaryTextOff: { color: colors.inkMute },
  /** 판 안의 작은 알약(높이 36, '빼기' 같은 줄 버튼). 누르는 칸은 hitSlop으로 48을 채운다. */
  small: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.panel
  },
  smallText: { ...type.label, color: colors.ink },
  /** 누르지 않는 상태 표(예: '가진 옷'). 알약이 아니라 테두리 없는 가라앉은 면이다(The Pill Means Press Rule). */
  tag: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.sunken
  },
  tagText: { ...type.label, color: colors.inkSoft }
});

/** 판 안 작은 알약이 48 누르기 칸을 채우는 여백. */
export const SMALL_HIT_SLOP = { top: 6, bottom: 6, left: 4, right: 4 };
