import { describe, expect, it } from "vitest";
import { resolveReturnTo } from "../../lib/auth-flow";

describe("resolveReturnTo", () => {
  it.each([
    null, undefined, 42, {}, ["/me"], "", " ", "me", " /me",
    "https://evil.com", "javascript:alert(1)", "//evil.com", "///evil.com", "//user@evil.com",
    "/\\evil.com", "/me\\path", "/\t/evil.com", "/me\r", "/me\n", "/me\0", "/me\x1f", "/me\x7f",
    "/bad%zz", "/bad path"
  ])("외부 또는 잘못된 경로 %j를 홈으로 돌린다", (value) => {
    expect(resolveReturnTo(value)).toBe("/");
  });

  it.each(["/", "/me?tab=account#account-delete-section", "/practice/I?promptId=1", "/search?q=a%20b"])(
    "내부 경로 %s를 그대로 유지한다",
    (path) => {
      expect(resolveReturnTo(path)).toBe(path);
    }
  );
});
