// 화면의 모든 글자가 앱 글꼴(WriteLoop Sans)로 보이는지 소스 코드를 읽어 확인한다.
// React Native의 <Text>·<TextInput>은 fontFamily를 주지 않으면 기기 기본 글꼴로 그린다(앱 전체 기본 글꼴을 정하는 설정이 없다).
// 그래서 src의 모든 <Text>·<TextInput>(Animated.Text 포함)이 style로 fontFamily를 받는지 본다.
// - 다른 <Text> 안에 든 <Text>는 바깥 글꼴을 물려받으므로 style이 없어도 된다.
// - style은 같은 파일의 StyleSheet.create·상수와, 다른 파일에서 가져온 상수(예: loop-card의 type)를 따라가 푼다.
//   조건으로만 붙는 스타일(cond && styles.x)은 글꼴을 준다고 치지 않는다. 풀 수 없는 style(밖에서 받은 props 등)은 실패로 친다.
// - fontFamily 값은 fontFamilyFor(굵기)나 "WriteLoopSans-…" 이름만 쓴다(다른 글꼴로 덮어쓰지 않게).
import { existsSync, readdirSync, readFileSync } from "fs";
import { dirname, extname, join, relative, resolve, sep } from "path";
import * as ts from "typescript";

const SRC_DIR = join(__dirname, "..", "src");

// 늘 다른 <Text> 안에 넣어 그리는 조각 함수. 안의 <Text>는 부르는 쪽 <Text>의 글꼴을 물려받는다(굵기도 물려받아야 해서 글꼴을 따로 주지 않는다)
const NESTED_ONLY: Record<string, string[]> = {
  "app/diary/complete.tsx": ["DiffSegments"],
  "app/practice/complete.tsx": ["DiffSegments"],
  "components/diary-entry/diary-feedback-details.tsx": ["renderDiaryDiffSegment"],
  // DiffText 안 <Text> 안에서만 부른다(형광펜 긋기로 나눈 고칠 곳 조각)
  "components/stamp-card/stamp-card-parts.tsx": ["markedPieces"]
};

type Font = "yes" | "no" | "unknown";

type Ctx = { file: string; sf: ts.SourceFile; consts: Map<string, ts.Expression[]>; imports: Map<string, { module: string; name: string }> };

const ctxCache = new Map<string, Ctx>();

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      return sourceFiles(full);
    }
    return [".ts", ".tsx"].includes(extname(entry.name)) ? [full] : [];
  });
}

function rel(file: string) {
  return relative(SRC_DIR, file).split(sep).join("/");
}

function loadCtx(file: string, code?: string): Ctx {
  const cached = ctxCache.get(file);
  if (cached) {
    return cached;
  }
  const sf = ts.createSourceFile(file, code ?? readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const consts = new Map<string, ts.Expression[]>();
  const imports = new Map<string, { module: string; name: string }>();
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      consts.set(node.name.text, [...(consts.get(node.name.text) ?? []), node.initializer]);
    }
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) && node.importClause?.namedBindings && ts.isNamedImports(node.importClause.namedBindings)) {
      for (const element of node.importClause.namedBindings.elements) {
        imports.set(element.name.text, { module: node.moduleSpecifier.text, name: (element.propertyName ?? element.name).text });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  const ctx = { file, sf, consts, imports };
  ctxCache.set(file, ctx);
  return ctx;
}

function resolveModule(from: string, module: string): string | null {
  let base: string;
  if (module.startsWith("@/")) {
    base = join(SRC_DIR, module.slice(2));
  } else if (module.startsWith(".")) {
    base = resolve(dirname(from), module);
  } else {
    return null;
  }
  for (const candidate of [`${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")]) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function unwrap(expr: ts.Expression): ts.Expression {
  let current = expr;
  while (ts.isParenthesizedExpression(current) || ts.isAsExpression(current) || ts.isSatisfiesExpression(current) || ts.isNonNullExpression(current) || ts.isTypeAssertionExpression(current)) {
    current = current.expression;
  }
  return current;
}

function combineAll(values: Font[]): Font {
  if (values.length > 0 && values.every((value) => value === "yes")) {
    return "yes";
  }
  return values.includes("unknown") ? "unknown" : "no";
}

/** 식이 가리키는 객체 리터럴(스타일 묶음)을 찾는다 */
function resolveObject(expr: ts.Expression, ctx: Ctx, depth: number): { obj: ts.ObjectLiteralExpression; ctx: Ctx } | null {
  if (depth > 12) {
    return null;
  }
  const node = unwrap(expr);
  if (ts.isObjectLiteralExpression(node)) {
    return { obj: node, ctx };
  }
  if (ts.isCallExpression(node) && node.getText(ctx.sf).startsWith("StyleSheet.create(") && node.arguments[0]) {
    return resolveObject(node.arguments[0], ctx, depth + 1);
  }
  if (ts.isIdentifier(node)) {
    const inits = ctx.consts.get(node.text);
    if (inits?.length === 1) {
      return resolveObject(inits[0], ctx, depth + 1);
    }
    const imported = ctx.imports.get(node.text);
    if (imported) {
      const target = resolveModule(ctx.file, imported.module);
      if (target) {
        const targetCtx = loadCtx(target);
        const targetInits = targetCtx.consts.get(imported.name);
        if (targetInits?.length === 1) {
          return resolveObject(targetInits[0], targetCtx, depth + 1);
        }
      }
    }
  }
  if (ts.isPropertyAccessExpression(node)) {
    const owner = resolveObject(node.expression, ctx, depth + 1);
    const property = owner && findProperty(owner.obj, node.name.text, owner.ctx);
    if (property) {
      return resolveObject(property.expr, property.ctx, depth + 1);
    }
  }
  return null;
}

/** 묶음에서 이름으로 스타일을 찾는다. 펼쳐 합친 묶음({ ...a, ...b })은 뒤에 온 것부터 찾는다 */
function findProperty(obj: ts.ObjectLiteralExpression, name: string, ctx: Ctx, depth = 0): { expr: ts.Expression; ctx: Ctx } | null {
  if (depth > 12) {
    return null;
  }
  for (const property of [...obj.properties].reverse()) {
    if (ts.isPropertyAssignment(property) && (property.name.getText(ctx.sf) === name || (ts.isStringLiteral(property.name) && property.name.text === name))) {
      return { expr: property.initializer, ctx };
    }
    if (ts.isSpreadAssignment(property)) {
      const spread = resolveObject(property.expression, ctx, depth + 1);
      const found = spread && findProperty(spread.obj, name, spread.ctx, depth + 1);
      if (found) {
        return found;
      }
    }
  }
  return null;
}

/** 스타일 식이 fontFamily를 반드시 주는지 */
function fontOf(expr: ts.Expression, ctx: Ctx, depth = 0): Font {
  if (depth > 12) {
    return "unknown";
  }
  const node = unwrap(expr);
  if (ts.isObjectLiteralExpression(node)) {
    let result: Font = "no";
    for (const property of node.properties) {
      if ((ts.isPropertyAssignment(property) || ts.isShorthandPropertyAssignment(property)) && property.name.getText(ctx.sf) === "fontFamily") {
        return "yes";
      }
      if (ts.isSpreadAssignment(property)) {
        const spread = fontOf(property.expression, ctx, depth + 1);
        if (spread === "yes") {
          return "yes";
        }
        if (spread === "unknown") {
          result = "unknown";
        }
      }
    }
    return result;
  }
  if (ts.isArrayLiteralExpression(node)) {
    let result: Font = "no";
    for (const element of node.elements) {
      const value = ts.isSpreadElement(element) ? "unknown" : fontOf(element, ctx, depth + 1);
      if (value === "yes") {
        return "yes";
      }
      if (value === "unknown") {
        result = "unknown";
      }
    }
    return result;
  }
  if (ts.isConditionalExpression(node)) {
    return combineAll([fontOf(node.whenTrue, ctx, depth + 1), fontOf(node.whenFalse, ctx, depth + 1)]);
  }
  if (ts.isBinaryExpression(node)) {
    const operator = node.operatorToken.kind;
    if (operator === ts.SyntaxKind.AmpersandAmpersandToken) {
      // 조건이 거짓이면 스타일이 붙지 않는다
      return "no";
    }
    if (operator === ts.SyntaxKind.BarBarToken || operator === ts.SyntaxKind.QuestionQuestionToken) {
      return combineAll([fontOf(node.left, ctx, depth + 1), fontOf(node.right, ctx, depth + 1)]);
    }
    return "unknown";
  }
  if (node.kind === ts.SyntaxKind.NullKeyword || node.kind === ts.SyntaxKind.FalseKeyword) {
    return "no";
  }
  if (ts.isIdentifier(node)) {
    if (node.text === "undefined") {
      return "no";
    }
    const inits = ctx.consts.get(node.text);
    if (inits?.length) {
      return combineAll(inits.map((init) => fontOf(init, ctx, depth + 1)));
    }
    const imported = ctx.imports.get(node.text);
    if (imported) {
      const target = resolveModule(ctx.file, imported.module);
      if (target) {
        const targetCtx = loadCtx(target);
        const targetInits = targetCtx.consts.get(imported.name);
        if (targetInits?.length) {
          return combineAll(targetInits.map((init) => fontOf(init, targetCtx, depth + 1)));
        }
      }
    }
    return "unknown";
  }
  if (ts.isPropertyAccessExpression(node)) {
    const owner = resolveObject(node.expression, ctx, depth + 1);
    if (!owner) {
      return "unknown";
    }
    const property = findProperty(owner.obj, node.name.text, owner.ctx);
    if (property) {
      return fontOf(property.expr, property.ctx, depth + 1);
    }
    return "unknown";
  }
  if (ts.isElementAccessExpression(node)) {
    // styles[이름]: 묶음 안의 모든 스타일이 글꼴을 주면 된다
    const owner = resolveObject(node.expression, ctx, depth + 1);
    if (!owner) {
      return "unknown";
    }
    return combineAll(
      owner.obj.properties.map((p) => (ts.isPropertyAssignment(p) ? fontOf(p.initializer, owner.ctx, depth + 1) : "unknown"))
    );
  }
  if (ts.isCallExpression(node)) {
    const callee = node.expression.getText(ctx.sf);
    if (callee === "StyleSheet.flatten" || callee === "StyleSheet.compose") {
      return fontOf(ts.factory.createArrayLiteralExpression([...node.arguments]), ctx, depth + 1);
    }
    return "unknown";
  }
  return "unknown";
}

/** 이 파일에서 글자를 그리는 JSX 태그 이름(react-native의 Text·TextInput과 그 Animated 판, 앱 공통 입력 칸 AppTextInput) */
function textTags(ctx: Ctx): Set<string> {
  const tags = new Set<string>();
  let animated: string | null = null;
  for (const statement of ctx.sf.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) {
      continue;
    }
    const module = statement.moduleSpecifier.text;
    const bindings = statement.importClause?.namedBindings;
    if (module === "react-native" && bindings && ts.isNamedImports(bindings)) {
      for (const element of bindings.elements) {
        const imported = (element.propertyName ?? element.name).text;
        if (imported === "Text" || imported === "TextInput") {
          tags.add(element.name.text);
        }
        if (imported === "Animated") {
          animated = element.name.text;
        }
      }
    }
    if (module === "react-native-reanimated" && statement.importClause?.name) {
      animated = statement.importClause.name.text;
    }
    // 앱 공통 입력 칸(TextInput을 감싼 것)도 style의 글꼴로 글자를 그린다
    if (module === "@/components/app-text-input" && statement.importClause?.name) {
      tags.add(statement.importClause.name.text);
    }
  }
  if (animated) {
    tags.add(`${animated}.Text`);
  }
  for (const [name, inits] of ctx.consts) {
    if (inits.some((init) => /createAnimatedComponent\((Text|TextInput)\)/.test(init.getText(ctx.sf)))) {
      tags.add(name);
    }
  }
  return tags;
}

function tagName(node: ts.JsxOpeningLikeElement, ctx: Ctx) {
  return node.tagName.getText(ctx.sf);
}

/** 이 요소를 감싼 가장 바깥 함수의 이름 */
function enclosingFunctionName(node: ts.Node): string | null {
  let name: string | null = null;
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (ts.isFunctionDeclaration(parent) && parent.name) {
      name = parent.name.text;
    }
    if ((ts.isArrowFunction(parent) || ts.isFunctionExpression(parent)) && ts.isVariableDeclaration(parent.parent) && ts.isIdentifier(parent.parent.name)) {
      name = parent.parent.name.text;
    }
  }
  return name;
}

function textWithoutFont(file: string): string[] {
  const ctx = loadCtx(file);
  const tags = textTags(ctx);
  if (tags.size === 0) {
    return [];
  }
  const found: string[] = [];
  const check = (node: ts.JsxOpeningLikeElement) => {
    const name = tagName(node, ctx);
    if (!tags.has(name)) {
      return;
    }
    // 다른 Text 안의 Text는 바깥 글꼴을 물려받는다(TextInput은 물려받지 않는다)
    const isInput = /TextInput$/.test(name);
    if (!isInput) {
      for (let parent = node.parent.parent; parent; parent = parent.parent) {
        if (ts.isJsxElement(parent) && tags.has(tagName(parent.openingElement, ctx)) && !/TextInput$/.test(tagName(parent.openingElement, ctx))) {
          return;
        }
      }
    }
    if (NESTED_ONLY[rel(file)]?.includes(enclosingFunctionName(node) ?? "")) {
      return;
    }
    // 앱 공통 입력 칸은 부르는 쪽이 준 style을 그대로 넘긴다. 글꼴은 부르는 쪽(<AppTextInput>)에서 본다
    if (isInput && rel(file) === "components/app-text-input.tsx") {
      return;
    }
    const style = node.attributes.properties.find((p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && p.name.getText(ctx.sf) === "style");
    const where = `${rel(file)}:${ctx.sf.getLineAndCharacterOfPosition(node.getStart(ctx.sf)).line + 1}`;
    if (!style) {
      found.push(`${where} <${name}> style 없음`);
      return;
    }
    const value = style.initializer && ts.isJsxExpression(style.initializer) && style.initializer.expression ? fontOf(style.initializer.expression, ctx) : "unknown";
    if (value !== "yes") {
      found.push(`${where} <${name}> ${value === "no" ? "fontFamily 없음" : "글꼴을 알 수 없는 style"}`);
    }
  };
  const visit = (node: ts.Node) => {
    if (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) {
      check(node);
    }
    ts.forEachChild(node, visit);
  };
  visit(ctx.sf);
  return found;
}

test("화면의 모든 Text·TextInput이 앱 글꼴(fontFamily)을 받는다", () => {
  expect(sourceFiles(SRC_DIR).flatMap(textWithoutFont)).toEqual([]);
});

test("fontFamily에는 앱 글꼴 이름만 쓴다", () => {
  const found: string[] = [];
  for (const file of sourceFiles(SRC_DIR)) {
    const ctx = loadCtx(file);
    const visit = (node: ts.Node) => {
      if (ts.isPropertyAssignment(node) && node.name.getText(ctx.sf) === "fontFamily") {
        const value = unwrap(node.initializer);
        const ok =
          (ts.isCallExpression(value) && value.expression.getText(ctx.sf) === "fontFamilyFor") ||
          (ts.isStringLiteral(value) && value.text.startsWith("WriteLoopSans-"));
        if (!ok) {
          found.push(`${rel(file)}:${ctx.sf.getLineAndCharacterOfPosition(node.getStart(ctx.sf)).line + 1} ${node.getText(ctx.sf)}`);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(ctx.sf);
  }
  expect(found).toEqual([]);
});

// 앱 글꼴(WriteLoop Sans, Pretendard)에는 기울임 파일이 없어, Android는 fontStyle "italic"인 글자를 기기의 다른 글꼴(세리프)로 그린다
// (2026-11-30 AI 코치 창 예문이 Times처럼 보인 문제). 기울임 대신 색·크기로 구별한다
test("fontStyle italic을 쓰지 않는다(앱 글꼴에 기울임이 없어 Android가 다른 글꼴로 바꾼다)", () => {
  const found: string[] = [];
  for (const file of sourceFiles(SRC_DIR)) {
    const ctx = loadCtx(file);
    const visit = (node: ts.Node) => {
      const isFontStyle =
        (ts.isPropertyAssignment(node) && node.name.getText(ctx.sf) === "fontStyle") ||
        (ts.isJsxAttribute(node) && node.name.getText(ctx.sf) === "fontStyle");
      if (isFontStyle && /italic/.test(node.getText(ctx.sf))) {
        found.push(`${rel(file)}:${ctx.sf.getLineAndCharacterOfPosition(node.getStart(ctx.sf)).line + 1} ${node.getText(ctx.sf)}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(ctx.sf);
  }
  expect(found).toEqual([]);
});

// Android에서 placeholder가 기기 글꼴로 그려지는 것을 막는 처리는 AppTextInput에 있다. 다른 곳에서 TextInput을 바로 그리지 않는다
test("입력 칸은 react-native의 TextInput 대신 AppTextInput으로 그린다", () => {
  const found: string[] = [];
  for (const file of sourceFiles(SRC_DIR)) {
    if (rel(file) === "components/app-text-input.tsx") {
      continue;
    }
    const ctx = loadCtx(file);
    const visit = (node: ts.Node) => {
      if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && /(^|\.)TextInput$/.test(tagName(node, ctx))) {
        found.push(`${rel(file)}:${ctx.sf.getLineAndCharacterOfPosition(node.getStart(ctx.sf)).line + 1} <${tagName(node, ctx)}>`);
      }
      ts.forEachChild(node, visit);
    };
    visit(ctx.sf);
  }
  expect(found).toEqual([]);
});

// 검사기가 스스로 맞게 판정하는지 작은 예로 본다(검사기가 고장 나 모두 통과시키지 않게)
test("글꼴 검사기는 글꼴 없는 Text를 찾아내고, 글꼴을 준 Text는 통과시킨다", () => {
  const sample = join(SRC_DIR, "__text-font-sample__.tsx");
  const code = `
import { StyleSheet, Text, TextInput } from "react-native";
import { type } from "@/theme/loop-card";
export function Sample({ style, on }: { style: object; on: boolean }) {
  return (
    <>
      <Text style={styles.ok}>a</Text>
      <Text style={[type.body, { color: "red" }]}>b <Text style={styles.plain}>nested</Text></Text>
      <Text style={styles.plain}>c</Text>
      <Text>d</Text>
      <Text style={[styles.plain, on && styles.ok]}>e</Text>
      <Text style={style}>f</Text>
      <TextInput style={on ? styles.ok : styles.plain} />
      <TextInput style={{ ...type.caption }} />
    </>
  );
}
const styles = StyleSheet.create({ ok: { fontFamily: "WriteLoopSans-Bold" }, plain: { color: "red" } });
`;
  loadCtx(sample, code);
  expect(textWithoutFont(sample)).toEqual([
    "__text-font-sample__.tsx:9 <Text> fontFamily 없음",
    "__text-font-sample__.tsx:10 <Text> style 없음",
    "__text-font-sample__.tsx:11 <Text> fontFamily 없음",
    "__text-font-sample__.tsx:12 <Text> 글꼴을 알 수 없는 style",
    "__text-font-sample__.tsx:13 <TextInput> fontFamily 없음"
  ]);
  ctxCache.delete(sample);
});
