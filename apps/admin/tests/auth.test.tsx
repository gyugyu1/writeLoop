import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { resolveApiBase } from "../src/api/client";
import { admin, mockApi, renderApp, Reply } from "./helpers";

const loggedOut = new Reply(401, { message: "로그인이 필요해요." });

async function signIn(email: string) {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("이메일"), email);
  await user.type(screen.getByLabelText("비밀번호"), "pw-for-test");
  await user.click(screen.getByRole("button", { name: "로그인" }));
}

describe("로그인과 권한", () => {
  it("로그인하지 않으면 어느 주소든 로그인 화면을 보여준다", async () => {
    const server = mockApi({ "GET /api/auth/me": loggedOut });
    renderApp("/inbox");

    expect(await screen.findByRole("button", { name: "로그인" })).toBeInTheDocument();
    expect(screen.getByLabelText("로그인 상태 유지")).toBeChecked();
    expect(server.find("GET", "/api/admin/user-feedback")).toHaveLength(0);
  });

  it("관리자 계정은 rememberMe와 쿠키를 보내고 화면에 들어간다", async () => {
    const server = mockApi({ "GET /api/auth/me": loggedOut, "POST /api/auth/login": admin });
    renderApp("/inbox");
    await signIn(admin.email);

    expect(await screen.findByRole("heading", { name: "유저 의견·버그 제보함" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /제보함/ })[0]).toHaveAttribute("href", "/admin/inbox");
    const [login] = server.find("POST", "/api/auth/login");
    expect(login.body).toEqual({ email: admin.email, password: "pw-for-test", rememberMe: true });
    expect(login.credentials).toBe("include");
  });

  it("관리자가 아니면 안내하고 바로 로그아웃한다", async () => {
    const server = mockApi({
      "GET /api/auth/me": loggedOut,
      "POST /api/auth/login": { ...admin, email: "user@example.com", admin: false },
      "POST /api/auth/logout": new Reply(204, null)
    });
    renderApp("/");
    await signIn("user@example.com");

    expect(await screen.findByRole("alert")).toHaveTextContent("접근 권한이 없어요. user@example.com");
    expect(server.find("POST", "/api/auth/logout")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "로그인" })).toBeInTheDocument();
  });

  it("화면에서 401을 받으면 로그인 화면으로 돌아간다", async () => {
    mockApi({ "GET /api/admin/user-feedback": loggedOut });
    renderApp("/inbox");

    await waitFor(() => expect(screen.getByRole("button", { name: "로그인" })).toBeInTheDocument());
  });
});

describe("API 주소", () => {
  it("빌드 변수, 운영 호스트, 같은 오리진 순서로 정한다", () => {
    expect(resolveApiBase("https://api.example.com/", "writeloop.kr")).toBe("https://api.example.com");
    expect(resolveApiBase("", "writeloop.kr")).toBe("https://api.writeloop.kr");
    expect(resolveApiBase("", "writeloop.localtest.me")).toBe("");
    expect(resolveApiBase(undefined, "localhost")).toBe("");
  });
});
