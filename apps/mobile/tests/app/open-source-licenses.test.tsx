// 안내 문서 '오픈소스 라이선스': 앱 글꼴(WriteLoop Sans, SIL OFL 1.1)과 3D 모델 출처를 보이고, 내정보의 안내 문서 목록에서 연다.
import { readFileSync } from "fs";
import { join } from "path";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { router, useLocalSearchParams } from "expo-router";
import LegalDocumentScreen from "@/app/legal/[document]";
import MeScreen from "@/app/me";
import { getLegalDocument } from "@/lib/legal-documents";
import { WRITELOOP_SANS_LICENSE_TEXT, licenseParagraphs } from "@/lib/open-source-notices";
import { useSession } from "@/lib/session";
import type { AuthUser } from "@/lib/types";

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({}))
}));
jest.mock("expo-symbols", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { SymbolView: () => React.createElement("SymbolViewMock") };
});
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/session", () => ({ useSession: jest.fn() }));
jest.mock("@/lib/api", () => ({ deleteAccount: jest.fn(), updateProfile: jest.fn() }));
jest.mock("@/lib/home-tutorial", () => ({ requestHomeTutorialReplay: jest.fn() }));

const OFL_FILE = join(__dirname, "..", "..", "assets", "fonts", "OFL-WriteLoopSans.txt");

function mockSession(currentUser: AuthUser | null) {
  jest.mocked(useSession).mockReturnValue({
    currentUser,
    isHydrating: false,
    refreshSession: jest.fn(async () => currentUser),
    setSessionUser: jest.fn(),
    signIn: jest.fn(),
    signInWithApple: jest.fn(),
    signInWithSocial: jest.fn(),
    signOut: jest.fn(async () => undefined)
  } as unknown as ReturnType<typeof useSession>);
}

const words = (text: string) => text.split(/\s+/).filter(Boolean);

beforeEach(() => {
  jest.mocked(router.push).mockReset();
});

describe("라이선스 원문", () => {
  test("앱에 넣은 WriteLoop Sans 라이선스 글은 글꼴 폴더의 OFL 파일과 같다", () => {
    expect(WRITELOOP_SANS_LICENSE_TEXT).toBe(readFileSync(OFL_FILE, "utf8").replace(/\r\n/g, "\n"));
  });

  test("문단으로 다시 이어도 구분선 말고는 낱말 하나 빠지거나 바뀌지 않는다", () => {
    const original = WRITELOOP_SANS_LICENSE_TEXT.split("\n")
      .filter((line) => !/^\s*[-=]{5,}\s*$/.test(line))
      .join("\n");
    expect(words(licenseParagraphs(WRITELOOP_SANS_LICENSE_TEXT).join(" "))).toEqual(words(original));
  });

  test("줄을 맞춰 끊은 글은 한 문단으로 잇고, 대문자 제목과 목록 항목은 따로 둔다", () => {
    const sample = ["TITLE", "=====", "", "PREAMBLE", "The goals of", "the license.", "", "- first", "  item", "- second", "1) one", "two"].join("\n");
    expect(licenseParagraphs(sample)).toEqual(["TITLE", "PREAMBLE", "The goals of the license.", "- first item", "- second", "1) one two"]);
  });
});

describe("오픈소스 라이선스 문서 화면", () => {
  test("글꼴 저작권·라이선스, 3D 모델 출처, OFL 전문이 보이고 시행일은 없다", async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ document: "open-source-licenses" });
    await render(<LegalDocumentScreen />);

    expect(screen.getByRole("header", { name: "오픈소스 라이선스" })).toBeOnTheScreen();
    expect(screen.getByText(/Pretendard 1\.3\.9\(Copyright \(c\) 2021, Kil Hyung-jin/)).toBeOnTheScreen();
    expect(screen.getByText(/SIL Open Font License 1\.1을 따르며, 전문은 아래에 있습니다/)).toBeOnTheScreen();
    expect(screen.getByText(/Kenney Furniture Kit 2\.0.*CC0 1\.0/)).toBeOnTheScreen();
    expect(screen.getByText(/Kenney Fantasy Town Kit 2\.0.*CC0 1\.0/)).toBeOnTheScreen();
    // 2026-11-30: 발소리 출처(Dan SFX, 표기는 선택이지만 적는다)
    expect(screen.getByText(/Dan SFX의 Free Sound Pack 02 – Footsteps/)).toBeOnTheScreen();
    expect(screen.getByText(/Adobe Mixamo 이용 약관/)).toBeOnTheScreen();
    expect(screen.getByRole("header", { name: "WriteLoop Sans 라이선스 원문(SIL Open Font License 1.1)" })).toBeOnTheScreen();
    for (const paragraph of licenseParagraphs(WRITELOOP_SANS_LICENSE_TEXT)) {
      expect(screen.getAllByText(paragraph).length).toBeGreaterThan(0);
    }
    expect(screen.getByText("SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007")).toBeOnTheScreen();
    expect(screen.queryByText(/시행일/)).toBeNull();
  });

  test("개인정보처리방침은 시행일을 그대로 보인다", async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ document: "privacy-policy" });
    await render(<LegalDocumentScreen />);
    expect(screen.getByText(`시행일 ${getLegalDocument("privacy-policy")!.effectiveDate}`)).toBeOnTheScreen();
  });
});

describe("내정보의 안내 문서 목록", () => {
  const user: AuthUser = { id: 7, email: "oss@example.com", displayName: "오픈", socialProvider: null, admin: false } as AuthUser;

  test.each([
    ["로그인한 사용자", user],
    ["로그인 전", null]
  ])("%s: '오픈소스 라이선스'와 '개인정보처리방침'을 누르면 그 안내 문서를 연다", async (_name, currentUser) => {
    mockSession(currentUser);
    jest.mocked(useLocalSearchParams).mockReturnValue({});
    await render(<MeScreen />);

    await fireEvent.press(screen.getByRole("button", { name: "오픈소스 라이선스" }));
    await fireEvent.press(screen.getByRole("button", { name: "개인정보처리방침" }));
    expect(jest.mocked(router.push).mock.calls).toEqual([
      [{ pathname: "/legal/[document]", params: { document: "open-source-licenses" } }],
      [{ pathname: "/legal/[document]", params: { document: "privacy-policy" } }]
    ]);
  });
});
