import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { PhraseChip } from "@/components/loop-card/phrase-chip";

// 2026-12-01 화면 점검 C4: 표현 칩 모양이 네 가지(첫 작성 두 줄 칩, 힌트 창 'word · 뜻' 한 줄, 기록 창 판 폭 선 카드,
// 일기 피드백 가라앉은 카드에 책갈피)였다. DESIGN.md "Chips" 하나(영어/뜻 두 줄, 오른쪽 저장 칸)로 맞춘다.
jest.mock("expo-symbols", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return { SymbolView: (props: object) => React.createElement("ExpoSymbolView", props) };
});

describe("표현 칩", () => {
  it("영어와 뜻을 두 줄(따로 된 글자)로 보이고, 흰 면·1px 가는 선·모서리 18이다", async () => {
    await render(<PhraseChip phrase="coffee" meaningKo="커피" />);

    expect(screen.getByText("coffee")).toBeOnTheScreen();
    expect(screen.getByText("커피")).toBeOnTheScreen();
    expect(screen.getByTestId("phrase-chip")).toHaveStyle({
      borderRadius: 18,
      borderWidth: 1,
      borderColor: "#EAD8BB",
      backgroundColor: "#FFFFFF"
    });
  });

  it("해설·예문이 있는 칩은 기본 접힘이고, defaultExpanded면 처음부터 펼쳐진다", async () => {
    const { unmount } = await render(<PhraseChip phrase="coffee" guidanceKo="팁" exampleEn="I drink coffee." />);
    expect(screen.queryByTestId("phrase-chip-detail")).toBeNull();
    await unmount();

    await render(<PhraseChip phrase="coffee" guidanceKo="팁" exampleEn="I drink coffee." defaultExpanded />);
    expect(screen.getByTestId("phrase-chip-detail")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "coffee", expanded: true }));
    expect(screen.queryByTestId("phrase-chip-detail")).toBeNull();
  });

  it("저장이 없으면 읽기만 하는 칩이고 버튼이 없다", async () => {
    await render(<PhraseChip phrase="coffee" meaningKo="커피" />);

    expect(screen.getByLabelText("coffee, 커피")).toBeOnTheScreen();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("칩 몸통은 눌리지 않고(넣기 버튼 없음) 저장 칸만 눌린다", async () => {
    const onToggle = jest.fn();
    await render(<PhraseChip phrase="coffee" meaningKo="커피" save={{ isSaved: false, isSaving: false, onToggle }} />);

    expect(screen.queryByRole("button", { name: "coffee 넣기" })).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(1);

    await fireEvent.press(screen.getByRole("button", { name: "coffee 저장" }));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("저장한 표현은 칩 선과 저장 동그라미가 초록이고, 저장 칸 이름을 바꿔 줄 수 있다", async () => {
    await render(
      <PhraseChip
        phrase="coffee"
        save={{ isSaved: true, isSaving: false, onToggle: jest.fn(), labels: { save: "표현 저장", unsave: "표현 저장 취소" } }}
      />
    );

    expect(screen.getByRole("button", { name: "표현 저장 취소" })).toBeOnTheScreen();
    expect(screen.getByTestId("phrase-chip")).toHaveStyle({ borderColor: "#2E6B30" });
    expect(screen.getByTestId("phrase-chip-save-face")).toHaveStyle({
      borderWidth: 2,
      borderColor: "#2E6B30",
      backgroundColor: "#E3F0DD"
    });
  });

  it("저장 칸은 가로·세로 터치 영역이 48 이상이다(2026-12-02 점검)", async () => {
    await render(<PhraseChip phrase="coffee" meaningKo="커피" save={{ isSaved: false, isSaving: false, onToggle: jest.fn() }} />);

    expect(StyleSheet.flatten(screen.getByRole("button", { name: "coffee 저장" }).props.style)).toMatchObject({
      minWidth: 48,
      minHeight: 48
    });
  });

  it("tag로 쓰면 눌리지 않는 테두리 없는 가라앉은 면이다(힌트 트레이의 추천 단어)", async () => {
    await render(<PhraseChip phrase="coffee" meaningKo="커피" tone="tag" />);

    const style = StyleSheet.flatten(screen.getByTestId("phrase-chip").props.style);
    expect(style).toMatchObject({ backgroundColor: "#EAD8BB", borderWidth: 0 });
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });
});
