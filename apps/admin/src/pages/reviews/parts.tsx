// 문장·일기·Now in English 검수 화면이 함께 쓰는 조각
import type { ReactNode } from "react";
import type { LanguageCorrection } from "../../api/types";
import type { DiffPart } from "./diff";
import type { Phrase } from "./feedbackModel";

const CORRECTION_KINDS: Record<string, string> = {
  STRUCTURE: "문장 구조",
  GRAMMAR_BLOCKING: "뜻을 막는 문법",
  GRAMMAR_LOCAL: "작은 문법"
};

export function BeforeAfter({ before, after }: { before?: string | null; after?: string | null }) {
  if (!before && !after) return null;
  return (
    <div className="before-after" lang="en">
      {before ? <del>{before}</del> : null}
      {before && after ? <span aria-hidden>→</span> : null}
      {after ? <ins>{after}</ins> : null}
    </div>
  );
}

/** 비교 문장 한 줄. 고칠 곳은 del, 고친 곳은 ins로 칠한다. */
export function DiffLine({ label, parts, mark }: { label: string; parts: DiffPart[]; mark: "del" | "ins" }) {
  const Mark = mark;
  return (
    <div className="text-block">
      <span className="text-label">{label}</span>
      <p className="diff" lang="en">
        {parts.map((part, index) => (part.changed ? <Mark key={index}>{part.text}</Mark> : <span key={index}>{part.text}</span>))}
      </p>
    </div>
  );
}

/** 이름 있는 영역. details면 펼친 채로 시작하는 접기 영역이다. */
export function Section({
  title,
  tone,
  foldable = false,
  children
}: {
  title: string;
  tone: string;
  foldable?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={`fb-card fb-${tone}`} aria-label={title}>
      {foldable ? (
        <details open>
          <summary>{title}</summary>
          <div className="fb-body">{children}</div>
        </details>
      ) : (
        <>
          <h4>{title}</h4>
          {children}
        </>
      )}
    </section>
  );
}

export function BulletList({ label, items }: { label: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="text-block">
      <span className="text-label">{label}</span>
      <ul>
        {items.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

export function Corrections({ title, items }: { title: string; items: LanguageCorrection[] }) {
  if (!items.length) return null;
  return (
    <div className="text-block" role="group" aria-label={title}>
      <span className="text-label">{title}</span>
      <ul className="corrections">
        {items.map((item, index) => (
          <li key={index}>
            <small>{[CORRECTION_KINDS[item.kind ?? ""], item.label].filter(Boolean).join(" · ")}</small>
            <BeforeAfter before={item.before} after={item.after} />
            {item.reason ? <p>{item.reason}</p> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SentenceFrame({ en, ko }: { en: string; ko: string }) {
  if (!en) return null;
  return (
    <div className="fb-frame">
      <span className="text-label">문장 틀</span>
      <p lang="en">{en}</p>
      {ko ? <p className="muted">{ko}</p> : null}
    </div>
  );
}

export function PhraseChips({ label, phrases }: { label: string; phrases: Phrase[] }) {
  if (!phrases.length) return null;
  return (
    <div className="text-block">
      <span className="text-label">{label}</span>
      <ul className="chips">
        {phrases.map((item, index) => (
          <li key={index}>
            <strong lang="en">{item.phrase}</strong>
            {item.meaningKo ? <span>{item.meaningKo}</span> : null}
            {item.example ? <span lang="en">{item.example}</span> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function RawJson({ value }: { value: unknown }) {
  return (
    <details className="raw-json">
      <summary>Raw JSON</summary>
      <pre>{JSON.stringify(value, null, 2)}</pre>
    </details>
  );
}
