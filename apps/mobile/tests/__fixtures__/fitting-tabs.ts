// 피팅룸은 부위 탭(모자·상의…)마다 그 부위 옷만 보인다('전체' 탭 없음). 화면 테스트가 옷 줄을 찾을 때 쓰는 도우미.
import { fireEvent, screen } from "@testing-library/react-native";

type RowName = string | RegExp;

const tabLabels = () => screen.queryAllByRole("tab").map((tab) => String(tab.props.accessibilityLabel));

/** 그 이름의 옷 줄이 보이도록 부위 탭을 차례로 눌러 본다. 찾으면 true(그 탭이 열린 채로 둔다). */
export async function showFittingRow(name: RowName): Promise<boolean> {
  if (screen.queryAllByRole("button", { name }).length > 0) return true;
  for (const label of tabLabels()) {
    await fireEvent.press(screen.getByRole("tab", { name: label }));
    if (screen.queryAllByRole("button", { name }).length > 0) return true;
  }
  return false;
}

/** 옷 줄을 눌러 입거나 벗는다(다른 부위 탭에 있으면 그 탭을 먼저 연다). */
export async function pressFittingRow(name: RowName) {
  if (!(await showFittingRow(name))) throw new Error(`피팅룸 어느 부위 탭에도 '${String(name)}' 줄이 없다`);
  await fireEvent.press(screen.getAllByRole("button", { name })[0]);
}

/** 모든 부위 탭을 돌며 그 이름과 맞는 옷 줄 수를 센다. */
export async function countFittingRows(name: RowName): Promise<number> {
  let count = 0;
  for (const label of tabLabels()) {
    await fireEvent.press(screen.getByRole("tab", { name: label }));
    count += screen.queryAllByRole("button", { name }).length;
  }
  return count;
}

/** 옷 줄 전체(가격·가진 옷·판매 준비 중 표시가 붙은 줄) 수. */
export const countAllFittingRows = () => countFittingRows(/, (판매 준비 중|가진 옷|\d+룹)$/);
