import * as SecureStore from "expo-secure-store";
import { activeStorageOwnerScopeNow, getActiveStorageOwnerScope, setActiveStorageOwnerScope } from "@/lib/storage-owner";

jest.mock("expo-secure-store", () => ({ getItemAsync: jest.fn() }));

it("초기에 읽은 계정이 로그아웃 뒤 도착해도 저장소 주인은 게스트로 남는다", async () => {
  let finishRead!: (value: string) => void;
  jest.mocked(SecureStore.getItemAsync).mockReturnValueOnce(new Promise((resolve) => { finishRead = resolve; }));
  const initialRead = getActiveStorageOwnerScope();
  setActiveStorageOwnerScope(null);
  finishRead(JSON.stringify({ id: 7 }));
  expect(await initialRead).toBe("guest");
  expect(activeStorageOwnerScopeNow()).toBe("guest");
});
