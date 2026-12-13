import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RegisterPageClient } from "../../components/register-page-client";
import { completeRegistration, resendVerification, sendRegistrationCode } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  ApiError: class ApiError extends Error {},
  completeRegistration: vi.fn(),
  resendVerification: vi.fn(),
  sendRegistrationCode: vi.fn()
}));

const CONSENT_ERROR = "개인정보 수집·이용에 동의해 주세요.";
const consent = () => screen.getByRole("checkbox", { name: "[필수] 개인정보 수집·이용에 동의합니다." });
const sendButton = () => screen.getByRole("button", { name: "인증코드 받기" });

async function fillForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByPlaceholderText("표시 이름을 입력해 주세요."), "tester");
  await user.type(screen.getByPlaceholderText("비밀번호를 입력해 주세요."), "password1");
  await user.type(screen.getByPlaceholderText("비밀번호를 한 번 더 입력해 주세요."), "password1");
  await user.type(screen.getByPlaceholderText("메일로 받은 6자리 코드를 입력해 주세요."), "123456");
}

async function sendCode() {
  const user = userEvent.setup();
  render(<RegisterPageClient />);
  await user.type(screen.getByPlaceholderText("you@example.com"), "a@example.com");
  await user.click(consent());
  await user.click(sendButton());
  return user;
}

describe("회원가입 개인정보 동의", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(sendRegistrationCode).mockResolvedValue({ email: "a@example.com", message: "보냈어요." });
    vi.mocked(resendVerification).mockResolvedValue({ email: "a@example.com", message: "다시 보냈어요." });
    // 화면 이동이 일어나지 않게 완료 요청은 끝나지 않는 상태로 둔다.
    vi.mocked(completeRegistration).mockReturnValue(new Promise(() => {}));
  });

  it("미동의면 인증코드를 보내지 않고 안내한다. 체크하면 안내가 사라진다", async () => {
    const user = userEvent.setup();
    render(<RegisterPageClient />);
    await user.type(screen.getByPlaceholderText("you@example.com"), "a@example.com");
    await user.click(sendButton());

    expect(screen.getByRole("alert")).toHaveTextContent(CONSENT_ERROR);
    expect(consent()).toHaveFocus();
    expect(sendRegistrationCode).not.toHaveBeenCalled();

    await user.keyboard(" ");
    expect(consent()).toBeChecked();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    await user.click(sendButton());
    expect(sendRegistrationCode).toHaveBeenCalledWith({ email: "a@example.com" });
  });

  it("코드를 받은 뒤 동의를 풀면 가입 완료와 재전송을 막는다", async () => {
    const user = await sendCode();
    await fillForm(user);
    await user.click(consent());

    await user.click(screen.getByRole("button", { name: "회원가입 완료하기" }));
    expect(screen.getByRole("alert")).toHaveTextContent(CONSENT_ERROR);
    await user.click(screen.getByRole("button", { name: "인증코드 다시 받기" }));

    expect(completeRegistration).not.toHaveBeenCalled();
    expect(resendVerification).not.toHaveBeenCalled();
  });

  it("동의하면 재전송하고 가입을 완료한다", async () => {
    const user = await sendCode();

    await user.click(screen.getByRole("button", { name: "인증코드 다시 받기" }));
    expect(resendVerification).toHaveBeenCalledWith("a@example.com");
    expect(screen.getByText("다시 보냈어요.")).toBeInTheDocument();

    await fillForm(user);
    await user.click(screen.getByRole("button", { name: "회원가입 완료하기" }));
    expect(completeRegistration).toHaveBeenCalledWith({
      email: "a@example.com",
      code: "123456",
      password: "password1",
      displayName: "tester"
    });
  });

  it("안내 문서를 새 탭 링크로 건다", () => {
    render(<RegisterPageClient />);
    const collection = screen.getByRole("link", { name: "개인정보 수집·이용 안내 보기 (새 탭)" });
    const policy = screen.getByRole("link", { name: "개인정보처리방침 (새 탭)" });

    expect(collection).toHaveAttribute("href", "/privacy-collection");
    expect(collection).toHaveAttribute("target", "_blank");
    expect(policy).toHaveAttribute("href", "/privacy-policy");
    expect(policy).toHaveAttribute("target", "_blank");
  });
});
