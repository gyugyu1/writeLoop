import { Plus, Send } from "lucide-react";
import { type FormEvent, useState } from "react";
import { api } from "../../api";
import type { WebhookProvider, WebhookRequest, WebhookSetting } from "../../api/types";
import { Badge, Card, EmptyState, ErrorNotice, Field, Loading, Notice } from "../../components/ui";
import { errorMessage, formatDateTime } from "../../lib/format";
import { useResource } from "../../lib/useResource";

const PROVIDERS: WebhookProvider[] = ["SLACK", "DISCORD", "TELEGRAM", "GENERIC"];

type Result = { tone: "success" | "error"; text: string };

/** 웹훅 URL에는 토큰이 들어 있어 목록에서는 호스트만 보여준다. */
function maskUrl(url: string): string {
  try {
    return `${new URL(url).host}/…`;
  } catch {
    return "…";
  }
}

export function Webhooks() {
  const webhooks = useResource("webhooks", api.webhooks);
  const [editing, setEditing] = useState<WebhookSetting | "new" | null>(null);
  const [notice, setNotice] = useState("");

  return (
    <section aria-label="알림 웹훅">
      <div className="section-header">
        <h2 className="section-title">알림 웹훅</h2>
        <button type="button" className="button primary" onClick={() => setEditing("new")}>
          <Plus size={16} aria-hidden />
          채널 추가
        </button>
      </div>
      {webhooks.error ? <ErrorNotice message={webhooks.error} onRetry={() => void webhooks.reload()} /> : null}
      {webhooks.loading && !webhooks.data ? <Loading /> : null}
      {notice ? <Notice tone="success">{notice}</Notice> : null}
      {editing ? (
        <WebhookForm
          key={editing === "new" ? "new" : editing.id}
          webhook={editing === "new" ? null : editing}
          onCancel={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            setNotice("채널을 저장했어요.");
            void webhooks.reload();
          }}
        />
      ) : null}
      {webhooks.data?.length === 0 ? <EmptyState>등록한 알림 채널이 없어요.</EmptyState> : null}
      <div className="split">
        {webhooks.data?.map((webhook) => (
          <WebhookCard
            key={webhook.id}
            webhook={webhook}
            onEdit={() => {
              setNotice("");
              setEditing(webhook);
            }}
            onTested={() => void webhooks.reload()}
            onDeleted={() => {
              setEditing(null);
              setNotice("채널을 삭제했어요.");
              void webhooks.reload();
            }}
          />
        ))}
      </div>
    </section>
  );
}

function WebhookCard({
  webhook,
  onEdit,
  onTested,
  onDeleted
}: {
  webhook: WebhookSetting;
  onEdit: () => void;
  onTested: () => void;
  onDeleted: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const lastSent = webhook.lastNotifiedAt ?? webhook.lastLlmAlertAt;

  const run = async (action: () => Promise<void>) => {
    setPending(true);
    setResult(null);
    try {
      await action();
    } catch (cause) {
      setResult({ tone: "error", text: errorMessage(cause) });
    } finally {
      setPending(false);
    }
  };

  const test = () =>
    run(async () => {
      const response = await api.testWebhook(webhook.id);
      const detail = [response.statusCode ? `HTTP ${response.statusCode}` : null, response.message].filter(Boolean).join(" · ");
      setResult({
        tone: response.success ? "success" : "error",
        text: `${response.success ? "테스트 알림을 보냈어요." : "테스트 알림을 보내지 못했어요."} ${detail}`.trim()
      });
      onTested();
    });

  const remove = () => {
    if (!window.confirm(`"${webhook.name}" 채널을 삭제할까요?`)) return;
    void run(async () => {
      await api.deleteWebhook(webhook.id);
      onDeleted();
    });
  };

  return (
    <article className="card" aria-label={webhook.name}>
      <div className="badges">
        <Badge tone={webhook.enabled ? "good" : "neutral"}>{webhook.enabled ? "사용 중" : "꺼짐"}</Badge>
        <Badge tone="info">{webhook.provider}</Badge>
        {webhook.notifyUserFeedback ? <Badge>제보 알림</Badge> : null}
        {webhook.notifyLlmFailure ? <Badge>AI 실패율 알림</Badge> : null}
      </div>
      <h3>{webhook.name}</h3>
      <p className="muted">{maskUrl(webhook.webhookUrl)}</p>
      <p className="muted">마지막 발송 {formatDateTime(lastSent)}</p>
      {webhook.lastError ? <p className="field-error">마지막 오류: {webhook.lastError}</p> : null}
      <div className="actions">
        <button type="button" className="button" disabled={pending} onClick={() => void test()}>
          <Send size={16} aria-hidden />
          테스트 알림 보내기
        </button>
        <button type="button" className="button" disabled={pending} onClick={onEdit}>
          수정
        </button>
        <button type="button" className="button danger" disabled={pending} onClick={remove}>
          삭제
        </button>
      </div>
      {result ? <Notice tone={result.tone}>{result.text}</Notice> : null}
    </article>
  );
}

/** 임계치는 서버에 0~1로 보내고 화면에서는 %로 다룬다. */
function toPercent(value: number): number {
  return value <= 1 ? Math.round(value * 1000) / 10 : value;
}

function WebhookForm({
  webhook,
  onSaved,
  onCancel
}: {
  webhook: WebhookSetting | null;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(webhook?.name ?? "");
  const [provider, setProvider] = useState<WebhookProvider>(webhook?.provider ?? "SLACK");
  const [webhookUrl, setWebhookUrl] = useState(webhook?.webhookUrl ?? "");
  const [chatId, setChatId] = useState(webhook?.telegramChatId ?? "");
  const [enabled, setEnabled] = useState(webhook?.enabled ?? true);
  const [notifyUserFeedback, setNotifyUserFeedback] = useState(webhook?.notifyUserFeedback ?? true);
  const [notifyLlmFailure, setNotifyLlmFailure] = useState(webhook?.notifyLlmFailure ?? false);
  const [threshold, setThreshold] = useState(String(toPercent(webhook?.llmFailureRateThreshold ?? 0.2)));
  const [minCalls, setMinCalls] = useState(String(webhook?.llmFailureMinCalls ?? 10));
  const [cooldown, setCooldown] = useState(String(webhook?.cooldownMinutes ?? 60));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const title = webhook ? "채널 수정" : "채널 추가";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!webhookUrl.trim().startsWith("https://")) {
      setError("웹훅 URL은 https:// 주소여야 해요.");
      return;
    }
    const body: WebhookRequest = {
      name: name.trim(),
      provider,
      webhookUrl: webhookUrl.trim(),
      telegramChatId: provider === "TELEGRAM" ? chatId.trim() : null,
      enabled,
      notifyUserFeedback,
      notifyLlmFailure,
      llmFailureRateThreshold: Number(threshold) / 100,
      llmFailureMinCalls: Number(minCalls),
      cooldownMinutes: Number(cooldown)
    };
    setPending(true);
    setError("");
    try {
      if (webhook) await api.updateWebhook(webhook.id, body);
      else await api.createWebhook(body);
      onSaved();
    } catch (cause) {
      setError(errorMessage(cause, "저장하지 못했어요."));
      setPending(false);
    }
  };

  return (
    <Card title={title}>
      <form className="form" aria-label={title} onSubmit={submit}>
        <div className="form-grid">
          <Field label="채널 이름">
            <input required value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
          <Field label="종류">
            <select value={provider} onChange={(event) => setProvider(event.target.value as WebhookProvider)}>
              {PROVIDERS.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="웹훅 URL">
          <input type="url" required value={webhookUrl} onChange={(event) => setWebhookUrl(event.target.value)} />
        </Field>
        {provider === "TELEGRAM" ? (
          <Field label="Telegram Chat ID">
            <input required value={chatId} onChange={(event) => setChatId(event.target.value)} />
          </Field>
        ) : null}
        <label className="check">
          <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
          이 채널 사용
        </label>
        <label className="check">
          <input type="checkbox" checked={notifyUserFeedback} onChange={(event) => setNotifyUserFeedback(event.target.checked)} />
          새 의견·버그 제보 알림
        </label>
        <label className="check">
          <input type="checkbox" checked={notifyLlmFailure} onChange={(event) => setNotifyLlmFailure(event.target.checked)} />
          AI 실패율 급증 알림
        </label>
        <div className="form-grid">
          <Field label="실패율 임계치(%)">
            <input type="number" min={0} max={100} step="0.1" required value={threshold} onChange={(event) => setThreshold(event.target.value)} />
          </Field>
          <Field label="최소 호출 수">
            <input type="number" min={1} required value={minCalls} onChange={(event) => setMinCalls(event.target.value)} />
          </Field>
          <Field label="재알림 대기(분)">
            <input type="number" min={0} required value={cooldown} onChange={(event) => setCooldown(event.target.value)} />
          </Field>
        </div>
        {error ? <ErrorNotice message={error} /> : null}
        <div className="actions">
          <button type="submit" className="button primary" disabled={pending}>
            {pending ? "저장 중..." : "채널 저장"}
          </button>
          <button type="button" className="button" onClick={onCancel}>
            취소
          </button>
        </div>
      </form>
    </Card>
  );
}
