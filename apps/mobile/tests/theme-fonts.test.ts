// 앱 글꼴(WriteLoop Sans)의 굵기 고르기. Android는 앱 글꼴에 fontWeight 700 이상을 함께 주면 기기 기본 글꼴로 바뀌므로
// 굵기는 fontFamilyFor(굵기)의 글꼴 이름으로만 준다(src/theme/fonts.ts 머리말).
import { readdirSync, readFileSync } from "fs";
import { extname, join, relative, sep } from "path";
import { fontFamilyFor, fontFiles } from "@/theme/fonts";
import { type } from "@/theme/loop-card";

const SRC_DIR = join(__dirname, "..", "src");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      return sourceFiles(full);
    }
    return [".ts", ".tsx"].includes(extname(entry.name)) ? [full] : [];
  });
}

test("expo-font 설정과 Android 내장 파일이 앱의 굵기별 이름·원본과 일치한다", () => {
  const mobile = join(__dirname, "..");
  const { expo } = JSON.parse(readFileSync(join(mobile, "app.json"), "utf8"));
  const paths = Object.keys(fontFiles).map((family) => `./assets/fonts/${family}.otf`);
  expect(expo.plugins).toContainEqual(["expo-font", { fonts: paths }]);
  for (const path of paths) {
    expect(readFileSync(join(mobile, "android/app/src/main", path)).equals(readFileSync(join(mobile, path)))).toBe(true);
  }
});

test("굵기마다 등록한 글꼴 이름을 고른다(글꼴은 셋: 400·600은 Medium, 900은 ExtraBold)", () => {
  expect({
    "400": fontFamilyFor("400"),
    "500": fontFamilyFor("500"),
    "600": fontFamilyFor("600"),
    "700": fontFamilyFor("700"),
    "800": fontFamilyFor("800"),
    "900": fontFamilyFor("900")
  }).toEqual({
    "400": "WriteLoopSans-Medium",
    "500": "WriteLoopSans-Medium",
    "600": "WriteLoopSans-Medium",
    "700": "WriteLoopSans-Bold",
    "800": "WriteLoopSans-ExtraBold",
    "900": "WriteLoopSans-ExtraBold"
  });
  for (const weight of ["400", "500", "600", "700", "800", "900"] as const) {
    expect(Object.keys(fontFiles)).toContain(fontFamilyFor(weight));
  }
});

test("글자 스타일(type)은 크기·줄간격은 그대로이고 굵기를 글꼴 이름으로 준다", () => {
  expect(type).toEqual({
    mission: { fontSize: 24, lineHeight: 32, fontFamily: "WriteLoopSans-ExtraBold" },
    // 라룹이 말풍선 안내 제목(2026-12-01 화면 점검에서 더함)
    guide: { fontSize: 18, lineHeight: 24, fontFamily: "WriteLoopSans-Bold" },
    question: { fontSize: 17, lineHeight: 24, fontFamily: "WriteLoopSans-Bold" },
    title: { fontSize: 16, lineHeight: 22, fontFamily: "WriteLoopSans-Bold" },
    body: { fontSize: 16, lineHeight: 24, fontFamily: "WriteLoopSans-Medium" },
    cardTitle: { fontSize: 20, lineHeight: 26, fontFamily: "WriteLoopSans-ExtraBold", letterSpacing: -0.4 },
    missionSub: { fontSize: 20, lineHeight: 28, fontFamily: "WriteLoopSans-ExtraBold" },
    button: { fontSize: 16, lineHeight: 22, fontFamily: "WriteLoopSans-Bold" },
    buttonLarge: { fontSize: 19, lineHeight: 24, fontFamily: "WriteLoopSans-ExtraBold" },
    bodySm: { fontSize: 15, lineHeight: 22, fontFamily: "WriteLoopSans-Medium" },
    labelStrong: { fontSize: 15, lineHeight: 20, fontFamily: "WriteLoopSans-Bold" },
    label: { fontSize: 14, lineHeight: 20, fontFamily: "WriteLoopSans-Medium" },
    note: { fontSize: 14, lineHeight: 20, fontFamily: "WriteLoopSans-Medium" },
    caption: { fontSize: 13, lineHeight: 18, fontFamily: "WriteLoopSans-Medium" },
    captionStrong: { fontSize: 13, lineHeight: 18, fontFamily: "WriteLoopSans-Bold" },
    micro: { fontSize: 12, lineHeight: 16, fontFamily: "WriteLoopSans-Medium" }
  });
});

test("화면 코드에는 fontWeight가 없다", () => {
  const found = sourceFiles(SRC_DIR)
    .map((file) => relative(SRC_DIR, file).split(sep).join("/"))
    .flatMap((rel) =>
      readFileSync(join(SRC_DIR, rel), "utf8")
        .split("\n")
        .flatMap((line, index) => (/\bfontWeight\s*:/.test(line) ? [`${rel}:${index + 1}`] : []))
    );
  expect(found).toEqual([]);
});
