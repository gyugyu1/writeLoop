import * as SecureStore from "expo-secure-store";
import { activeStorageOwnerScopeNow, getActiveStorageOwnerScope, setActiveStorageOwnerScope } from "@/lib/storage-owner";

jest.mock("expo-secure-store", () => ({ getItemAsync: jest.fn() }));

it("기기에서 늦게 읽은 사용자보다 세션이 정한 사용자를 유지한다", async () => {
  let finish!: (value: string) => void;
  jest.mocked(SecureStore.getItemAsync).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  const reading = getActiveStorageOwnerScope();
  setActiveStorageOwnerScope(8);
  finish(JSON.stringify({ id: 7 }));
  await expect(reading).resolves.toBe("user:8");
  expect(activeStorageOwnerScopeNow()).toBe("user:8");
});
