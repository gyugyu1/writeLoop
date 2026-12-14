import { ArrowLeft, Plus } from "lucide-react";
import { useState } from "react";
import { api } from "../../api";
import type { CoachProfile, Prompt, PromptDifficulty, PromptRequest, TopicCatalogEntry } from "../../api/types";
import { Badge, Card, EmptyState, ErrorNotice, Field, Loading, Notice, StatTile } from "../../components/ui";
import { errorMessage, formatCount } from "../../lib/format";
import { useIsDesktop } from "../../lib/useMediaQuery";
import { useResource } from "../../lib/useResource";
import { SelectFilter } from "../reviews/filters";
import { HintList } from "./HintList";
import { DIFFICULTIES, DIFFICULTY_LABELS } from "./labels";

const NEW = "new";

type Message = { tone: "success" | "error"; text: string } | null;

export function PromptEditor() {
  const prompts = useResource("prompts", api.prompts);
  const catalog = useResource("topic-catalog", api.topicCatalog);
  const desktop = useIsDesktop();
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [activeFilter, setActiveFilter] = useState("");
  const [message, setMessage] = useState<Message>(null);

  const all = prompts.data ?? [];
  const needle = query.trim().toLowerCase();
  const visible = all
    .filter(
      (prompt) =>
        (!category || prompt.topicCategory === category) &&
        (!difficulty || prompt.difficulty === difficulty) &&
        (!activeFilter || String(prompt.active) === activeFilter) &&
        (!needle ||
          [prompt.questionEn, prompt.questionKo, prompt.topicCategory, prompt.topicDetail, prompt.tip]
            .join(" ")
            .toLowerCase()
            .includes(needle))
    )
    .sort(
      (a, b) =>
        Number(b.active) - Number(a.active) ||
        a.displayOrder - b.displayOrder ||
        a.questionEn.localeCompare(b.questionEn)
    );
  const current = all.find((prompt) => prompt.id === selected) ?? null;
  const categories = [...new Set([...(catalog.data ?? []).map((entry) => entry.category), ...all.map((p) => p.topicCategory)])];

  const select = (id: string | null) => {
    setSelected(id);
    setMessage(null);
  };

  /** 저장·삭제 뒤 목록을 다시 읽고 결과를 알린다. */
  const done = async (text: string, nextSelected?: string | null) => {
    await prompts.reload();
    if (nextSelected !== undefined) setSelected(nextSelected);
    setMessage({ tone: "success", text });
  };
  const fail = (cause: unknown) => setMessage({ tone: "error", text: errorMessage(cause, "저장하지 못했어요.") });

  const list = (
    <div className="master">
      <div className="filter-row">
        <input
          type="search"
          aria-label="질문 검색"
          placeholder="질문, 주제 검색"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <SelectFilter
          label="주제"
          value={category}
          onChange={setCategory}
          options={[["", "전체"], ...categories.map((value): [string, string] => [value, value])]}
        />
        <SelectFilter
          label="난이도"
          value={difficulty}
          onChange={setDifficulty}
          options={[["", "전체"], ...DIFFICULTIES.map((value): [string, string] => [value, DIFFICULTY_LABELS[value]])]}
        />
        <SelectFilter
          label="활성"
          value={activeFilter}
          onChange={setActiveFilter}
          options={[
            ["", "전체"],
            ["true", "활성"],
            ["false", "비활성"]
          ]}
        />
      </div>
      <button type="button" className="button primary" onClick={() => select(NEW)}>
        <Plus size={16} aria-hidden />새 질문
      </button>
      {prompts.data && visible.length === 0 ? <EmptyState>조건에 맞는 질문이 없어요.</EmptyState> : null}
      <ul className="item-list">
        {visible.map((prompt) => (
          <li key={prompt.id}>
            <button
              type="button"
              className="card item-card"
              aria-current={prompt.id === selected ? "true" : undefined}
              onClick={() => select(prompt.id)}
            >
              <span className="badges">
                <Badge tone={prompt.active ? "good" : "neutral"}>{prompt.active ? "활성" : "비활성"}</Badge>
                <Badge>{DIFFICULTY_LABELS[prompt.difficulty] ?? prompt.difficulty}</Badge>
                <Badge>힌트 {prompt.hints.length}</Badge>
              </span>
              <strong lang="en">{prompt.questionEn}</strong>
              <small>
                {prompt.topicCategory} · {prompt.topicDetail} · 순서 {prompt.displayOrder}
              </small>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );

  const detail =
    selected === NEW || current ? (
      <div className="detail">
        {desktop ? null : (
          <button type="button" className="button ghost" onClick={() => select(null)}>
            <ArrowLeft size={16} aria-hidden />
            질문 목록
          </button>
        )}
        {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
        <PromptForm
          key={selected}
          prompt={current}
          catalog={catalog.data ?? []}
          onSaved={(saved) => done("질문을 저장했어요.", saved.id)}
          onDeleted={() => done("질문을 삭제(비활성화)했어요.")}
          onError={fail}
        />
        {current ? <HintList key={`hints-${current.id}`} prompt={current} onChanged={done} onError={fail} /> : null}
      </div>
    ) : desktop ? (
      <div className="detail">
        <EmptyState>왼쪽에서 질문을 고르거나 새 질문을 만들어 주세요.</EmptyState>
      </div>
    ) : null;

  return (
    <>
      {prompts.error ? <ErrorNotice message={prompts.error} onRetry={() => void prompts.reload()} /> : null}
      {catalog.error ? <ErrorNotice message={catalog.error} onRetry={() => void catalog.reload()} /> : null}
      {prompts.loading && !prompts.data ? <Loading /> : null}
      {prompts.data ? (
        <>
          <div className="stat-grid compact">
            <StatTile label="전체 질문" value={formatCount(all.length)} />
            <StatTile label="활성 질문" value={formatCount(all.filter((p) => p.active).length)} />
            <StatTile label="힌트" value={formatCount(all.reduce((sum, p) => sum + p.hints.length, 0))} />
            <StatTile
              label="난이도 분포"
              value={DIFFICULTIES.map((level) => all.filter((p) => p.difficulty === level).length).join(" / ")}
              sub={DIFFICULTIES.map((level) => DIFFICULTY_LABELS[level]).join(" / ")}
            />
          </div>
          <div className={desktop ? "master-detail" : undefined}>
            {desktop || !detail ? list : null}
            {detail}
          </div>
        </>
      ) : null}
    </>
  );
}

const EMPTY_COACH: CoachProfile = {
  primaryCategory: "GENERAL",
  secondaryCategories: [],
  preferredExpressionFamilies: [],
  avoidFamilies: [],
  starterStyle: "DIRECT",
  notes: ""
};

const splitList = (value: string) =>
  value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

function toForm(prompt: Prompt | null) {
  const coach = { ...EMPTY_COACH, ...(prompt?.coachProfile ?? {}) };
  return {
    topicCategory: prompt?.topicCategory ?? "",
    topicDetail: prompt?.topicDetail ?? "",
    difficulty: (prompt?.difficulty ?? "A") as PromptDifficulty,
    questionEn: prompt?.questionEn ?? "",
    questionKo: prompt?.questionKo ?? "",
    tip: prompt?.tip ?? "",
    displayOrder: String(prompt?.displayOrder ?? 0),
    active: prompt?.active ?? true,
    primaryCategory: coach.primaryCategory,
    secondaryCategories: (coach.secondaryCategories ?? []).join(", "),
    preferredExpressionFamilies: (coach.preferredExpressionFamilies ?? []).join(", "),
    avoidFamilies: (coach.avoidFamilies ?? []).join(", "),
    starterStyle: coach.starterStyle,
    notes: coach.notes ?? ""
  };
}

function toRequest(form: ReturnType<typeof toForm>): PromptRequest {
  return {
    topicCategory: form.topicCategory,
    topicDetail: form.topicDetail,
    difficulty: form.difficulty,
    questionEn: form.questionEn.trim(),
    questionKo: form.questionKo.trim(),
    tip: form.tip.trim(),
    displayOrder: Number(form.displayOrder) || 0,
    active: form.active,
    coachProfile: {
      primaryCategory: form.primaryCategory.trim(),
      secondaryCategories: splitList(form.secondaryCategories),
      preferredExpressionFamilies: splitList(form.preferredExpressionFamilies),
      avoidFamilies: splitList(form.avoidFamilies),
      starterStyle: form.starterStyle.trim(),
      notes: form.notes.trim()
    }
  };
}

/** 목록에 없는 기존 값도 고를 수 있게 남긴다. */
const withCurrent = (options: string[], value: string) =>
  value && !options.includes(value) ? [value, ...options] : options;

function PromptForm({
  prompt,
  catalog,
  onSaved,
  onDeleted,
  onError
}: {
  prompt: Prompt | null;
  catalog: TopicCatalogEntry[];
  onSaved: (saved: Prompt) => Promise<void>;
  onDeleted: () => Promise<void>;
  onError: (cause: unknown) => void;
}) {
  const [form, setForm] = useState(() => toForm(prompt));
  const [pending, setPending] = useState(false);
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((current) => ({ ...current, [key]: value }));
  const details = catalog.find((entry) => entry.category === form.topicCategory)?.details ?? [];

  const run = async (action: () => Promise<void>) => {
    setPending(true);
    try {
      await action();
    } catch (cause) {
      onError(cause);
    } finally {
      setPending(false);
    }
  };

  const remove = () => {
    if (!prompt || !window.confirm("이 질문과 연결된 힌트를 비활성화할까요?")) return;
    void run(async () => {
      await api.deletePrompt(prompt.id);
      setForm((current) => ({ ...current, active: false }));
      await onDeleted();
    });
  };

  return (
    <Card title={prompt ? "질문 수정" : "새 질문"}>
      <form
        className="form"
        aria-label={prompt ? "질문 수정" : "새 질문"}
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            const request = toRequest(form);
            await onSaved(prompt ? await api.updatePrompt(prompt.id, request) : await api.createPrompt(request));
          });
        }}
      >
        <div className="form-grid">
          <Field label="주제 분류">
            <select
              required
              value={form.topicCategory}
              onChange={(event) => {
                const next = event.target.value;
                const allowed = catalog.find((entry) => entry.category === next)?.details ?? [];
                setForm((current) => ({
                  ...current,
                  topicCategory: next,
                  topicDetail: allowed.includes(current.topicDetail) ? current.topicDetail : ""
                }));
              }}
            >
              <option value="">선택</option>
              {withCurrent(
                catalog.map((entry) => entry.category),
                form.topicCategory
              ).map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </Field>
          <Field label="세부 주제">
            <select required value={form.topicDetail} onChange={(event) => set("topicDetail", event.target.value)}>
              <option value="">선택</option>
              {withCurrent(details, form.topicDetail).map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </Field>
          <Field label="난이도">
            <select value={form.difficulty} onChange={(event) => set("difficulty", event.target.value as PromptDifficulty)}>
              {DIFFICULTIES.map((value) => (
                <option key={value} value={value}>
                  {DIFFICULTY_LABELS[value]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="노출 순서">
            <input type="number" value={form.displayOrder} onChange={(event) => set("displayOrder", event.target.value)} />
          </Field>
        </div>
        <Field label="영어 질문">
          <textarea required rows={2} lang="en" value={form.questionEn} onChange={(event) => set("questionEn", event.target.value)} />
        </Field>
        <Field label="한국어 질문">
          <textarea required rows={2} value={form.questionKo} onChange={(event) => set("questionKo", event.target.value)} />
        </Field>
        <Field label="작성 팁">
          <textarea required rows={2} value={form.tip} onChange={(event) => set("tip", event.target.value)} />
        </Field>
        <label className="check">
          <input type="checkbox" checked={form.active} onChange={(event) => set("active", event.target.checked)} />
          활성
        </label>
        <fieldset>
          <legend>코치 프로필</legend>
          <div className="form-grid">
            <Field label="주 분류">
              <input value={form.primaryCategory} onChange={(event) => set("primaryCategory", event.target.value)} />
            </Field>
            <Field label="시작 방식">
              <input value={form.starterStyle} onChange={(event) => set("starterStyle", event.target.value)} />
            </Field>
            <Field label="보조 분류" hint="쉼표로 구분">
              <input value={form.secondaryCategories} onChange={(event) => set("secondaryCategories", event.target.value)} />
            </Field>
            <Field label="선호 표현군" hint="쉼표로 구분">
              <input
                value={form.preferredExpressionFamilies}
                onChange={(event) => set("preferredExpressionFamilies", event.target.value)}
              />
            </Field>
            <Field label="피할 표현군" hint="쉼표로 구분">
              <input value={form.avoidFamilies} onChange={(event) => set("avoidFamilies", event.target.value)} />
            </Field>
          </div>
          <Field label="코치 메모">
            <textarea rows={2} value={form.notes} onChange={(event) => set("notes", event.target.value)} />
          </Field>
        </fieldset>
        <div className="actions">
          <button type="submit" className="button primary" disabled={pending}>
            {pending ? "처리 중..." : prompt ? "질문 저장" : "질문 만들기"}
          </button>
          {prompt ? (
            <button type="button" className="button danger" disabled={pending} onClick={remove}>
              질문 삭제(비활성화)
            </button>
          ) : null}
        </div>
      </form>
    </Card>
  );
}
