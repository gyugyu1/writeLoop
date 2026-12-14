import { type FormEvent, useState } from "react";
import { api } from "../../api";
import type { AppVersionRequest, AppVersionSetting } from "../../api/types";
import { Badge, Card, ErrorNotice, Field, Loading, Notice } from "../../components/ui";
import { errorMessage, formatDateTime } from "../../lib/format";
import { useResource } from "../../lib/useResource";
import { updateKind } from "./version";

const PLATFORM_NAMES = { ios: "iOS", android: "Android" };

export function AppVersions() {
  const versions = useResource("app-versions", api.appVersions);

  return (
    <section aria-label="앱 버전">
      <h2 className="section-title">앱 버전</h2>
      {versions.error ? <ErrorNotice message={versions.error} onRetry={() => void versions.reload()} /> : null}
      {versions.loading && !versions.data ? <Loading /> : null}
      <div className="split">
        {versions.data?.map((setting) => <VersionCard key={setting.platform} initial={setting} />)}
      </div>
    </section>
  );
}

function toForm(setting: AppVersionSetting): AppVersionRequest {
  return {
    latestVersion: setting.latestVersion,
    minimumSupportedVersion: setting.minimumSupportedVersion,
    storeUrl: setting.storeUrl ?? "",
    optionalTitleKo: setting.optionalTitleKo ?? "",
    forcedTitleKo: setting.forcedTitleKo ?? "",
    optionalMessageKo: setting.optionalMessageKo ?? "",
    forcedMessageKo: setting.forcedMessageKo ?? "",
    releaseNotesKo: setting.releaseNotesKo ?? ""
  };
}

function VersionCard({ initial }: { initial: AppVersionSetting }) {
  const [saved, setSaved] = useState(initial);
  const [form, setForm] = useState(() => toForm(initial));
  const [installed, setInstalled] = useState(initial.latestVersion);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const name = PLATFORM_NAMES[initial.platform] ?? initial.platform;
  const set = (key: keyof AppVersionRequest) => (value: string) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setResult(null);
    try {
      const next = await api.updateAppVersion(initial.platform, form);
      setSaved(next);
      setForm(toForm(next));
      setResult({ tone: "success", text: `${name} 설정을 저장했어요.` });
    } catch (cause) {
      setResult({ tone: "error", text: errorMessage(cause, "저장하지 못했어요.") });
    } finally {
      setPending(false);
    }
  };

  const kind = updateKind(installed, form.latestVersion, form.minimumSupportedVersion);
  const changes = (
    [
      ["최신", saved.latestVersion, form.latestVersion],
      ["최소 지원", saved.minimumSupportedVersion, form.minimumSupportedVersion]
    ] as const
  ).filter(([, before, after]) => before !== after);

  const input = (label: string, key: keyof AppVersionRequest, required = false) => (
    <Field label={label}>
      <input required={required} value={form[key]} onChange={(event) => set(key)(event.target.value)} />
    </Field>
  );
  const textarea = (label: string, key: keyof AppVersionRequest, rows = 2) => (
    <Field label={label}>
      <textarea rows={rows} value={form[key]} onChange={(event) => set(key)(event.target.value)} />
    </Field>
  );

  return (
    <Card
      title={name}
      description={saved.fromDatabase ? `저장한 시각 ${formatDateTime(saved.updatedAt)}` : "아직 저장 전이라 기본값이에요."}
    >
      <form className="form" aria-label={`${name} 버전 설정`} onSubmit={submit}>
        <div className="form-grid">
          {input("최신 버전", "latestVersion", true)}
          {input("최소 지원 버전(강제 업데이트)", "minimumSupportedVersion", true)}
        </div>
        {input("스토어 URL", "storeUrl")}
        {input("선택 업데이트 제목", "optionalTitleKo")}
        {textarea("선택 업데이트 안내", "optionalMessageKo")}
        {input("강제 업데이트 제목", "forcedTitleKo")}
        {textarea("강제 업데이트 안내", "forcedMessageKo")}
        {textarea("변경 내용(릴리스 노트)", "releaseNotesKo", 4)}

        <fieldset className="preview">
          <legend>버전 비교 미리보기</legend>
          {changes.map(([label, before, after]) => (
            <p key={label} className="muted">
              {label} 버전 {before} → <strong>{after}</strong> (저장 전)
            </p>
          ))}
          <Field label="설치된 버전">
            <input value={installed} onChange={(event) => setInstalled(event.target.value)} />
          </Field>
          <div className="preview-screen" role="group" aria-label={`${name} 업데이트 안내 미리보기`}>
            {kind === "none" ? (
              <p>업데이트 안내 없음 (최신 버전)</p>
            ) : (
              <>
                <Badge tone={kind === "forced" ? "critical" : "info"}>{kind === "forced" ? "강제 업데이트" : "선택 업데이트"}</Badge>
                <strong>{kind === "forced" ? form.forcedTitleKo : form.optionalTitleKo}</strong>
                <p>{kind === "forced" ? form.forcedMessageKo : form.optionalMessageKo}</p>
                <p className="pre">{form.releaseNotesKo}</p>
              </>
            )}
          </div>
        </fieldset>

        <button type="submit" className="button primary" disabled={pending}>
          {pending ? "저장 중..." : `${name} 저장`}
        </button>
        {result ? <Notice tone={result.tone}>{result.text}</Notice> : null}
      </form>
    </Card>
  );
}
