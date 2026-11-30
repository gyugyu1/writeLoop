// 앱 글꼴(WriteLoop Sans)은 쓰는 글자만 남긴 글꼴이라, 화면 문구에 새 한글 음절을 넣으면 그 글자만 기기 글꼴로 보일 수 있다.
// src 안의 한글 음절이 모두 글꼴에 들어 있는지 본다. 실패하면 apps/mobile/scripts/fonts/build-writeloop-sans.py를 다시 돌려
// assets/fonts의 글꼴 파일과 WriteLoopSans-charset.txt를 새로 만든다.
import { readdirSync, readFileSync } from "fs";
import { extname, join } from "path";

const MOBILE_DIR = join(__dirname, "..");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      return sourceFiles(full);
    }
    return [".ts", ".tsx", ".json"].includes(extname(entry.name)) ? [full] : [];
  });
}

test("화면 문구의 한글 음절이 모두 앱 글꼴에 들어 있다", () => {
  const covered = new Set(readFileSync(join(MOBILE_DIR, "assets/fonts/WriteLoopSans-charset.txt"), "utf8"));
  const missing = new Map<string, string>();
  for (const file of sourceFiles(join(MOBILE_DIR, "src"))) {
    for (const ch of readFileSync(file, "utf8")) {
      if (ch >= "가" && ch <= "힣" && !covered.has(ch) && !missing.has(ch)) {
        missing.set(ch, file.slice(MOBILE_DIR.length + 1));
      }
    }
  }
  expect([...missing].map(([ch, file]) => `${ch} (${file})`)).toEqual([]);
});

test("글꼴 글자 목록에 한글 완성형과 기본 라틴 글자가 있다", () => {
  const covered = new Set(readFileSync(join(MOBILE_DIR, "assets/fonts/WriteLoopSans-charset.txt"), "utf8"));
  // KS X 1001 첫 글자·끝 글자와 흔한 글자, ASCII, 자주 쓰는 문장부호
  for (const ch of ["가", "힝", "똑", "쓰", "A", "z", "0", "?", "~", "…", "·", "“", "”", "‘", "’", "→"]) {
    expect(covered.has(ch)).toBe(true);
  }
});
