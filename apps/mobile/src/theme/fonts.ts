// 앱 글꼴 WriteLoop Sans. Pretendard 1.3.9에서 앱에 쓰는 글자만 남기고 이름을 바꾼 것이다(SIL OFL 1.1,
// assets/fonts/OFL-WriteLoopSans.txt). 파일은 scripts/fonts/build-writeloop-sans.py가 만든다.
//
// 굵기는 fontWeight가 아니라 굵기마다 따로 등록한 글꼴 이름으로 고른다(fontFamilyFor).
// - Android: expo-font는 한 이름에 보통 굵기 하나만 등록한다. 그 이름에 fontWeight 700 이상을 함께 주면 React Native가
//   그 이름의 굵은 판을 찾다 못 찾고 기기 기본 글꼴로 바꿔 그린다.
// - iOS: 이름 하나에 글꼴 하나라 fontWeight를 줘도 같은 글꼴이 골라지지만, 두 기기가 같게 보이도록 fontWeight를 함께 쓰지 않는다.
// 그래서 글자 스타일에는 fontWeight를 쓰지 않고 fontFamily: fontFamilyFor("700")처럼 쓴다.

/** 앱 시작 때 useFonts로 등록하는 글꼴. 키가 스타일에 쓰는 글꼴 이름이다 */
export const fontFiles = {
  "WriteLoopSans-Medium": require("@/assets/fonts/WriteLoopSans-Medium.otf"),
  "WriteLoopSans-SemiBold": require("@/assets/fonts/WriteLoopSans-SemiBold.otf"),
  "WriteLoopSans-Bold": require("@/assets/fonts/WriteLoopSans-Bold.otf"),
  "WriteLoopSans-ExtraBold": require("@/assets/fonts/WriteLoopSans-ExtraBold.otf"),
  "WriteLoopSans-Black": require("@/assets/fonts/WriteLoopSans-Black.otf")
} as const;

export type AppFontFamily = keyof typeof fontFiles;

/** 화면에서 쓰는 굵기. 400은 앱에 넣지 않아(용량) Medium으로 보인다 */
export type AppFontWeight = "400" | "500" | "600" | "700" | "800" | "900";

const familyByWeight: Record<AppFontWeight, AppFontFamily> = {
  "400": "WriteLoopSans-Medium",
  "500": "WriteLoopSans-Medium",
  "600": "WriteLoopSans-SemiBold",
  "700": "WriteLoopSans-Bold",
  "800": "WriteLoopSans-ExtraBold",
  "900": "WriteLoopSans-Black"
};

/** 굵기에 맞는 글꼴 이름. 스타일에 fontWeight 대신 fontFamily로 넣는다 */
export function fontFamilyFor(weight: AppFontWeight): AppFontFamily {
  return familyByWeight[weight];
}
