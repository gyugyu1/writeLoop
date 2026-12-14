import { PageHeader } from "../../components/ui";
import { AppVersions } from "./AppVersions";
import { Webhooks } from "./Webhooks";

export function SettingsPage() {
  return (
    <>
      <PageHeader title="운영 설정" description="앱 업데이트 안내와 알림 웹훅을 관리해요." />
      <AppVersions />
      <Webhooks />
    </>
  );
}
