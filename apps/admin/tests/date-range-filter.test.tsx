import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DateRangeFilter } from "../src/components/ui";
import { type DateRange, kstDate, lastDays } from "../src/lib/format";

const onChange = vi.fn<(range: DateRange) => void>();

function Harness() {
  const [range, setRange] = useState(() => lastDays(14));
  return (
    <DateRangeFilter
      value={range}
      onChange={(next) => {
        onChange(next);
        setRange(next);
      }}
    />
  );
}

const preset = (name: string) => screen.getByRole("button", { name });
const pressed = () =>
  within(screen.getByRole("group", { name: "기간" }))
    .getAllByRole("button", { pressed: true })
    .map((button) => button.textContent);
const inputs = () => [screen.getByLabelText("시작일"), screen.getByLabelText("종료일")] as HTMLInputElement[];

describe("기간 필터 프리셋", () => {
  beforeEach(() => {
    onChange.mockClear();
    // UTC로는 12월 16일이지만 KST로는 17일인 시각
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-16T15:30:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("오늘, 어제, 7일, 14일, 30일 순서로 보여준다", () => {
    render(<Harness />);

    const buttons = within(screen.getByRole("group", { name: "기간" })).getAllByRole("button");
    expect(buttons.map((button) => button.textContent)).toEqual(["오늘", "어제", "7일", "14일", "30일"]);
    expect(pressed()).toEqual(["14일"]);
  });

  it.each([
    ["오늘", 0, "2026-12-17"],
    ["어제", -1, "2026-12-16"]
  ])("%s은 KST 하루를 고르고 입력 칸을 맞춘다", (name, offset, date) => {
    render(<Harness />);

    fireEvent.click(preset(name));

    expect(kstDate(offset)).toBe(date);
    expect(onChange).toHaveBeenLastCalledWith({ from: date, to: date });
    expect(pressed()).toEqual([name]);
    expect(inputs().map((input) => input.value)).toEqual([date, date]);
  });

  it("고른 프리셋을 다시 누르면 적용하지 않은 입력을 되돌린다", () => {
    render(<Harness />);
    fireEvent.click(preset("오늘"));
    fireEvent.change(inputs()[0]!, { target: { value: "2026-12-01" } });

    fireEvent.click(preset("오늘"));

    expect(inputs().map((input) => input.value)).toEqual(["2026-12-17", "2026-12-17"]);
  });

  it.each([7, 14, 30])("%i일 프리셋은 오늘까지의 기간을 고른다", (days) => {
    render(<Harness />);

    fireEvent.click(preset(`${days}일`));

    expect(onChange).toHaveBeenLastCalledWith(lastDays(days));
    expect(pressed()).toEqual([`${days}일`]);
  });
});
