// 시청 앞 마을 건의 게시판 창: 탭·목록·추천(비추천 없음)·글 메뉴(삭제/신고/숨기기/차단)·글쓰기(익명 토글, 글자 수)·은은한 선물 안내.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import SuggestionBoardSheet from "@/components/suggestion-board/suggestion-board-sheet";
import * as api from "@/lib/api";
import type { SuggestionPost } from "@/lib/types";

jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context/jest/mock").default,
  useSafeAreaInsets: () => ({ top: 24, bottom: 24, left: 0, right: 0 })
}));
jest.mock("@/lib/api", () => ({
  getSuggestions: jest.fn(),
  createSuggestion: jest.fn(),
  deleteSuggestion: jest.fn(),
  toggleSuggestionUpvote: jest.fn(),
  reportSuggestion: jest.fn(),
  hideSuggestion: jest.fn(),
  blockSuggestionAuthor: jest.fn()
}));

const mocked = jest.mocked(api);

function post(overrides: Partial<SuggestionPost> = {}): SuggestionPost {
  return {
    id: 1,
    title: "마을 의자",
    content: "광장에 의자를 추가해 주세요.",
    anonymous: true,
    authorDisplayName: "마을 주민",
    isMine: false,
    isBest: false,
    upvotedByMe: false,
    reportedByMe: false,
    upvoteCount: 2,
    status: "OPEN",
    adminReply: null,
    adminRepliedAt: null,
    createdAt: "2026-12-06T02:00:00Z",
    updatedAt: "2026-12-06T02:00:00Z",
    ...overrides
  };
}
const pageOf = (items: SuggestionPost[], hasNext = false, page = 0) => ({ items, page, size: 20, hasNext });

function listFor(map: Partial<Record<"best" | "latest" | "done", SuggestionPost[]>>) {
  mocked.getSuggestions.mockImplementation(async (tab) => pageOf(map[tab] ?? []));
}

async function renderSheet(props: Partial<React.ComponentProps<typeof SuggestionBoardSheet>> = {}) {
  const onClose = jest.fn();
  const onChanged = jest.fn();
  await render(<SuggestionBoardSheet visible userId={7} onClose={onClose} onChanged={onChanged} {...props} />);
  return { onClose, onChanged };
}

/** Android 뒤로 가기(Modal의 onRequestClose) */
async function androidBack() {
  const root = screen.root!;
  // 창(Modal)이 맨 위 호스트라 root 자신이거나 그 안에 있다
  const modal = root.type === "Modal" ? root : root.queryAll((instance) => instance.type === "Modal")[0];
  expect(modal).toBeDefined();
  await act(async () => { modal.props.onRequestClose(); });
}

const press = (name: string | RegExp) => fireEvent.press(screen.getByRole("button", { name }));

beforeEach(() => {
  jest.resetAllMocks();
  listFor({});
});

describe("열기와 안내", () => {
  it("닫혀 있거나 로그인한 사용자가 없으면 아무것도 그리지 않고 요청도 하지 않는다", async () => {
    await render(<SuggestionBoardSheet visible={false} userId={7} onClose={jest.fn()} />);
    await render(<SuggestionBoardSheet visible userId={null} onClose={jest.fn()} />);
    expect(screen.queryByTestId("suggestion-board")).toBeNull();
    expect(mocked.getSuggestions).not.toHaveBeenCalled();
  });

  it("제목·글쓰기 버튼·정해진 안내 문구·세 탭을 보이고 베스트 탭을 먼저 불러온다", async () => {
    listFor({ best: [post()] });
    await renderSheet();
    expect(screen.getByRole("header", { name: "마을 건의 게시판" })).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "글쓰기" })).toBeOnTheScreen();
    expect(screen.getByText("개발자가 하나하나 읽고 있어요. 도움이 된 제안에는 특별한 작은 선물이 찾아갈 수도 있어요.")).toBeOnTheScreen();
    expect(screen.getAllByRole("tab").map((tab) => tab.props.accessibilityLabel)).toEqual(["베스트", "최신", "반영됨"]);
    expect(screen.getByRole("tab", { name: "베스트" }).props.accessibilityState).toMatchObject({ selected: true });
    await waitFor(() => expect(screen.getByText("마을 의자")).toBeOnTheScreen());
    expect(mocked.getSuggestions).toHaveBeenCalledWith("best", 0, 20);
  });

  it("× 버튼과 Android 뒤로 가기로 닫힌다", async () => {
    const { onClose } = await renderSheet();
    await press("닫기");
    expect(onClose).toHaveBeenCalledTimes(1);
    await androidBack();
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe("탭과 목록", () => {
  it("탭을 누르면 그 탭을 처음 한 번만 불러오고, 빈 탭은 안내를 보인다", async () => {
    listFor({ best: [post()], latest: [post({ id: 2, title: "새 글" })] });
    await renderSheet();
    await waitFor(() => expect(screen.getByText("마을 의자")).toBeOnTheScreen());
    await fireEvent.press(screen.getByRole("tab", { name: "최신" }));
    await waitFor(() => expect(screen.getByText("새 글")).toBeOnTheScreen());
    await fireEvent.press(screen.getByRole("tab", { name: "반영됨" }));
    await waitFor(() => expect(screen.getByTestId("suggestion-empty-done")).toBeOnTheScreen());
    expect(screen.getByText("아직 반영된 건의가 없어요")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("tab", { name: "베스트" }));
    expect(screen.getByText("마을 의자")).toBeOnTheScreen();
    expect(mocked.getSuggestions.mock.calls.map((call) => call[0])).toEqual(["best", "latest", "done"]);
  });

  it("불러오지 못하면 안내와 '다시 불러오기'를 보이고, 다시 누르면 불러온다", async () => {
    mocked.getSuggestions.mockRejectedValueOnce(new Error("Network request failed"));
    await renderSheet();
    await waitFor(() => expect(screen.getByText("건의 글을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.")).toBeOnTheScreen());
    listFor({ best: [post()] });
    await press("다시 불러오기");
    await waitFor(() => expect(screen.getByText("마을 의자")).toBeOnTheScreen());
  });

  it("끝에 닿으면 다음 쪽을 붙이고(같은 글은 한 번만), 당겨서 새로고침하면 처음부터 다시 불러온다", async () => {
    mocked.getSuggestions
      .mockResolvedValueOnce(pageOf([post({ id: 1, title: "첫째" }), post({ id: 2, title: "둘째" })], true, 0))
      .mockResolvedValueOnce(pageOf([post({ id: 2, title: "둘째" }), post({ id: 3, title: "셋째" })], false, 1));
    await renderSheet();
    await waitFor(() => expect(screen.getByText("첫째")).toBeOnTheScreen());
    await act(async () => { screen.getByTestId("suggestion-list").props.onEndReached?.(); });
    await waitFor(() => expect(screen.getByText("셋째")).toBeOnTheScreen());
    expect(screen.getAllByText("둘째")).toHaveLength(1);
    expect(mocked.getSuggestions).toHaveBeenLastCalledWith("best", 1, 20);

    mocked.getSuggestions.mockResolvedValueOnce(pageOf([post({ id: 9, title: "새로 온 글" })]));
    await act(async () => { screen.getByTestId("suggestion-list").props.refreshControl.props.onRefresh(); });
    await waitFor(() => expect(screen.getByText("새로 온 글")).toBeOnTheScreen());
    expect(screen.queryByText("첫째")).toBeNull();
    expect(mocked.getSuggestions).toHaveBeenLastCalledWith("best", 0, 20);
  });
});

describe("글 카드", () => {
  it("상태·베스트 배지, 제목·본문, 작성자·날짜, 개발자 공식 답변을 보인다", async () => {
    listFor({
      best: [
        post({ id: 1, isBest: true, status: "PLANNED", authorDisplayName: "마을 주민" }),
        post({ id: 2, anonymous: false, authorDisplayName: "라룹", status: "DONE", adminReply: "광장에 의자를 놓았어요.", adminRepliedAt: "2026-12-06T03:00:00Z" }),
        post({ id: 3, status: "DECLINED" }),
        post({ id: 4, status: "REVIEWING" })
      ]
    });
    await renderSheet();
    await waitFor(() => expect(screen.getByTestId("suggestion-card-1")).toBeOnTheScreen());
    const first = within(screen.getByTestId("suggestion-card-1"));
    expect(first.getByText("반영 예정")).toBeOnTheScreen();
    expect(first.getByText("베스트")).toBeOnTheScreen();
    expect(first.getByText("마을 주민 · 12월 6일")).toBeOnTheScreen();
    const second = within(screen.getByTestId("suggestion-card-2"));
    expect(second.getByText("반영 완료")).toBeOnTheScreen();
    expect(second.getByText("라룹 · 12월 6일")).toBeOnTheScreen();
    expect(second.queryByText("베스트")).toBeNull();
    expect(within(screen.getByTestId("suggestion-reply-2")).getByText("개발자 공식 답변 · 12월 6일")).toBeOnTheScreen();
    expect(within(screen.getByTestId("suggestion-reply-2")).getByText("광장에 의자를 놓았어요.")).toBeOnTheScreen();
    expect(screen.queryByTestId("suggestion-reply-1")).toBeNull();
    expect(within(screen.getByTestId("suggestion-card-3")).getByText("보류")).toBeOnTheScreen();
    expect(within(screen.getByTestId("suggestion-card-4")).getByText("검토 중")).toBeOnTheScreen();
  });

  it("추천 버튼만 있다(비추천·싫어요 버튼도 글도 없다)", async () => {
    listFor({ best: [post()] });
    await renderSheet();
    await waitFor(() => expect(screen.getByTestId("suggestion-card-1")).toBeOnTheScreen());
    expect(screen.getByRole("button", { name: "추천 2" })).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: /비추천|싫어요|반대|dislike|downvote/i })).toBeNull();
    expect(screen.queryByText(/비추천|싫어요|반대/)).toBeNull();
  });
});

describe("추천", () => {
  it("누르면 바로 반영하고 서버가 돌려준 값으로 맞춘다. 다시 누르면 취소한다", async () => {
    listFor({ best: [post({ upvoteCount: 2 })] });
    let resolve: (value: { upvotedByMe: boolean; upvoteCount: number }) => void = () => undefined;
    mocked.toggleSuggestionUpvote.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
    await renderSheet();
    await waitFor(() => expect(screen.getByRole("button", { name: "추천 2" })).toBeOnTheScreen());
    await press("추천 2");
    // 서버 응답 전에 이미 3으로 보이고 눌린 모양이다
    expect(screen.getByRole("button", { name: "추천 3" }).props.accessibilityState).toMatchObject({ selected: true });
    // 응답을 기다리는 동안 한 번 더 눌러도 요청은 하나다
    await press("추천 3");
    expect(mocked.toggleSuggestionUpvote).toHaveBeenCalledTimes(1);
    await act(async () => resolve({ upvotedByMe: true, upvoteCount: 5 }));
    expect(screen.getByRole("button", { name: "추천 5" })).toBeOnTheScreen();

    mocked.toggleSuggestionUpvote.mockResolvedValueOnce({ upvotedByMe: false, upvoteCount: 4 });
    await press("추천 5");
    await waitFor(() => expect(screen.getByRole("button", { name: "추천 4" }).props.accessibilityState).toMatchObject({ selected: false }));
    expect(mocked.toggleSuggestionUpvote).toHaveBeenCalledWith(1);
  });

  it("서버가 거절하면 되돌리고 안내한다", async () => {
    listFor({ best: [post({ upvoteCount: 2 })] });
    mocked.toggleSuggestionUpvote.mockRejectedValueOnce(Object.assign(new Error("x"), { status: 500 }));
    await renderSheet();
    await waitFor(() => expect(screen.getByRole("button", { name: "추천 2" })).toBeOnTheScreen());
    await press("추천 2");
    await waitFor(() => expect(screen.getByTestId("suggestion-notice")).toBeOnTheScreen());
    expect(screen.getByText("추천하지 못했어요. 잠시 후 다시 시도해 주세요.")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "추천 2" }).props.accessibilityState).toMatchObject({ selected: false });
  });

  it("내 글은 추천하지 않고 안내만 한다", async () => {
    listFor({ best: [post({ isMine: true })] });
    await renderSheet();
    await waitFor(() => expect(screen.getByRole("button", { name: "추천 2" })).toBeOnTheScreen());
    await press("추천 2");
    expect(mocked.toggleSuggestionUpvote).not.toHaveBeenCalled();
    expect(screen.getByText("내 글에는 추천할 수 없어요.")).toBeOnTheScreen();
  });
});

describe("글 메뉴", () => {
  it("내 글은 삭제하기만 있고, 확인한 뒤에야 지워 목록에서 뺀다", async () => {
    listFor({ best: [post({ isMine: true }), post({ id: 2, title: "남의 글" })] });
    mocked.deleteSuggestion.mockResolvedValue(undefined);
    const { onChanged } = await renderSheet();
    await waitFor(() => expect(screen.getByTestId("suggestion-card-1")).toBeOnTheScreen());
    await fireEvent.press(within(screen.getByTestId("suggestion-card-1")).getByRole("button", { name: "글 메뉴" }));
    const menu = within(screen.getByTestId("suggestion-menu"));
    expect(menu.getByRole("button", { name: "삭제하기" })).toBeOnTheScreen();
    expect(menu.queryByRole("button", { name: /신고|숨기기|차단/ })).toBeNull();
    await fireEvent.press(menu.getByRole("button", { name: "삭제하기" }));
    expect(mocked.deleteSuggestion).not.toHaveBeenCalled();
    await fireEvent.press(within(screen.getByTestId("suggestion-confirm")).getByRole("button", { name: "지우기" }));
    await waitFor(() => expect(mocked.deleteSuggestion).toHaveBeenCalledWith(1));
    await waitFor(() => expect(screen.queryByTestId("suggestion-card-1")).toBeNull());
    expect(screen.getByTestId("suggestion-card-2")).toBeOnTheScreen();
    expect(screen.getByText("글을 지웠어요.")).toBeOnTheScreen();
    expect(onChanged).toHaveBeenCalled();
  });

  it("삭제 확인에서 취소하면 아무것도 지우지 않는다", async () => {
    listFor({ best: [post({ isMine: true })] });
    await renderSheet();
    await waitFor(() => expect(screen.getByTestId("suggestion-card-1")).toBeOnTheScreen());
    await press("글 메뉴");
    await press("삭제하기");
    await fireEvent.press(within(screen.getByTestId("suggestion-confirm")).getByRole("button", { name: "취소" }));
    expect(screen.queryByTestId("suggestion-confirm")).toBeNull();
    expect(mocked.deleteSuggestion).not.toHaveBeenCalled();
    expect(screen.getByTestId("suggestion-card-1")).toBeOnTheScreen();
  });

  it("남의 글은 신고하기·이 글 숨기기·이 작성자 차단하기가 있고 삭제는 없다", async () => {
    listFor({ best: [post()] });
    await renderSheet();
    await waitFor(() => expect(screen.getByTestId("suggestion-card-1")).toBeOnTheScreen());
    await press("글 메뉴");
    const menu = within(screen.getByTestId("suggestion-menu"));
    expect(menu.getByRole("button", { name: "신고하기" })).toBeOnTheScreen();
    expect(menu.getByRole("button", { name: "이 글 숨기기" })).toBeOnTheScreen();
    expect(menu.getByRole("button", { name: "이 작성자 차단하기" })).toBeOnTheScreen();
    expect(menu.queryByRole("button", { name: "삭제하기" })).toBeNull();
  });

  it("이 글 숨기기는 바로 목록에서 뺀다", async () => {
    listFor({ best: [post(), post({ id: 2, title: "다른 글" })] });
    mocked.hideSuggestion.mockResolvedValue(undefined);
    await renderSheet();
    await waitFor(() => expect(screen.getByTestId("suggestion-card-1")).toBeOnTheScreen());
    await fireEvent.press(within(screen.getByTestId("suggestion-card-1")).getByRole("button", { name: "글 메뉴" }));
    await press("이 글 숨기기");
    await waitFor(() => expect(mocked.hideSuggestion).toHaveBeenCalledWith(1));
    await waitFor(() => expect(screen.queryByTestId("suggestion-card-1")).toBeNull());
    expect(screen.getByTestId("suggestion-card-2")).toBeOnTheScreen();
    expect(screen.queryByTestId("suggestion-menu")).toBeNull();
  });

  it("작성자 차단은 확인한 뒤 요청하고, 그 글을 빼고 목록을 새로 불러온다", async () => {
    listFor({ best: [post(), post({ id: 2, title: "같은 작성자의 다른 글" })] });
    mocked.blockSuggestionAuthor.mockResolvedValue(undefined);
    await renderSheet();
    await waitFor(() => expect(screen.getByTestId("suggestion-card-1")).toBeOnTheScreen());
    await fireEvent.press(within(screen.getByTestId("suggestion-card-1")).getByRole("button", { name: "글 메뉴" }));
    await press("이 작성자 차단하기");
    expect(screen.getByText("이 작성자를 차단할까요?")).toBeOnTheScreen();
    expect(mocked.blockSuggestionAuthor).not.toHaveBeenCalled();
    // 서버가 차단을 반영한 뒤의 목록(같은 작성자의 글이 모두 빠짐)
    mocked.getSuggestions.mockResolvedValue(pageOf([]));
    await fireEvent.press(within(screen.getByTestId("suggestion-confirm")).getByRole("button", { name: "차단하기" }));
    await waitFor(() => expect(mocked.blockSuggestionAuthor).toHaveBeenCalledWith(1));
    await waitFor(() => expect(screen.queryByTestId("suggestion-card-2")).toBeNull());
    expect(screen.queryByTestId("suggestion-card-1")).toBeNull();
    expect(mocked.getSuggestions).toHaveBeenCalledTimes(2);
  });

  it("신고는 사유를 골라야 보낼 수 있고, 메모는 선택이다", async () => {
    listFor({ best: [post()] });
    mocked.reportSuggestion.mockResolvedValue(undefined);
    await renderSheet();
    await waitFor(() => expect(screen.getByTestId("suggestion-card-1")).toBeOnTheScreen());
    await press("글 메뉴");
    await press("신고하기");
    const panel = within(screen.getByTestId("suggestion-report"));
    expect(panel.getAllByRole("radio").map((radio) => radio.props.accessibilityLabel)).toEqual(["스팸·광고", "욕설·비난", "부적절한 내용", "기타"]);
    expect(panel.getByRole("button", { name: "신고하기" }).props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(panel.getByRole("radio", { name: "욕설·비난" }));
    await fireEvent.changeText(screen.getByLabelText("신고 메모"), "심한 말을 썼어요");
    await fireEvent.press(panel.getByRole("button", { name: "신고하기" }));
    await waitFor(() => expect(mocked.reportSuggestion).toHaveBeenCalledWith(1, "ABUSE", "심한 말을 썼어요"));
    await waitFor(() => expect(screen.queryByTestId("suggestion-report")).toBeNull());
    expect(screen.getByText("신고했어요. 개발자가 확인할게요.")).toBeOnTheScreen();
    expect(screen.getByText("신고한 글이에요")).toBeOnTheScreen();
  });

  it("이미 신고한 글은 신고 창을 열지 않고 안내만 한다", async () => {
    listFor({ best: [post({ reportedByMe: true })] });
    await renderSheet();
    await waitFor(() => expect(screen.getByTestId("suggestion-card-1")).toBeOnTheScreen());
    await press("글 메뉴");
    await press("신고하기");
    expect(screen.queryByTestId("suggestion-report")).toBeNull();
    expect(screen.getByText("이미 신고한 글이에요. 개발자가 확인할 거예요.")).toBeOnTheScreen();
    expect(mocked.reportSuggestion).not.toHaveBeenCalled();
  });

  it("서버가 이미 신고했다고 하면(409) 신고한 글로 표시하고 안내한다", async () => {
    listFor({ best: [post()] });
    mocked.reportSuggestion.mockRejectedValueOnce(Object.assign(new Error("dup"), { status: 409, code: "SUGGESTION_ALREADY_REPORTED" }));
    await renderSheet();
    await waitFor(() => expect(screen.getByTestId("suggestion-card-1")).toBeOnTheScreen());
    await press("글 메뉴");
    await press("신고하기");
    await fireEvent.press(within(screen.getByTestId("suggestion-report")).getByRole("radio", { name: "스팸·광고" }));
    await fireEvent.press(within(screen.getByTestId("suggestion-report")).getByRole("button", { name: "신고하기" }));
    await waitFor(() => expect(screen.getByText("이미 신고한 글이에요.")).toBeOnTheScreen());
    expect(screen.getByText("신고한 글이에요")).toBeOnTheScreen();
  });

  it("Android 뒤로 가기는 열린 메뉴부터 한 단계씩 닫는다", async () => {
    listFor({ best: [post()] });
    const { onClose } = await renderSheet();
    await waitFor(() => expect(screen.getByTestId("suggestion-card-1")).toBeOnTheScreen());
    await press("글 메뉴");
    await androidBack();
    expect(screen.queryByTestId("suggestion-menu")).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("글쓰기", () => {
  async function openCompose() {
    const rendered = await renderSheet();
    await press("글쓰기");
    return rendered;
  }

  it("제목·내용 글자 수를 바로 세고, 조건을 채워야 남길 수 있다", async () => {
    await openCompose();
    expect(screen.getByRole("header", { name: "건의 쓰기" })).toBeOnTheScreen();
    expect(screen.getByText("0/80자 · 2자 이상")).toBeOnTheScreen();
    expect(screen.getByText("0/1000자 · 5자 이상")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "건의 남기기" }).props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.changeText(screen.getByLabelText("건의 제목"), "  마을 의자 ");
    await fireEvent.changeText(screen.getByLabelText("건의 내용"), "광장에 의자를 놓아 주세요");
    expect(screen.getByText("5/80자 · 2자 이상")).toBeOnTheScreen();
    expect(screen.getByText("14/1000자 · 5자 이상")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "건의 남기기" }).props.accessibilityState).toMatchObject({ disabled: false });
    await fireEvent.changeText(screen.getByLabelText("건의 제목"), "가");
    expect(screen.getByRole("button", { name: "건의 남기기" }).props.accessibilityState).toMatchObject({ disabled: true });
  });

  it("작성자 표시는 닉네임 공개와 익명(마을 주민) 둘 중 하나이고, 은은한 선물 안내만 있다", async () => {
    await openCompose();
    expect(screen.getByRole("radio", { name: "닉네임 공개" })).toBeOnTheScreen();
    expect(screen.getByRole("radio", { name: "익명 (마을 주민)" }).props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(screen.getByRole("radio", { name: "닉네임 공개" }));
    expect(screen.getByRole("radio", { name: "닉네임 공개" }).props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByText("다른 사람에게 내 닉네임이 보여요.")).toBeOnTheScreen();
    const hint = screen.getByText(/작은 선물이 찾아갈 수도 있어요/);
    expect(hint.props.children).not.toMatch(/룹|포인트|아이템|무조건|반드시|꼭|지급|보상/);
  });

  it("남기면 선택한 표시로 보내고, 최신 탭으로 바꿔 새로 불러오고, 알린다", async () => {
    listFor({ best: [post()] });
    mocked.createSuggestion.mockResolvedValue(post({ id: 50, title: "마을 의자 제안", isMine: true }));
    const { onChanged } = await openCompose();
    await fireEvent.press(screen.getByRole("radio", { name: "닉네임 공개" }));
    await fireEvent.changeText(screen.getByLabelText("건의 제목"), "마을 의자 제안");
    await fireEvent.changeText(screen.getByLabelText("건의 내용"), "광장에 의자를 놓아 주세요");
    listFor({ best: [post()], latest: [post({ id: 50, title: "마을 의자 제안", isMine: true })] });
    await press("건의 남기기");
    await waitFor(() => expect(mocked.createSuggestion).toHaveBeenCalledWith({ title: "마을 의자 제안", content: "광장에 의자를 놓아 주세요", anonymous: false }));
    await waitFor(() => expect(screen.getByTestId("suggestion-card-50")).toBeOnTheScreen());
    expect(screen.getByRole("tab", { name: "최신" }).props.accessibilityState).toMatchObject({ selected: true });
    expect(mocked.getSuggestions).toHaveBeenLastCalledWith("latest", 0, 20);
    expect(screen.getByText("건의를 남겼어요. 읽어 줘서 고마워요!")).toBeOnTheScreen();
    expect(onChanged).toHaveBeenCalled();
    // 쓰던 글은 비워진다
    await press("글쓰기");
    expect(screen.getByText("0/80자 · 2자 이상")).toBeOnTheScreen();
  });

  it("보내는 동안 다시 눌러도 한 번만 보낸다", async () => {
    let resolve: (value: SuggestionPost) => void = () => undefined;
    mocked.createSuggestion.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
    await openCompose();
    await fireEvent.changeText(screen.getByLabelText("건의 제목"), "제목입니다");
    await fireEvent.changeText(screen.getByLabelText("건의 내용"), "내용입니다요");
    await press("건의 남기기");
    await press("건의 남기기");
    expect(mocked.createSuggestion).toHaveBeenCalledTimes(1);
    await act(async () => resolve(post({ id: 60, isMine: true })));
  });

  it("하루 한도(429)면 안내하고 쓰던 글은 그대로 둔다", async () => {
    mocked.createSuggestion.mockRejectedValueOnce(Object.assign(new Error("limit"), { status: 429, code: "SUGGESTION_DAILY_LIMIT" }));
    await openCompose();
    await fireEvent.changeText(screen.getByLabelText("건의 제목"), "제목입니다");
    await fireEvent.changeText(screen.getByLabelText("건의 내용"), "내용입니다요");
    await press("건의 남기기");
    await waitFor(() => expect(screen.getByText("오늘은 건의를 5번 모두 남겼어요. 내일 다시 써 주세요.")).toBeOnTheScreen());
    expect(screen.getByLabelText("건의 제목").props.value).toBe("제목입니다");
    expect(screen.getByRole("button", { name: "건의 남기기" })).toBeOnTheScreen();
  });

  it("뒤로 가기는 목록으로 돌아오고(쓰던 글은 남는다), 한 번 더 누르면 창을 닫는다", async () => {
    const { onClose } = await openCompose();
    await fireEvent.changeText(screen.getByLabelText("건의 제목"), "쓰던 제목");
    await androidBack();
    expect(screen.getByRole("header", { name: "마을 건의 게시판" })).toBeOnTheScreen();
    expect(onClose).not.toHaveBeenCalled();
    await press("글쓰기");
    expect(screen.getByLabelText("건의 제목").props.value).toBe("쓰던 제목");
    await press("목록으로");
    expect(screen.getByRole("header", { name: "마을 건의 게시판" })).toBeOnTheScreen();
    await androidBack();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
