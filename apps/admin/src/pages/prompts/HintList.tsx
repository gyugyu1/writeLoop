import { useState } from "react";
import { api } from "../../api";
import type { Prompt, PromptHint } from "../../api/types";
import { Card, Field } from "../../components/ui";
import { HINT_TYPES } from "./labels";

interface Props {
  prompt: Prompt;
  onChanged: (text: string) => Promise<void>;
  onError: (cause: unknown) => void;
}

export function HintList({ prompt, onChanged, onError }: Props) {
  // 새 힌트를 만든 뒤 입력란을 비우려고 key를 바꾼다.
  const [created, setCreated] = useState(0);
  const hints = [...prompt.hints].sort((a, b) => Number(b.active) - Number(a.active) || a.displayOrder - b.displayOrder);

  return (
    <Card title={`힌트 (${prompt.hints.length})`}>
      {hints.map((hint) => (
        <HintForm
          key={`${hint.id}:${hint.active}`}
          prompt={prompt}
          hint={hint}
          onChanged={onChanged}
          onError={onError}
        />
      ))}
      <HintForm
        key={`new-${created}`}
        prompt={prompt}
        hint={null}
        onChanged={async (text) => {
          setCreated((count) => count + 1);
          await onChanged(text);
        }}
        onError={onError}
      />
    </Card>
  );
}

function HintForm({ prompt, hint, onChanged, onError }: Props & { hint: PromptHint | null }) {
  const [hintType, setHintType] = useState(hint?.hintType ?? "STARTER");
  const [title, setTitle] = useState(hint?.title ?? "");
  const [items, setItems] = useState((hint?.items ?? []).map((item) => item.content).join("\n"));
  const [displayOrder, setDisplayOrder] = useState(String(hint?.displayOrder ?? 0));
  const [active, setActive] = useState(hint?.active ?? true);
  const [pending, setPending] = useState(false);
  const name = hint ? `힌트 ${hint.title || hint.hintType}` : "새 힌트";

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

  const save = () =>
    run(async () => {
      const request = {
        hintType,
        title: title.trim(),
        items: items
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean),
        displayOrder: Number(displayOrder) || 0,
        active
      };
      if (hint) await api.updateHint(prompt.id, hint.id, request);
      else await api.createHint(prompt.id, request);
      await onChanged(hint ? "힌트를 저장했어요." : "힌트를 만들었어요.");
    });

  const remove = () => {
    if (!hint || !window.confirm("이 힌트를 비활성화할까요?")) return;
    void run(async () => {
      await api.deleteHint(prompt.id, hint.id);
      await onChanged("힌트를 삭제(비활성화)했어요.");
    });
  };

  return (
    <form
      className="form hint-form"
      aria-label={name}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <h3>{name}</h3>
      <div className="form-grid">
        <Field label="유형">
          <select value={hintType} onChange={(event) => setHintType(event.target.value)}>
            {(HINT_TYPES.includes(hintType) ? HINT_TYPES : [hintType, ...HINT_TYPES]).map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </Field>
        <Field label="제목">
          <input value={title} onChange={(event) => setTitle(event.target.value)} />
        </Field>
        <Field label="순서">
          <input type="number" value={displayOrder} onChange={(event) => setDisplayOrder(event.target.value)} />
        </Field>
      </div>
      <Field label="항목" hint="한 줄에 하나">
        <textarea rows={3} required value={items} onChange={(event) => setItems(event.target.value)} />
      </Field>
      <label className="check">
        <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />
        활성
      </label>
      <div className="actions">
        <button type="submit" className="button" disabled={pending}>
          {hint ? "힌트 저장" : "힌트 추가"}
        </button>
        {hint ? (
          <button type="button" className="button danger" disabled={pending} onClick={remove}>
            힌트 삭제(비활성화)
          </button>
        ) : null}
      </div>
    </form>
  );
}
