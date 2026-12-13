import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MyPageClient } from "../../components/my-page-client";
import { deleteAccount } from "../../lib/api";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("../../lib/api", () => ({
  getCurrentUser: async () => ({ id: 1, email: "user@example.com", displayName: "Writer" }),
  getTodayWritingStatus: async () => null,
  getAnswerHistory: async () => [],
  getSavedExpressions: async () => [],
  getLearningReport: async () => null,
  deleteAccount: vi.fn()
}));

describe("마이페이지 회원탈퇴 링크", () => {
  const originalScrollIntoView = Element.prototype.scrollIntoView;
  const scrollIntoView = vi.fn();

  beforeEach(() => {
    scrollIntoView.mockClear();
    Element.prototype.scrollIntoView = scrollIntoView;
  });

  afterEach(() => {
    Element.prototype.scrollIntoView = originalScrollIntoView;
    window.history.replaceState({}, "", "/");
  });

  async function expectOpenDeleteForm() {
    expect(await screen.findByRole("heading", { name: "내 계정 정보" })).toBeVisible();
    const section = screen.getByRole("textbox", { name: "확인 문구" }).closest("section");
    expect(section).toHaveAttribute("id", "account-delete-section");
    await waitFor(() => expect(scrollIntoView.mock.contexts).toContain(section));
    expect(deleteAccount).not.toHaveBeenCalled();
  }

  it("처음 진입하면 사용자 정보를 불러온 뒤 탈퇴 폼을 열고 스크롤한다", async () => {
    window.history.replaceState({}, "", "/me?tab=account#account-delete-section");
    render(<MyPageClient />);
    await expectOpenDeleteForm();
  });

  it.each(["hashchange", "popstate"])("%s로 해시만 바뀌어도 작문에서 계정 탭으로 전환한다", async (event) => {
    window.history.replaceState({}, "", "/me");
    render(<MyPageClient />);
    expect(await screen.findByRole("heading", { name: "날짜별 기록" })).toBeVisible();

    window.history.replaceState({}, "", "/me#account-delete-section");
    fireEvent(window, new Event(event));
    await expectOpenDeleteForm();
  });

  it("앵커 없이 계정 탭을 열면 탈퇴 폼은 닫혀 있다", async () => {
    window.history.replaceState({}, "", "/me?tab=account");
    render(<MyPageClient />);
    expect(await screen.findByRole("heading", { name: "내 계정 정보" })).toBeVisible();
    expect(screen.queryByRole("textbox", { name: "확인 문구" })).toBeNull();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});
