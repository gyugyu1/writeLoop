import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { ScrollView } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import LegalDocumentScreen from "@/app/legal/[document]";
import MeScreen from "@/app/me";
import SupportFeedbackScreen from "@/app/support-feedback";
import { deleteAccount, submitUserFeedback, updateProfile } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { AuthUser } from "@/lib/types";

// 2026-11-29 모바일 UI 개편(7c): 내정보·의견 보내기·안내 문서 화면의 새 배치와 그대로 남은 동작.
jest.mock("expo-router", () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    dismissTo: jest.fn(),
    back: jest.fn(),
    canGoBack: jest.fn(() => true)
  },
  useLocalSearchParams: jest.fn(() => ({}))
}));
jest.mock("expo-symbols", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { SymbolView: (props: object) => React.createElement("ExpoSymbolView", props) };
});
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);
jest.mock("@/lib/session", () => ({ useSession: jest.fn() }));
jest.mock("@/lib/home-tutorial", () => ({ requestHomeTutorialReplay: jest.fn() }));
jest.mock("@/lib/api", () => ({
  deleteAccount: jest.fn(),
  updateProfile: jest.fn(),
  submitUserFeedback: jest.fn()
}));

function user(overrides: Partial<AuthUser> = {}): AuthUser {
  return { id: 7, email: "qa-7c@example.com", displayName: "큐에이", socialProvider: null, admin: false, ...overrides };
}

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

async function flushAsync() {
  for (let index = 0; index < 6; index += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

beforeEach(() => {
  jest.mocked(router.push).mockReset();
  jest.mocked(router.replace).mockReset();
  jest.mocked(router.back).mockReset();
  jest.mocked(router.canGoBack).mockReset().mockReturnValue(true);
  jest.mocked(useLocalSearchParams).mockReset().mockReturnValue({});
  jest.mocked(submitUserFeedback).mockReset();
  jest.mocked(updateProfile).mockReset();
  jest.mocked(deleteAccount).mockReset();
});

describe("내정보", () => {
  it("머리는 '내정보'이고 아래 탭바는 없다(로비 메뉴 개편으로 탭바를 없앰)", async () => {
    mockSession(user());
    await render(<MeScreen />);

    // 화면 머리 하나뿐이다(전에는 아래 탭바의 탭 이름이 하나 더 있었다)
    expect(screen.getAllByText("내정보")).toHaveLength(1);
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.queryByText("계정 설정")).toBeNull();
  });

  it("머리 왼쪽 '뒤로 가기'는 앞 화면이 있으면 돌아가고, 없으면 로비로 바꾼다", async () => {
    mockSession(user());
    await render(<MeScreen />);

    jest.mocked(router.canGoBack).mockReturnValue(true);
    await fireEvent.press(screen.getByRole("button", { name: "뒤로 가기" }));
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.replace).not.toHaveBeenCalled();

    jest.mocked(router.canGoBack).mockReturnValue(false);
    await fireEvent.press(screen.getByRole("button", { name: "뒤로 가기" }));
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.dismissTo).toHaveBeenCalledWith("/");
  });

  it("로비 '이용 안내'로 열면(section=help) '도움말과 의견' 칸까지 내려 준다", async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ section: "help" });
    mockSession(user());
    await render(<MeScreen />);
    // 시험용 ScrollView는 scrollTo를 가짜 함수로 둔다
    const scroll = ScrollView.prototype as unknown as { scrollTo: jest.Mock };
    scroll.scrollTo.mockClear();

    await fireEvent(screen.getByTestId("me-help-section"), "layout", { nativeEvent: { layout: { x: 0, y: 640, width: 360, height: 200 } } });

    expect(screen.getByText("도움말과 의견")).toBeOnTheScreen();
    expect(scroll.scrollTo).toHaveBeenCalledTimes(1);
    expect(scroll.scrollTo).toHaveBeenCalledWith({ y: 624, animated: false });
  });

  it("로그인 전에는 라룹이 말풍선으로 안내하고, 로그인하러 가기와 의견·문제 보내기가 각자 갈 곳으로 간다", async () => {
    mockSession(null);
    await render(<MeScreen />);

    expect(screen.getByText("로그인이 필요해요")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "로그인하러 가기" }));
    expect(router.push).toHaveBeenLastCalledWith("/login");

    await fireEvent.press(screen.getByRole("button", { name: "의견·문제 보내기" }));
    expect(router.push).toHaveBeenLastCalledWith({ pathname: "/support-feedback", params: { source: "me_guest" } });
  });

  it("계정 정보는 이름·이메일·로그인 방식을 한 줄씩 보인다", async () => {
    mockSession(user({ socialProvider: "KAKAO" }));
    await render(<MeScreen />);

    expect(screen.getByText("내 계정 정보")).toBeOnTheScreen();
    expect(screen.getAllByText("큐에이")).toHaveLength(1);
    expect(screen.getByText("qa-7c@example.com")).toBeOnTheScreen();
    expect(screen.getByText("카카오")).toBeOnTheScreen();
    // 소셜 계정은 비밀번호 칸 대신 안내를 보인다
    expect(screen.getByText("소셜 로그인 계정")).toBeOnTheScreen();
    expect(screen.queryByLabelText("현재 비밀번호")).toBeNull();
  });

  it("도움말 목록의 의견·문제 보내기는 내정보에서 연 것으로 의견 화면에 간다", async () => {
    mockSession(user());
    await render(<MeScreen />);

    await fireEvent.press(screen.getByRole("button", { name: "의견·문제 보내기" }));
    expect(router.push).toHaveBeenLastCalledWith({ pathname: "/support-feedback", params: { source: "me" } });
  });

  it("계정 삭제는 시작을 눌러야 확인 칸이 열리고, 확인 문구가 틀리면 지우지 않는다", async () => {
    mockSession(user());
    await render(<MeScreen />);

    expect(screen.queryByText("계정 영구 삭제")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "계정 삭제 시작" }));
    await fireEvent.changeText(screen.getByLabelText("확인 문구"), "삭제");
    await fireEvent.press(screen.getByRole("button", { name: "계정 영구 삭제" }));
    await flushAsync();

    expect(deleteAccount).not.toHaveBeenCalled();
    expect(screen.getByText("계정을 삭제하려면 확인 문구로 '탈퇴'를 입력해 주세요.")).toBeOnTheScreen();
  });
});

describe("의견 보내기", () => {
  it("머리 알약과 말풍선 제목을 보이고, 뒤로 가기는 앞 화면으로 돌아간다", async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ source: "me" });
    await render(<SupportFeedbackScreen />);

    expect(screen.getByRole("header", { name: "의견 보내기" })).toBeOnTheScreen();
    expect(screen.getByRole("header", { name: "어떤 점을 다듬으면 좋을까요?" })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "뒤로 가기" }));
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it("앞 화면이 없으면 홈으로 바꿔 간다", async () => {
    jest.mocked(router.canGoBack).mockReturnValue(false);
    await render(<SupportFeedbackScreen />);

    await fireEvent.press(screen.getByRole("button", { name: "뒤로 가기" }));
    expect(router.dismissTo).toHaveBeenCalledWith("/");
  });

  it("의견 종류는 하나만 골라지고, 고른 것을 선택됨으로 알린다(오류 코드가 있으면 오류 신고가 먼저)", async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ source: "practice", errorCode: "E-1" });
    await render(<SupportFeedbackScreen />);

    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(3);
    expect(radios[0]).toBeSelected();
    expect(radios[1]).not.toBeSelected();

    await fireEvent.press(within(radios[1]).getByText("개선 아이디어"));
    expect(screen.getAllByRole("radio")[1]).toBeSelected();
    expect(screen.getAllByRole("radio")[0]).not.toBeSelected();
  });

  it("5자 미만이면 보내기가 막혀 있고, 적으면 보낸 뒤 완료 안내와 홈으로 돌아가기를 보인다", async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ source: "me" });
    jest.mocked(submitUserFeedback).mockResolvedValue(undefined as never);
    await render(<SupportFeedbackScreen />);

    expect(screen.getByRole("button", { name: "의견 보내기" })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText("의견 내용"), "버튼이 너무 작아요");
    await fireEvent.changeText(screen.getByLabelText("답변받을 이메일"), " me@example.com ");
    expect(screen.getByRole("button", { name: "의견 보내기" })).not.toBeDisabled();

    await fireEvent.press(screen.getByRole("button", { name: "의견 보내기" }));
    await flushAsync();

    expect(submitUserFeedback).toHaveBeenCalledWith(
      expect.objectContaining({
        category: "IDEA",
        message: "버튼이 너무 작아요",
        contactEmail: "me@example.com",
        sourceScreen: "me"
      })
    );
    expect(screen.getByText("소중한 의견을 받았어요")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "홈으로 돌아가기" }));
    expect(router.dismissTo).toHaveBeenCalledWith("/");
  });

  it("보내기가 실패하면 서버 문구를 보이고 쓰던 글은 남는다", async () => {
    jest.mocked(submitUserFeedback).mockRejectedValue(new Error("지금은 보낼 수 없어요."));
    await render(<SupportFeedbackScreen />);

    await fireEvent.changeText(screen.getByLabelText("의견 내용"), "다섯 글자 넘게");
    await fireEvent.press(screen.getByRole("button", { name: "의견 보내기" }));
    await flushAsync();

    expect(screen.getByText("지금은 보낼 수 없어요.")).toBeOnTheScreen();
    expect(screen.getByLabelText("의견 내용").props.value).toBe("다섯 글자 넘게");
  });
});

describe("안내 문서", () => {
  it("문서 제목을 화면의 큰 제목으로, 머리 알약은 '안내 문서'로 보이고 뒤로 가기로 돌아간다", async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ document: "privacy-policy" });
    await render(<LegalDocumentScreen />);

    expect(screen.getByText("안내 문서")).toBeOnTheScreen();
    expect(screen.getByText(/^시행일 /)).toBeOnTheScreen();
    expect(screen.getAllByRole("header").length).toBeGreaterThan(2);
    await fireEvent.press(screen.getByRole("button", { name: "뒤로 가기" }));
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it("없는 문서면 찾지 못했다고 알린다", async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ document: "nope" });
    await render(<LegalDocumentScreen />);

    expect(screen.getByText("문서를 찾지 못했어요")).toBeOnTheScreen();
  });
});
