import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";
import { App } from "../src/App";
import type { AuthUser } from "../src/api/types";

export const admin: AuthUser = { id: 1, email: "admin@example.com", displayName: "관리자", admin: true };

export interface Call {
  method: string;
  path: string;
  query: URLSearchParams;
  body: any;
  credentials?: RequestCredentials;
}

/** `"METHOD /path"`별 응답. 값이거나, 요청을 받아 값을 만드는 함수다. */
export type Routes = Record<string, unknown | ((call: Call) => unknown)>;

/** 2xx가 아닌 응답 */
export class Reply {
  constructor(
    readonly status: number,
    readonly body: unknown
  ) {}
}

export const emptyInbox = {
  items: [],
  page: 0,
  size: 1,
  totalCount: 0,
  hasNext: false,
  counts: { total: 0, newCount: 0, inReviewCount: 0, resolvedCount: 0, archivedCount: 0 }
};

/** fetch를 바꿔 끼운다. 등록하지 않은 요청은 404로 답해 테스트에서 드러나게 한다. */
export function mockApi(routes: Routes) {
  const table: Routes = {
    "GET /api/auth/me": admin,
    "GET /api/admin/user-feedback": emptyInbox,
    ...routes
  };
  const calls: Call[] = [];

  vi.stubGlobal("fetch", async (input: string, init: RequestInit = {}) => {
    const url = new URL(input, "http://localhost");
    const call: Call = {
      method: init.method ?? "GET",
      path: url.pathname,
      query: url.searchParams,
      body: typeof init.body === "string" ? JSON.parse(init.body) : undefined,
      credentials: init.credentials
    };
    calls.push(call);

    const key = `${call.method} ${call.path}`;
    const route = key in table ? table[key] : new Reply(404, { message: `mock 없음: ${key}` });
    const result = typeof route === "function" ? route(call) : route;
    const reply = result instanceof Reply ? result : new Reply(200, result);
    return new Response(reply.status === 204 ? null : JSON.stringify(reply.body), { status: reply.status });
  });

  return {
    calls,
    find: (method: string, path: string) => calls.filter((call) => call.method === method && call.path === path)
  };
}

export function renderApp(path = "/") {
  return render(
    <MemoryRouter basename="/admin" initialEntries={["/admin" + path]}>
      <App />
    </MemoryRouter>
  );
}
