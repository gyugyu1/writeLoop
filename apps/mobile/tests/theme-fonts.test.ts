// 앱 글꼴(WriteLoop Sans)의 굵기 고르기. Android는 앱 글꼴에 fontWeight 700 이상을 함께 주면 기기 기본 글꼴로 바뀌므로
// 굵기는 fontFamilyFor(굵기)의 글꼴 이름으로만 준다(src/theme/fonts.ts 머리말).
import { readdirSync, readFileSync } from "fs";
import { extname, join, relative, sep } from "path";
import { fontFamilyFor, fontFiles } from "@/theme/fonts";
import { type } from "@/theme/loop-card";

const SRC_DIR = join(__dirname, "..", "src");

// 이번 글꼴 적용에서 뺀 곳: 3D 로비(그 위 글자와 로비 화면은 따로 바꾼다), 관리자 화면, 로비 메뉴 개편 중인 파일
const NOT_YET = [
  "components/lobby3d/",
  "components/lobby-hud/",
  "app/admin.tsx",
  "components/admin-feedback-metrics-card.tsx",
  "app/index.tsx",
  "components/mobile-nav-bar.tsx"
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      return sourceFiles(full);
    }
    return [".ts", ".tsx"].includes(extname(entry.name)) ? [full] : [];
  });
}

test("굵기마다 등록한 글꼴 이름을 고른다(400은 넣지 않아 Medium)", () => {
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
    "600": "WriteLoopSans-SemiBold",
    "700": "WriteLoopSans-Bold",
    "800": "WriteLoopSans-ExtraBold",
    "900": "WriteLoopSans-Black"
  });
  for (const weight of ["400", "500", "600", "700", "800", "900"] as const) {
    expect(Object.keys(fontFiles)).toContain(fontFamilyFor(weight));
  }
});

test("글자 스타일(type)은 크기·줄간격은 그대로이고 굵기를 글꼴 이름으로 준다", () => {
  expect(type).toEqual({
    mission: { fontSize: 24, lineHeight: 32, fontFamily: "WriteLoopSans-ExtraBold" },
    question: { fontSize: 17, lineHeight: 24, fontFamily: "WriteLoopSans-Bold" },
    title: { fontSize: 16, lineHeight: 22, fontFamily: "WriteLoopSans-Bold" },
    body: { fontSize: 16, lineHeight: 24, fontFamily: "WriteLoopSans-Medium" },
    button: { fontSize: 16, lineHeight: 22, fontFamily: "WriteLoopSans-Bold" },
    buttonLarge: { fontSize: 19, lineHeight: 24, fontFamily: "WriteLoopSans-ExtraBold" },
    label: { fontSize: 14, lineHeight: 20, fontFamily: "WriteLoopSans-SemiBold" },
    caption: { fontSize: 13, lineHeight: 18, fontFamily: "WriteLoopSans-Medium" }
  });
});

test("글꼴을 적용한 화면 코드에는 fontWeight가 없다", () => {
  const found = sourceFiles(SRC_DIR)
    .map((file) => relative(SRC_DIR, file).split(sep).join("/"))
    .filter((rel) => !NOT_YET.some((prefix) => rel.startsWith(prefix)))
    .flatMap((rel) =>
      readFileSync(join(SRC_DIR, rel), "utf8")
        .split("\n")
        .flatMap((line, index) => (/\bfontWeight\s*:/.test(line) ? [`${rel}:${index + 1}`] : []))
    );
  expect(found).toEqual([]);
});
