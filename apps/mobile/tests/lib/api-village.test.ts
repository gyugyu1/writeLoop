import { apiFetch } from "@/lib/api/http";
import { getVillage } from "@/lib/api/village";

jest.mock("@/lib/api/http", () => ({
  apiFetch: jest.fn(),
  parseApiError: jest.fn(async () => new Error("조회 실패"))
}));

test("인증 요청 경로로 마을을 조회하고 uint32 최댓값과 버전을 보존한다", async () => {
  const descriptor = { seed: 4294967295, layoutVersion: 2 };
  jest.mocked(apiFetch).mockResolvedValueOnce({ ok: true, json: async () => descriptor } as Response);
  await expect(getVillage()).resolves.toEqual(descriptor);
  expect(apiFetch).toHaveBeenCalledWith("/api/village");
});

test("HTTP 오류와 손상된 배치 정보는 기본 배치로 복귀할 수 있게 호출자에게 전달한다", async () => {
  jest.mocked(apiFetch).mockResolvedValueOnce({ ok: false } as Response);
  await expect(getVillage()).rejects.toThrow("조회 실패");
  for (const seed of [0, -1, 4294967296, "1"]) {
    jest.mocked(apiFetch).mockResolvedValueOnce({ ok: true, json: async () => ({ seed, layoutVersion: 1 }) } as Response);
    await expect(getVillage()).rejects.toThrow();
  }
});
