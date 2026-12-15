// @vitest-environment node
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, it, vi } from "vitest";

const origin = "https://writeloop.kr";
const cacheName = "writeloop-admin-shell-v2";

function worker() {
  const listeners: Record<string, (event: object) => void> = {};
  const caches = {
    keys: async () => ["web-shell", "writeloop-admin-shell-v1", cacheName],
    delete: vi.fn(),
    match: vi.fn().mockResolvedValue(new Response("offline"))
  };
  const self = {
    location: { origin },
    clients: { claim: vi.fn() },
    addEventListener: (name: string, listener: (event: object) => void) => {
      listeners[name] = listener;
    }
  };
  const fetch = vi.fn().mockRejectedValue(new Error("offline"));
  runInNewContext(readFileSync("public/sw.js", "utf8"), { self, caches, fetch, URL, Response });
  return { listeners, caches };
}

it("활성화할 때 이전 관리자 셸만 지운다", async () => {
  const { listeners, caches } = worker();
  const waitUntil = vi.fn();
  listeners.activate({ waitUntil });
  await waitUntil.mock.calls[0][0];
  expect(caches.delete.mock.calls).toEqual([["writeloop-admin-shell-v1"]]);
});

it("사용자 웹, API, 유사 경로, 다른 오리진의 탐색을 가로채지 않는다", () => {
  const { listeners } = worker();
  const respondWith = vi.fn();
  for (const path of ["/", "/api/auth/me", "/administrator", "https://other.invalid/admin/"]) {
    const request = { url: new URL(path, origin).href, method: "GET", mode: "navigate" };
    listeners.fetch({ request, respondWith });
  }
  expect(respondWith).not.toHaveBeenCalled();
});

it("오프라인에서 관리자 하위 경로는 관리자 셸로 복구한다", async () => {
  const { listeners, caches } = worker();
  const request = { url: origin + "/admin/reviews", method: "GET", mode: "navigate" };
  const respondWith = vi.fn();
  listeners.fetch({ request, respondWith });
  const response = await respondWith.mock.calls[0][0];
  expect(await response.text()).toBe("offline");
  expect(caches.match).toHaveBeenCalledWith("/admin/", { cacheName });
});
