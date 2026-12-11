import { completeFeedbackSession } from "@/lib/api";
import { apiFetch } from "@/lib/api/http";

jest.mock("@/lib/api/http", () => ({ ...jest.requireActual("@/lib/api/http"), apiFetch: jest.fn() }));

beforeEach(() => {
  jest.mocked(apiFetch).mockReset();
  jest.mocked(apiFetch).mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ sessionId: "s", status: "COMPLETED" })
  } as Response);
});

const sentBody = () => JSON.parse(String(jest.mocked(apiFetch).mock.calls[0][1]?.body));

it("참고하고 완료할 때만 softComplete를 보낸다", async () => {
  await completeFeedbackSession("s", "guest", { softComplete: true });
  expect(sentBody()).toEqual({ guestId: "guest", softComplete: true });

  jest.mocked(apiFetch).mockClear();
  await completeFeedbackSession("s", "guest");
  expect(sentBody()).toEqual({ guestId: "guest" });
});
