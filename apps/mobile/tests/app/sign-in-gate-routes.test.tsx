// 모바일은 로그인해야 쓸 수 있다(2026-11-30 사용자 결정: 모바일에서 게스트 쓰기를 없앰. 웹·서버의 게스트 기능은 그대로).
// 쓰기 화면(연습 질문 목록·도장 카드·완료, 영어일기, 지금 영어로)에 로그인하지 않은 채 들어오면(딥링크 포함)
// 그 화면을 그리지 않고 로그인 화면으로 보내며, 로그인한 뒤 원래 가려던 곳으로 돌아오게 한다(redirectTo).
// 세션을 불러오는 동안은 보내지 않고 기다린다(로비 src/app/index.tsx와 같은 방식).
import { render, screen } from "@testing-library/react-native";
import { Redirect, useLocalSearchParams } from "expo-router";
import type { ComponentType } from "react";
import { buildReturnPath } from "@/components/sign-in-gate";
import { useSession } from "@/lib/session";
import type { AuthUser } from "@/lib/types";

jest.mock("expo-router", () => ({
  Redirect: jest.fn(() => null),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => false) },
  useLocalSearchParams: jest.fn(),
  useFocusEffect: jest.fn()
}));
jest.mock("@react-navigation/native", () => ({ useIsFocused: jest.fn(() => true), useNavigation: jest.fn(() => ({})) }));
jest.mock("expo-symbols", () => {
  const React = jest.requireActual("react");
  return { SymbolView: (props: object) => React.createElement("ExpoSymbolView", props) };
});
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(() => Promise.resolve(null)),
  setItemAsync: jest.fn(() => Promise.resolve()),
  deleteItemAsync: jest.fn(() => Promise.resolve())
}));
jest.mock("expo-notifications", () => ({}));
jest.mock("expo-crypto", () => ({ randomUUID: jest.fn(() => "uuid") }));
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/session", () => ({ useSession: jest.fn() }));
jest.mock("@/lib/api", () => new Proxy({}, { get: () => jest.fn(() => new Promise(() => undefined)) }));

const signedInUser: AuthUser = { id: 9, email: "gate@example.com", displayName: "학습자", admin: false };

function setSession(currentUser: AuthUser | null, isHydrating = false) {
  jest.mocked(useSession).mockReturnValue({
    currentUser,
    isHydrating,
    refreshSession: jest.fn(),
    setSessionUser: jest.fn(),
    signIn: jest.fn(),
    signInWithApple: jest.fn(),
    signInWithSocial: jest.fn(),
    signOut: jest.fn()
  });
}

function setParams(params: Record<string, string>) {
  jest.mocked(useLocalSearchParams).mockReturnValue(params as unknown as ReturnType<typeof useLocalSearchParams>);
}

type RouteCase = {
  name: string;
  load: () => ComponentType;
  params: Record<string, string>;
  returnPath: string;
};

const ROUTES: RouteCase[] = [
  {
    name: "연습 질문 목록 /practice/[difficulty]",
    load: () => require("@/app/practice/[difficulty]").default,
    params: { difficulty: "B" },
    returnPath: "/practice/B"
  },
  {
    name: "도장 카드 작성 /practice/write",
    load: () => require("@/app/practice/write").default,
    params: { difficulty: "A", promptId: "prompt-1", mode: "rewrite" },
    returnPath: "/practice/write?difficulty=A&promptId=prompt-1&mode=rewrite"
  },
  {
    name: "도장 카드 피드백 /practice/feedback",
    load: () => require("@/app/practice/feedback").default,
    params: { difficulty: "A", promptId: "prompt-1" },
    returnPath: "/practice/feedback?difficulty=A&promptId=prompt-1"
  },
  {
    name: "연습 완료 /practice/complete(룹 안내는 돌아올 곳에 넣지 않음)",
    load: () => require("@/app/practice/complete").default,
    params: { difficulty: "A", promptId: "prompt-1", loopNotice: "+10룹" },
    returnPath: "/practice/complete?difficulty=A&promptId=prompt-1"
  },
  { name: "영어일기 목록 /diary", load: () => require("@/app/diary/index").default, params: {}, returnPath: "/diary" },
  { name: "영어일기 쓰기 /diary/write", load: () => require("@/app/diary/write").default, params: {}, returnPath: "/diary/write" },
  {
    name: "영어일기 한 편 /diary/[entryId]",
    load: () => require("@/app/diary/[entryId]").default,
    params: { entryId: "entry-7" },
    returnPath: "/diary/entry-7"
  },
  {
    name: "영어일기 완료 /diary/complete",
    load: () => require("@/app/diary/complete").default,
    params: { entryId: "entry-7", loopNotice: "+30룹" },
    returnPath: "/diary/complete?entryId=entry-7"
  },
  {
    name: "지금 영어로 /now(알림에서 연 딥링크)",
    load: () => require("@/app/now").default,
    params: { reminder: "open" },
    returnPath: "/now?reminder=open"
  }
];

beforeEach(() => {
  jest.mocked(Redirect).mockClear();
});

describe("로그인하지 않은 채 쓰기 화면에 들어오면", () => {
  it.each(ROUTES)("$name: 화면을 그리지 않고 로그인 화면으로 보내며, 로그인 뒤 그 화면으로 돌아온다", async ({ load, params, returnPath }) => {
    setSession(null);
    setParams(params);
    const Screen = load();

    await render(<Screen />);

    expect(Redirect).toHaveBeenCalled();
    expect(jest.mocked(Redirect).mock.calls.at(-1)?.[0]).toEqual({
      href: `/login?redirectTo=${encodeURIComponent(returnPath)}`
    });
    expect(screen.toJSON()).toBeNull();
  });

  it.each(ROUTES)("$name: 세션을 불러오는 동안은 보내지 않고 불러오는 중 표시만 보인다", async ({ load, params }) => {
    setSession(null, true);
    setParams(params);
    const Screen = load();

    await render(<Screen />);

    expect(Redirect).not.toHaveBeenCalled();
    expect(screen.getByLabelText("불러오는 중")).toBeOnTheScreen();
  });
});

describe("돌아올 경로(buildReturnPath)", () => {
  it("빈 값은 빼고, 여러 값이면 첫 값만 쓰며, 값은 주소에 맞게 바꾼다", () => {
    expect(buildReturnPath("/practice/write", { difficulty: "A", promptId: "", mode: undefined })).toBe(
      "/practice/write?difficulty=A"
    );
    expect(buildReturnPath("/now", { reminder: ["open", "settings"] })).toBe("/now?reminder=open");
    expect(buildReturnPath("/practice/write", { prefillExpression: "a b&c" })).toBe(
      "/practice/write?prefillExpression=a+b%26c"
    );
    expect(buildReturnPath("/diary")).toBe("/diary");
  });
});

describe("로그인한 사용자는", () => {
  it("로그인 화면으로 보내지 않는다", async () => {
    setSession(signedInUser);
    setParams({ difficulty: "B" });
    const Screen = ROUTES[0].load();

    await render(<Screen />);

    expect(Redirect).not.toHaveBeenCalled();
  });
});
