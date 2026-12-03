import { SymbolView } from "expo-symbols";
import { useState, type Ref } from "react";
import { Platform, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type TextStyle, type ViewStyle } from "react-native";
import { fontFamilyFor } from "@/theme/fonts";
import { colors, minTouch } from "@/theme/loop-card";

// 앱의 모든 입력 칸은 react-native의 TextInput 대신 이것을 쓴다(tests/text-font.test.ts가 확인한다).
//
// Android에서는 TextInput의 placeholder(hint)가 style의 fontFamily를 따르지 않고 기기 기본 글꼴로 그려지는 일이 있다
// (2026-11-30 폰 확인: 입력한 글자는 앱 글꼴인데 비어 있을 때의 안내 글자만 기기 글꼴, 그 기기에서는 serif로 보임).
// 원인이 RN 안쪽이라 앱에서 글꼴을 다시 지정해도 고쳐진다고 장담할 수 없어, Android에서 칸이 비어 있으면 안내 글자를
// 앱 글꼴의 <Text>로 칸 위에 겹쳐 그린다. 원래 placeholder는 그대로 넘겨(글자색만 투명) 화면 읽기 프로그램과 테스트가 읽는다.

// 바깥 묶음이 받아 가는 배치 값. 나머지(테두리, 안쪽 여백, 높이, 글자)는 입력 칸에 남긴다
const OUTER_KEYS = [
  "margin",
  "marginTop",
  "marginBottom",
  "marginLeft",
  "marginRight",
  "marginHorizontal",
  "marginVertical",
  "marginStart",
  "marginEnd",
  "flex",
  "flexGrow",
  "flexShrink",
  "flexBasis",
  "alignSelf",
  "position",
  "top",
  "bottom",
  "left",
  "right",
  "zIndex",
  "width",
  "minWidth",
  "maxWidth"
] as const;

type OuterKey = (typeof OUTER_KEYS)[number];

function num(value: unknown): number {
  return typeof value === "number" ? value : 0;
}

function splitStyle(style: TextStyle) {
  const outer: ViewStyle = {};
  const inner: TextStyle = {};
  for (const [key, value] of Object.entries(style)) {
    if ((OUTER_KEYS as readonly string[]).includes(key)) {
      (outer as Record<OuterKey, unknown>)[key as OuterKey] = value;
    } else {
      (inner as Record<string, unknown>)[key] = value;
    }
  }
  // 바깥이 늘어나면(flex) 입력 칸도 같이 늘어나게 한다
  const grows = num(style.flex) > 0 || num(style.flexGrow) > 0;
  return { outer, inner: grows ? { ...inner, flexGrow: 1 } : inner, grows };
}

/** 겹쳐 그리는 안내 글자가 입력 글자와 같은 자리에 오게 테두리와 안쪽 여백을 더한다 */
function overlayInsets(style: TextStyle) {
  const border = num(style.borderWidth);
  const padding = num(style.padding);
  const paddingH = style.paddingHorizontal ?? padding;
  const paddingV = style.paddingVertical ?? padding;
  return {
    top: num(style.borderTopWidth ?? border) + num(style.paddingTop ?? paddingV),
    bottom: num(style.borderBottomWidth ?? border) + num(style.paddingBottom ?? paddingV),
    left: num(style.borderLeftWidth ?? border) + num(style.paddingLeft ?? style.paddingStart ?? paddingH),
    right: num(style.borderRightWidth ?? border) + num(style.paddingRight ?? style.paddingEnd ?? paddingH)
  };
}

export type AppTextInputProps = TextInputProps & {
  ref?: Ref<TextInput>;
  /** 비밀번호 칸 이름을 주면 해당 칸의 보기·숨기기 버튼을 표시한다. */
  passwordToggleLabel?: string;
};

export default function AppTextInput({
  ref, style, placeholder, placeholderTextColor, value, multiline, secureTextEntry, passwordToggleLabel, ...rest
}: AppTextInputProps) {
  const [passwordVisible, setPasswordVisible] = useState(false);
  const hasToggle = secureTextEntry && !!passwordToggleLabel;
  const isAndroid = Platform.OS === "android";
  if (!isAndroid && !hasToggle) {
    return (
      <TextInput
        ref={ref}
        style={style}
        placeholder={placeholder}
        placeholderTextColor={placeholderTextColor}
        value={value}
        multiline={multiline}
        secureTextEntry={secureTextEntry}
        {...rest}
      />
    );
  }

  // Android에서는 비었을 때와 글자가 있을 때 같은 구조로 그린다. 구조가 바뀌면 입력 칸이 새로 만들어져 키보드가 닫힌다
  const flat: TextStyle = StyleSheet.flatten([style, hasToggle && styles.passwordInput]) ?? {};
  const { outer, inner, grows } = splitStyle(flat);
  const showOverlay = isAndroid && Boolean(placeholder) && !value;
  const { fontFamily, fontSize, lineHeight, letterSpacing, textAlign } = flat;
  // 값이 없는 키는 빼서(undefined가 앞 스타일의 글꼴을 지우지 않게) 입력 글자와 같은 글꼴·크기로 그린다
  const matched = Object.fromEntries(
    Object.entries({ fontFamily, fontSize, lineHeight, letterSpacing, textAlign }).filter(([, entry]) => entry !== undefined)
  ) as TextStyle;
  return (
    <View style={[outer, grows ? styles.grow : null, hasToggle && styles.passwordField]}>
      <TextInput
        ref={ref}
        style={inner}
        placeholder={placeholder}
        placeholderTextColor={isAndroid ? "transparent" : placeholderTextColor}
        value={value}
        multiline={multiline}
        secureTextEntry={hasToggle ? !passwordVisible : secureTextEntry}
        {...rest}
      />
      {showOverlay ? (
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.overlay, overlayInsets(flat), multiline ? styles.overlayTop : styles.overlayCenter]}
          testID="app-text-input-placeholder"
        >
          <Text
            style={[styles.placeholderText, matched, { color: typeof placeholderTextColor === "string" ? placeholderTextColor : colors.inkMute }]}
            numberOfLines={multiline ? undefined : 1}
          >
            {placeholder}
          </Text>
        </View>
      ) : null}
      {hasToggle ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${passwordToggleLabel} ${passwordVisible ? "숨기기" : "보기"}`}
          accessibilityState={{ selected: passwordVisible }}
          onPress={() => setPasswordVisible((visible) => !visible)}
          style={styles.passwordToggle}
        >
          <SymbolView
            name={passwordVisible
              ? { ios: "eye.slash", android: "visibility_off", web: "visibility_off" }
              : { ios: "eye", android: "visibility", web: "visibility" }}
            size={20}
            tintColor={colors.ink}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flexDirection: "column" },
  passwordField: { minHeight: minTouch },
  passwordInput: { paddingRight: minTouch },
  passwordToggle: {
    position: "absolute",
    right: 0,
    top: 0,
    bottom: 0,
    width: minTouch,
    minHeight: minTouch,
    alignItems: "center",
    justifyContent: "center"
  },
  overlay: { position: "absolute" },
  overlayTop: { justifyContent: "flex-start" },
  overlayCenter: { justifyContent: "center" },
  // 입력 칸 style에 글꼴이 없을 때 쓰는 앱 기본 글꼴. 입력 칸의 글꼴이 있으면 matched가 덮는다
  placeholderText: { fontFamily: fontFamilyFor("500") }
});
