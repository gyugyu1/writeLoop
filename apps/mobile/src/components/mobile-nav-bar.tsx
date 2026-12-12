import { fontFamilyFor } from "@/theme/fonts";
import { colors, CONTROL_MAX_FONT_SCALE, lineWidth, panelShadow, radius } from "@/theme/loop-card";
import { useReportArrival } from "@/lib/report-arrival";
import { router, type Href } from "expo-router";
import { SymbolView } from "expo-symbols";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// 맨 아래 칸이 탭에 가리지 않게 스크롤 내용 아래에 두는 여백의 바탕값. 시스템 내비게이션 바(안드로이드 3버튼·제스처 바, iOS 홈 표시 막대)만큼은
// useMobileNavBottomSpacing이 더한다.
export const MOBILE_NAV_BOTTOM_SPACING = 72;

// 탭 아래 칸이 시스템 바 높이(insets.bottom)가 아니라 최소한 이만큼은 있다(안 겹치게 늘린 높이가 아니라 바탕값에 이미 들어 있는 몫)
const NAV_MIN_BOTTOM_PADDING = 6;

/**
 * 스크롤 내용 맨 아래 여백. 탭은 시스템 바 높이만큼 더 높아지므로 그만큼을 더해야 맨 아래 카드가 탭 위에 여유 있게 놓인다.
 * extra는 카드와 탭 사이에 둘 화면별 간격
 */
export function useMobileNavBottomSpacing(extra = 0) {
  const insets = useSafeAreaInsets();
  return MOBILE_NAV_BOTTOM_SPACING + extra + Math.max(insets.bottom - NAV_MIN_BOTTOM_PADDING, 0);
}

export type MobileNavTab = "home" | "records" | "report" | "me";

type MobileNavBarProps = {
  activeTab: MobileNavTab;
  /** 키보드 틀 안에서 위쪽 콘텐츠와 내비게이션의 높이를 함께 계산할 때 사용한다. */
  inFlow?: boolean;
};

type SymbolName = ComponentProps<typeof SymbolView>["name"];

type NavItem = {
  key: MobileNavTab;
  label: string;
  href: Href;
  icon: SymbolName;
};

const NAV_ITEMS: NavItem[] = [
  {
    key: "home",
    label: "홈",
    href: "/",
    icon: {
      ios: "house.fill",
      android: "home",
      web: "home"
    }
  },
  {
    key: "records",
    label: "기록",
    href: "/records",
    icon: {
      ios: "doc.text.fill",
      android: "article",
      web: "description"
    }
  },
  {
    key: "report",
    label: "리포트",
    href: "/report",
    icon: {
      ios: "chart.bar.fill",
      android: "bar_chart",
      web: "bar_chart"
    }
  },
  {
    key: "me",
    label: "내정보",
    href: "/me",
    icon: {
      ios: "person.crop.circle.fill",
      android: "person",
      web: "person"
    }
  }
];

export default function MobileNavBar({ activeTab, inFlow = false }: MobileNavBarProps) {
  const insets = useSafeAreaInsets();
  const { hasReportArrival } = useReportArrival();
  // 탭 안쪽 아래에 시스템 바 높이를 그대로 둔다: 아이콘·라벨이 안드로이드 3버튼 바나 iOS 홈 표시 막대 위로 올라오고, 시스템 바 뒤는 탭의 크림 면이 이어진다.
  // 화면은 아래 가장자리에 안전 영역을 따로 주지 않으므로(edges에서 bottom 제외) 여기서만 한 번 더한다.
  const bottomPadding = Math.max(insets.bottom, NAV_MIN_BOTTOM_PADDING);

  return (
    <View style={inFlow ? styles.inFlowShell : styles.shell}>
      <View
        accessibilityRole="tablist"
        style={[styles.bar, { paddingBottom: bottomPadding }]}
      >
        {NAV_ITEMS.map((item) => {
          const isActive = item.key === activeTab;
          // 지금 보고 있는 탭(리포트 화면)에서는 도착 점을 감춘다. 이미 그 화면에 있어 '여기로 와 보라'는 신호가 필요 없다
          const showArrival = item.key === "report" && hasReportArrival && !isActive;

          return (
            <Pressable
              key={item.key}
              accessibilityRole="tab"
              accessibilityLabel={item.label}
              accessibilityHint={showArrival ? "새 주간 리포트가 있어요" : undefined}
              accessibilityState={{ selected: isActive }}
              style={styles.button}
              onPress={() => {
                if (isActive) {
                  return;
                }

                if (router.canDismiss()) {
                  router.dismissAll();
                }

                router.replace(item.href);
              }}
            >
              <View style={[styles.iconFrame, isActive && styles.iconFrameActive]}>
                <SymbolView
                  name={item.icon}
                  size={18}
                  weight="semibold"
                  tintColor={isActive ? colors.ink : colors.inkMute}
                />
                {showArrival ? <View testID="report-tab-dot" style={styles.arrivalDot} /> : null}
              </View>
              <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={[styles.label, isActive && styles.labelActive]}>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  inFlowShell: { position: "relative" },
  shell: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 0,
    backgroundColor: "transparent"
  },
  // 도장 카드 화면과 같은 크림 판: 진갈색 2px 선, 위쪽 모서리만 둥글다. 눌려 있는 칸은 고칠 곳 바탕의 알약
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-evenly",
    paddingHorizontal: 2,
    paddingTop: 6,
    borderTopLeftRadius: radius.panel,
    borderTopRightRadius: radius.panel,
    borderWidth: lineWidth,
    borderBottomWidth: 0,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    ...panelShadow,
    shadowOffset: { width: 0, height: -3 },
    elevation: 8
  },
  button: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    paddingVertical: 2
  },
  iconFrame: {
    width: 48,
    height: 32,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "transparent"
  },
  iconFrameActive: {
    backgroundColor: colors.highlight,
    borderColor: colors.line
  },
  arrivalDot: {
    position: "absolute",
    top: -2,
    right: -1,
    width: 12,
    height: 12,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.panel,
    backgroundColor: colors.stamp
  },
  label: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fontFamilyFor("600"),
    color: colors.inkMute
  },
  labelActive: {
    color: colors.ink,
    fontFamily: fontFamilyFor("800")
  }
});
