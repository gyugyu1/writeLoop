"""Pretendard에서 앱에 넣을 글자만 남긴 WriteLoop Sans를 만든다.

원본(Pretendard 공식 배포본의 public/static/*.otf)은 저장소에 넣지 않는다. 사용자가 받아 둔 폴더를 --src로 준다.
  python -P apps/mobile/scripts/fonts/build-writeloop-sans.py --src "C:\\WriteLoop-asset\\폰트\\Pretendard-1.3.9\\public\\static"

남기는 글자: 한글 완성형 2,350자(KS X 1001), 한글 호환 자모, ASCII, 라틴-1 보충, 일반 문장부호·화살표 몇 가지,
그리고 apps/mobile/src 의 소스에 실제로 쓰인 ASCII 밖 글자 전부(2,350자 밖의 음절 포함).
화면 문구에 새 글자를 넣었는데 이 글꼴에 없으면 tests/font-charset.test.ts 가 실패한다. 그때 이 스크립트를 다시 돌린다.

SIL OFL 1.1의 Reserved Font Name "Pretendard" 때문에, 고친 글꼴의 이름(name 테이블의 family·full·PostScript 이름과
CFF 안의 이름)은 "WriteLoop Sans"로 바꾼다. 저작권·라이선스·상표·디자이너 표기는 그대로 둔다.
"""

from __future__ import annotations

import argparse
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

MOBILE_DIR = Path(__file__).resolve().parents[2]
OUT_DIR = MOBILE_DIR / "assets" / "fonts"
CHARSET_FILE = OUT_DIR / "WriteLoopSans-charset.txt"

FAMILY = "WriteLoop Sans"
PS_FAMILY = "WriteLoopSans"

# 앱이 쓰는 굵기만 넣는다(src/theme/fonts.ts 의 fontFiles 와 같아야 한다).
# 400(Regular)은 화면에서 일부러 쓰는 곳이 없어 빼고, 굵기를 안 준 글자는 Medium으로 보인다(다섯 굵기 1.7MB, 여섯이면 2MB를 넘는다)
WEIGHTS = {
    "Medium": 500,
    "SemiBold": 600,
    "Bold": 700,
    "ExtraBold": 800,
    "Black": 900,
}

SOURCE_GLOBS = ("**/*.ts", "**/*.tsx", "**/*.json")


def ks_x_1001_hangul() -> set[int]:
    """EUC-KR 0xB0A1~0xC8FE 의 한글 완성형 2,350자."""
    chars: set[int] = set()
    for lead in range(0xB0, 0xC9):
        for trail in range(0xA1, 0xFF):
            try:
                ch = bytes([lead, trail]).decode("euc-kr")
            except UnicodeDecodeError:
                continue
            if "\uac00" <= ch <= "\ud7a3":
                chars.add(ord(ch))
    return chars


def base_ranges() -> set[int]:
    chars: set[int] = set()
    chars.update(range(0x20, 0x7F))  # ASCII
    chars.update(range(0xA0, 0x100))  # 라틴-1 보충(é 같은 영어 차용어 글자, · × « » 등)
    chars.update(range(0x3131, 0x318F))  # 한글 호환 자모(ㄱ, ㅏ …)
    chars.update(range(0x2010, 0x2028))  # 대시, 따옴표 ‘’“”, •, …
    chars.update(range(0x2030, 0x203C))  # ‰ ′ ″ ‹ › ※ ‼
    chars.update([0x20A9, 0x20AC, 0x2122])  # ₩ € ™
    chars.update(range(0x2190, 0x2194))  # ← ↑ → ↓
    chars.update([0x2026, 0x00B7, 0x30FB, 0x318D])  # … · ・ ㆍ(가운데점 여러 꼴)
    chars.update([0x2713, 0x2714, 0x2715, 0x2716])  # ✓ ✔ ✕ ✖(원본에 있으면)
    chars.update([0x3001, 0x3002, 0x300C, 0x300D, 0x300E, 0x300F, 0x3008, 0x3009])  # 、。「」『』〈〉
    chars.update([0xFF5E, 0x223C, 0x301C])  # ～ ∼ 〜(물결)
    chars.update(ks_x_1001_hangul())
    return chars


def source_chars() -> set[int]:
    chars: set[int] = set()
    src = MOBILE_DIR / "src"
    for pattern in SOURCE_GLOBS:
        for path in src.glob(pattern):
            text = path.read_text(encoding="utf-8")
            chars.update(ord(ch) for ch in text if ord(ch) > 0x7E)
    return chars


def rename(font: TTFont, style: str) -> None:
    ps_name = f"{PS_FAMILY}-{style}"
    full_name = f"{FAMILY} {style}"
    name = font["name"]
    version = (name.getDebugName(5) or "").replace("Version ", "").split(";")[0]
    for record in list(name.names):
        if record.nameID == 1:
            # 원본처럼 Bold 밖의 굵기는 "WriteLoop Sans Medium" + 하위 이름 Regular 꼴로 둔다
            record.string = record.toUnicode().replace("Pretendard", FAMILY)
        elif record.nameID == 16:
            record.string = FAMILY
        elif record.nameID == 3:
            record.string = f"{version};WriteLoop;{ps_name}"
        elif record.nameID == 4:
            record.string = full_name
        elif record.nameID == 6:
            record.string = ps_name
    name.setName(
        "Modified by WriteLoop from Pretendard 1.3.9 (SIL OFL 1.1): renamed and subset "
        "(KS X 1001 Hangul, Hangul Compatibility Jamo, Latin, punctuation, app UI characters).",
        10,
        3,
        1,
        0x409,
    )
    leftover = [
        r.nameID
        for r in name.names
        if r.nameID in (1, 3, 4, 6, 16, 17) and "Pretendard" in r.toUnicode()
    ]
    if leftover:
        raise SystemExit(f"{style}: name ID {leftover} 에 Pretendard 가 남았다")

    cff = font["CFF "].cff
    cff.fontNames = [ps_name]
    top = cff.topDictIndex[0]
    top.FullName = full_name
    top.FamilyName = FAMILY


def build(src_dir: Path) -> None:
    wanted = base_ranges() | source_chars()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    covered: set[int] | None = None
    missing_in_source: set[int] = set()
    for style, weight in WEIGHTS.items():
        src_file = src_dir / f"Pretendard-{style}.otf"
        # 만든 시각을 원본 그대로 두어, 같은 원본·같은 글자면 같은 파일이 나오게 한다
        font = TTFont(src_file, recalcTimestamp=False)
        if font["OS/2"].usWeightClass != weight:
            raise SystemExit(f"{src_file.name}: 굵기 {font['OS/2'].usWeightClass}, 기대 {weight}")
        cmap = font.getBestCmap()
        unicodes = sorted(c for c in wanted if c in cmap)
        missing_in_source |= {c for c in wanted if c not in cmap}

        options = subset.Options()
        # fontTools 기본 기능(커닝, 합자, 글자 조합, 위치 맞춤)만 둔다. 스타일 세트(ss01 등) 대체 글자는 앱이 쓰지 않는다
        options.layout_features = list(subset.Options().layout_features)
        options.name_IDs = ["*"]
        options.name_languages = ["*"]
        options.notdef_outline = True
        options.hinting = False  # 휴대폰 화면에서는 힌팅이 거의 쓰이지 않고 용량만 크다
        options.desubroutinize = False
        subsetter = subset.Subsetter(options)
        subsetter.populate(unicodes=unicodes)
        subsetter.subset(font)
        rename(font, style)

        out = OUT_DIR / f"{PS_FAMILY}-{style}.otf"
        font.save(out)
        kept = set(TTFont(out).getBestCmap())
        covered = kept if covered is None else covered & kept
        print(f"{out.name}: {out.stat().st_size / 1024:.0f} KB, {len(kept)} 글자")

    assert covered is not None
    # 모든 굵기에 있는 글자 목록. tests/font-charset.test.ts 가 화면 문구를 이 목록과 맞춘다
    CHARSET_FILE.write_text("".join(chr(c) for c in sorted(covered)), encoding="utf-8")
    print(f"{CHARSET_FILE.name}: {len(covered)} 글자")
    if missing_in_source:
        shown = "".join(chr(c) for c in sorted(missing_in_source) if c > 0x7E)
        # 이모지 같은 것은 원본 Pretendard 에도 없어 기기 글꼴로 보인다
        print(f"원본에 없어 넣지 못한 글자 {len(missing_in_source)}개: {shown}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--src", required=True, type=Path, help="Pretendard public/static 폴더")
    args = parser.parse_args()
    build(args.src)


if __name__ == "__main__":
    main()
