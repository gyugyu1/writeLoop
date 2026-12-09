import { SymbolView } from "expo-symbols";
import { Pressable, StyleSheet, Text } from "react-native";
import { colors, inputFrame, lineWidth, minTouch, panelShadow, radius, space, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";

// 로그인·회원가입·소셜 가입·비밀번호 찾기 화면이 함께 쓰는 모양(도장 카드 세계: 크림 판, 진갈색 테두리, 알약 버튼).
// 카카오·네이버·구글·Apple 버튼은 각 회사 지침의 모양을 지켜야 하므로 여기서 다루지 않는다(각 화면의 값 그대로).

/**
 * 로그인·비밀번호 찾기 화면의 안전 영역 가장자리. 아래도 포함해, Android edge-to-edge에서 스크롤 칸이 반투명 시스템 내비게이션 바
 * 뒤까지 이어져 글이 바 뒤로 비치지 않게 한다(아래 안전 영역만큼 틀이 줄어든다)
 */
export const AUTH_SAFE_AREA_EDGES = ["top", "left", "right", "bottom"] as const;

/** 화면 왼쪽 위 '뒤로' 알약. 글자를 함께 보여 무엇을 하는 버튼인지 바로 알게 한다 */
export function AuthBackPill({ onPress, label = "뒤로" }: { onPress: () => void; label?: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [authStyles.backPill, pressed && authStyles.pressed]}
    >
      <SymbolView
        name={{ ios: "chevron.left", android: "arrow_back", web: "arrow_back" }}
        size={18}
        weight="bold"
        tintColor={colors.ink}
      />
      <Text style={authStyles.backPillText}>{label}</Text>
    </Pressable>
  );
}

/** 체크 칸 안의 체크 표시(켜졌을 때만 그린다) */
export function AuthCheckMark() {
  return (
    <SymbolView
      name={{ ios: "checkmark", android: "check", web: "check" }}
      size={14}
      weight="bold"
      tintColor={colors.panel}
    />
  );
}

export const authStyles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.ground },
  pressed: { transform: [{ scale: 0.97 }] },
  backPill: {
    alignSelf: "flex-start",
    minHeight: minTouch,
    flexDirection: "row",
    alignItems: "center",
    gap: space.xs,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingLeft: space.md,
    paddingRight: space.lg
  },
  backPillText: { ...type.button, color: colors.ink },
  /** 화면의 큰 제목. 화면에 하나 */
  pageTitle: { ...type.mission, color: colors.ink },
  pageDescription: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  panel: {
    backgroundColor: colors.panel,
    borderWidth: lineWidth,
    borderColor: colors.line,
    borderRadius: radius.panel,
    paddingHorizontal: space.lg,
    paddingVertical: space.xl - 4,
    gap: space.lg,
    ...panelShadow
  },
  fieldGroup: { gap: space.xs + 2 },
  fieldLabel: { ...type.label, color: colors.ink, fontFamily: fontFamilyFor("700") },
  input: {
    ...inputFrame,
    ...type.body,
    minHeight: minTouch + 4,
    color: colors.ink,
    paddingHorizontal: space.lg,
    paddingVertical: space.md
  },
  inputLocked: { backgroundColor: colors.sunken, borderColor: colors.stampEmpty, color: colors.inkSoft },
  helperText: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.inkSoft },
  noticeText: { ...type.label, fontFamily: fontFamilyFor("600"), color: colors.added },
  errorText: { ...type.label, fontFamily: fontFamilyFor("600"), color: colors.removed },
  /** 주 버튼(주황 알약). 흰 글자는 큰 글자 대비만 넘으므로 19pt 굵게 */
  primaryButton: {
    minHeight: 56,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.accent,
    paddingHorizontal: space.xl
  },
  primaryButtonText: { ...type.buttonLarge, color: colors.onAccent },
  /** 보조 버튼(크림 알약) */
  secondaryButton: {
    minHeight: minTouch,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingHorizontal: space.lg
  },
  secondaryButtonText: { ...type.button, color: colors.ink },
  disabledButton: { opacity: 0.55 },
  textLink: { ...type.label, color: colors.ink, fontFamily: fontFamilyFor("700"), textDecorationLine: "underline" },
  legalLinkText: { ...type.caption, color: colors.inkMute },
  legalLinkDivider: { ...type.caption, color: colors.stampEmpty },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.stampEmpty,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.paper
  },
  checkboxActive: { borderColor: colors.line, backgroundColor: colors.line },
  checkboxLabel: { ...type.label, color: colors.ink }
});
