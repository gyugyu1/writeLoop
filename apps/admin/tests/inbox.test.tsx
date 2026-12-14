import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { UserFeedbackItem, UserFeedbackList } from "../src/api/types";
import { mockApi, renderApp, type Call } from "./helpers";

const item: UserFeedbackItem = {
  id: 5,
  userId: 7,
  userDisplayName: "학습자",
  userEmail: "learner@example.com",
  category: "BUG",
  message: "저장 버튼이 안 눌려요.",
  contactEmail: null,
  sourceScreen: "feedback",
  appVersion: "1.0.11",
  platform: "android",
  osVersion: "15",
  deviceModel: "Pixel 9",
  errorCode: "SAVE_FAILED",
  status: "NEW",
  adminNote: null,
  createdAt: "2026-12-13T01:00:00Z",
  updatedAt: "2026-12-13T01:00:00Z"
};

function server() {
  let current = item;
  const list = (): UserFeedbackList => ({
    items: [current],
    page: 0,
    size: 20,
    totalCount: 1,
    hasNext: false,
    counts: {
      total: 1,
      newCount: current.status === "NEW" ? 1 : 0,
      inReviewCount: current.status === "IN_REVIEW" ? 1 : 0,
      resolvedCount: 0,
      archivedCount: 0
    }
  });
  return mockApi({
    "GET /api/admin/user-feedback": list,
    "PATCH /api/admin/user-feedback/5": (call: Call) => (current = { ...current, ...call.body })
  });
}

describe("제보함", () => {
  it("상태를 바꿀 때 적어 둔 메모를 함께 저장하고 미처리 건수를 고친다", async () => {
    const api = server();
    renderApp("/inbox");

    const card = await screen.findByRole("article", { name: "제보 5" });
    expect(card).toHaveTextContent("Pixel 9");
    expect(card).toHaveTextContent("SAVE_FAILED");
    expect(await screen.findByLabelText("미처리 제보 1건")).toBeInTheDocument();

    await userEvent.type(within(card).getByLabelText("관리자 메모"), "재현 확인 중");
    await userEvent.click(within(card).getByRole("button", { name: "확인 중" }));

    expect(api.find("PATCH", "/api/admin/user-feedback/5")[0].body).toEqual({
      status: "IN_REVIEW",
      adminNote: "재현 확인 중"
    });
    expect(await within(card).findByText(/상태를 "확인 중"/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByLabelText("미처리 제보 1건")).not.toBeInTheDocument());
    expect(screen.getByRole("tab", { name: /IN_REVIEW/ })).toHaveTextContent("1");
  });

  it("상태 탭과 메모 저장이 요청에 반영된다", async () => {
    const api = server();
    renderApp("/inbox");

    const card = await screen.findByRole("article", { name: "제보 5" });
    const saveNote = within(card).getByRole("button", { name: "메모 저장" });
    expect(saveNote).toBeDisabled();
    await userEvent.type(within(card).getByLabelText("관리자 메모"), "메모");
    await userEvent.click(saveNote);
    expect(api.find("PATCH", "/api/admin/user-feedback/5")[0].body).toEqual({ status: "NEW", adminNote: "메모" });

    await userEvent.click(screen.getByRole("tab", { name: /RESOLVED/ }));
    expect(api.find("GET", "/api/admin/user-feedback").at(-1)!.query.get("status")).toBe("RESOLVED");
  });
});
