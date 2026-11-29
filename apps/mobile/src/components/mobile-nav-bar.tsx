import { router, type Href } from "expo-router";
import { SymbolView } from "expo-symbols";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, lineWidth, panelShadow, radius, space } from "@/theme/loop-card";

/** 탭바가 화면 아래에서 차지하는 높이(안전 영역 제외). 스크롤 내용과 로비 아래 여백이 이 값을 쓴다 */
export const MOBILE_NAV_BOTTOM_SPACING = 72;

export type MobileNavTab = "home" | "records" | "me";

type MobileNavBarProps = {
  activeTab: MobileNavTab;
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

/**
 * 화면 아래 떠 있는 알약 모양 탭바. 로비 위 버튼처럼 크림 판에 진갈색 테두리를 두른다.
 * 고른 탭은 가라앉은 크림 알약과 진한 글자로, 나머지는 옅은 글자로 보인다(주황은 쓰지 않는다: 주 버튼 전용).
 */
export default function MobileNavBar({ activeTab }: MobileNavBarProps) {
  const insets = useSafeAreaInsets();
  const bottomPadding = insets.bottom > 0 ? Math.max(insets.bottom - 18, space.sm) : space.sm;

  return (
    <View style={[styles.shell, { paddingBottom: bottomPadding }]} pointerEvents="box-none">
      <View style={styles.bar} accessibilityRole="tablist">
        {NAV_ITEMS.map((item) => {
          const isActive = item.key === activeTab;

          return (
            <Pressable
              key={item.key}
              accessibilityRole="tab"
              accessibilityLabel={item.label}
              accessibilityState={{ selected: isActive }}
              style={({ pressed }) => [styles.button, isActive && styles.buttonActive, pressed && styles.pressed]}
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
              <SymbolView
                name={item.icon}
                size={20}
                weight="semibold"
                tintColor={isActive ? colors.ink : colors.inkMute}
              />
              <Text style={[styles.label, isActive && styles.labelActive]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: space.lg
  },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.xs,
    padding: space.xs,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    ...panelShadow
  },
  button: {
    flex: 1,
    minHeight: 52,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    gap: 2
  },
  buttonActive: {
    backgroundColor: colors.sunken
  },
  pressed: { transform: [{ scale: 0.96 }] },
  label: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600",
    color: colors.inkMute
  },
  labelActive: {
    color: colors.ink,
    fontWeight: "800"
  }
});
