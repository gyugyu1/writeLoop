// 앱 글꼴 적용(2026-11-30) 전 화면 기록(tests/app/__fixtures__/*-before-lobby.snap.txt, 고치지 않는다)과 지금 화면을 견주는 테스트용.
// 글꼴 적용으로 굵기를 fontWeight 대신 굵기마다 다른 글꼴 이름(fontFamily)으로 주게 바뀌었다(src/theme/fonts.ts).
// - 지금 화면 쪽: 글꼴 이름을 옛 fontWeight 값으로 되돌린다(Medium은 500).
// - 옛 기록 쪽: 굵기를 주지 않았던 글자 스타일(fontSize는 있고 fontWeight가 없음)은 이제 기본 굵기 글꼴 Medium을 쓰므로 fontWeight 500을 넣는다.
// - 옛 기록 쪽: 글꼴을 굵기 셋으로 줄여(2026-11-30) 600은 Medium(500), 900은 ExtraBold(800)로 보이므로 옛 값도 그렇게 바꾼다.
// 굵기 값은 하나씩 그대로 견준다(빼거나 느슨하게 하지 않는다).

const WEIGHT_BY_FAMILY: Record<string, string> = {
  "WriteLoopSans-Medium": "500",
  "WriteLoopSans-Bold": "700",
  "WriteLoopSans-ExtraBold": "800"
};

type Node = { props: Record<string, unknown>; children: (Node | string)[] | null };

/** 지금 화면 구조의 스타일에서 앱 글꼴 이름을 옛 fontWeight로 바꾼 사본 */
export function withLegacyFontWeight<T>(node: T): T {
  const source = node as unknown as Node;
  const props: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source.props)) {
    if (key.endsWith("tyle") && value && typeof value === "object" && !Array.isArray(value)) {
      const { fontFamily, ...rest } = value as Record<string, unknown>;
      const weight = typeof fontFamily === "string" ? WEIGHT_BY_FAMILY[fontFamily] : undefined;
      if (weight && "fontWeight" in rest) {
        throw new Error(`fontFamily ${String(fontFamily)}와 fontWeight를 함께 썼다`);
      }
      props[key] = weight ? { ...rest, fontWeight: weight } : value;
    } else {
      props[key] = value;
    }
  }
  const children = source.children
    ? source.children.map((child) => (typeof child === "string" ? child : withLegacyFontWeight(child)))
    : null;
  return { ...(node as object), props, children } as T;
}

/** 옛 기록 글에서 굵기 없는 글자 스타일 묶음에 "fontWeight": "500"을 키 순서 자리에 넣는다 */
export function withLegacyDefaultWeight(snapshotText: string): string {
  const lines = snapshotText
    .split("\n")
    .map((line) => line.replace(/"fontWeight": "600"/, '"fontWeight": "500"').replace(/"fontWeight": "900"/, '"fontWeight": "800"'));
  const out: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    out.push(lines[i]);
    // 스타일 묶음은 `style={` 다음 줄의 `{`부터 같은 들여쓰기의 `}`까지다
    if (!/^\s*\w*[sS]tyle=\{$/.test(lines[i]) || !/^\s*\{$/.test(lines[i + 1] ?? "")) {
      continue;
    }
    const indent = lines[i + 1].match(/^\s*/)![0];
    let end = i + 2;
    while (end < lines.length && lines[end] !== `${indent}}`) {
      end += 1;
    }
    const body = lines.slice(i + 2, end);
    const keyIndent = `${indent}  `;
    const topKeys = body.filter((line) => line.startsWith(`${keyIndent}"`));
    const hasKey = (name: string) => topKeys.some((line) => line.startsWith(`${keyIndent}"${name}":`));
    if (hasKey("fontSize") && !hasKey("fontWeight")) {
      const insertAt = body.findIndex((line) => line.startsWith(`${keyIndent}"`) && line.slice(keyIndent.length) > '"fontWeight"');
      const added = `${keyIndent}"fontWeight": "500",`;
      if (insertAt === -1) {
        body.push(added);
      } else {
        body.splice(insertAt, 0, added);
      }
    }
    out.push(lines[i + 1], ...body);
    i = end - 1;
  }
  return out.join("\n");
}
