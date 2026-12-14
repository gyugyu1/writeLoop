import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { AppVersionSetting, WebhookSetting } from "../src/api/types";
import { updateKind } from "../src/pages/settings/version";
import { mockApi, renderApp, type Call } from "./helpers";

const version: AppVersionSetting = {
  platform: "android",
  latestVersion: "1.0.11",
  minimumSupportedVersion: "1.0.5",
  storeUrl: "https://play.google.com/store/apps/details?id=example",
  optionalTitleKo: "새 버전이 나왔어요",
  forcedTitleKo: "업데이트가 필요해요",
  optionalMessageKo: "업데이트해 보세요.",
  forcedMessageKo: "업데이트해야 계속 쓸 수 있어요.",
  releaseNotesKo: "오류를 고쳤어요.",
  fromDatabase: true,
  updatedAt: "2026-12-13T01:00:00Z"
};

const webhook: WebhookSetting = {
  id: 3,
  name: "운영 알림",
  provider: "SLACK",
  webhookUrl: "https://hooks.slack.com/services/TEST/TOKEN",
  telegramChatId: null,
  enabled: true,
  notifyUserFeedback: true,
  notifyLlmFailure: true,
  llmFailureRateThreshold: 0.25,
  llmFailureMinCalls: 10,
  cooldownMinutes: 60,
  lastNotifiedAt: null,
  lastLlmAlertAt: null,
  lastError: null
};

const routes = {
  "GET /api/admin/app-versions": [version],
  "GET /api/admin/webhooks": [webhook]
};

describe("앱 버전", () => {
  it("버전을 비교해 강제·선택 업데이트를 가른다", () => {
    expect(updateKind("1.0.4", "1.0.11", "1.0.5")).toBe("forced");
    expect(updateKind("1.0.9", "1.0.11", "1.0.5")).toBe("optional");
    expect(updateKind("1.0.11", "1.0.11", "1.0.5")).toBe("none");
  });

  it("미리보기를 확인하고 저장한다", async () => {
    const server = mockApi({
      ...routes,
      "PUT /api/admin/app-versions/android": (call: Call) => ({ ...version, ...call.body })
    });
    renderApp("/settings");

    const form = await screen.findByRole("form", { name: "Android 버전 설정" });
    const installed = within(form).getByLabelText("설치된 버전");
    await userEvent.clear(installed);
    await userEvent.type(installed, "1.0.9");

    const preview = within(form).getByRole("group", { name: "Android 업데이트 안내 미리보기" });
    expect(preview).toHaveTextContent("선택 업데이트");

    const minimum = within(form).getByLabelText("최소 지원 버전(강제 업데이트)");
    await userEvent.clear(minimum);
    await userEvent.type(minimum, "1.0.10");
    expect(preview).toHaveTextContent("강제 업데이트");
    expect(preview).toHaveTextContent("업데이트해야 계속 쓸 수 있어요.");

    await userEvent.click(within(form).getByRole("button", { name: "Android 저장" }));
    expect(await within(form).findByText("Android 설정을 저장했어요.")).toBeInTheDocument();
    expect(server.find("PUT", "/api/admin/app-versions/android")[0].body).toMatchObject({
      latestVersion: "1.0.11",
      minimumSupportedVersion: "1.0.10",
      releaseNotesKo: "오류를 고쳤어요."
    });
  });
});

describe("알림 웹훅", () => {
  it("테스트 알림 결과를 보여주고 목록에는 토큰을 숨긴다", async () => {
    mockApi({
      ...routes,
      "POST /api/admin/webhooks/3/test": { success: false, statusCode: 404, message: "no_service" }
    });
    renderApp("/settings");

    const card = await screen.findByRole("article", { name: "운영 알림" });
    expect(card).not.toHaveTextContent("TOKEN");
    await userEvent.click(within(card).getByRole("button", { name: "테스트 알림 보내기" }));

    expect(await within(card).findByRole("alert")).toHaveTextContent("보내지 못했어요. HTTP 404 · no_service");
  });

  it("임계치는 %로 고치고 0~1로 보낸다", async () => {
    const server = mockApi({ ...routes, "PUT /api/admin/webhooks/3": webhook });
    renderApp("/settings");

    const card = await screen.findByRole("article", { name: "운영 알림" });
    await userEvent.click(within(card).getByRole("button", { name: "수정" }));

    const form = screen.getByRole("form", { name: "채널 수정" });
    const threshold = within(form).getByLabelText("실패율 임계치(%)");
    expect(threshold).toHaveValue(25);
    await userEvent.clear(threshold);
    await userEvent.type(threshold, "30");
    await userEvent.click(within(form).getByRole("button", { name: "채널 저장" }));

    expect(await screen.findByText("채널을 저장했어요.")).toBeInTheDocument();
    expect(server.find("PUT", "/api/admin/webhooks/3")[0].body).toMatchObject({
      llmFailureRateThreshold: 0.3,
      llmFailureMinCalls: 10,
      cooldownMinutes: 60,
      telegramChatId: null
    });
  });
});
