import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WebErrorRecovery } from "../../components/web-error-recovery";
import { WebErrorReporter } from "../../components/web-error-reporter";
import { captureWebException } from "../../lib/sentry";

vi.mock("../../lib/sentry", () => ({ captureWebException: vi.fn() }));

function emit(type: string, fields: Record<string, unknown>) {
  window.dispatchEvent(Object.assign(new Event(type), fields));
}

describe("웹 오류 보고", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("전역 오류와 처리하지 않은 거절을 보고하고, 언마운트하면 멈춘다", () => {
    const error = new Error("boom");
    const reason = new Error("rejected");
    const view = render(<WebErrorReporter />);

    emit("error", { error });
    emit("error", { error: null, message: "Script error." });
    emit("unhandledrejection", { reason });
    expect(vi.mocked(captureWebException).mock.calls).toEqual([[error], [reason]]);

    view.unmount();
    // 남은 error 리스너가 없으면 Vitest가 이 이벤트를 테스트 실패로 센다.
    const ignore = () => {};
    window.addEventListener("error", ignore);
    emit("error", { error });
    emit("unhandledrejection", { reason });
    expect(captureWebException).toHaveBeenCalledTimes(2);
    window.removeEventListener("error", ignore);
  });

  it("복구 화면은 렌더 오류를 보고하고 다시 시도할 수 있다", async () => {
    const error = new Error("render");
    const reset = vi.fn();
    render(<WebErrorRecovery error={error} reset={reset} />);

    expect(captureWebException).toHaveBeenCalledWith(error);
    await userEvent.setup().click(screen.getByRole("button", { name: "다시 시도" }));
    expect(reset).toHaveBeenCalled();
  });
});
